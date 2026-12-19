import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  CRAFTING_RECIPES,
  ITEM_META,
  RESOURCE_META,
  SKILL_META,
  VIEW_RADIUS_METERS,
  applyCharacterXp,
  applySkillXp,
  computeDensitySnapshot,
  computeNewlyRevealedTiles,
  findNearestWalkableTile,
  getCooldownMultiplier,
  getCritChance,
  getGatherRadius,
  getQuestProgress,
  getRareChance,
  getRevealRadius,
  getWorldStreamNodes,
  gpsToTile,
  gpsToWorldTile,
  hasBuff,
  haversineMeters,
  tileKey,
  tileToGps,
} from '../src/shared/gameMath.ts';
import { DEFAULT_SCENE_ID, getSceneById } from '../src/shared/scene.ts';
import type {
  ActiveBuff,
  ChatMessage,
  ExplorerClass,
  JournalEntry,
  LoginLocation,
  OfflineCatchUp,
  PeerMarker,
  PlayerState,
  RealmId,
  ResourceId,
  SignalObservation,
  SignalSource,
  SkillId,
  ToolItemId,
  WorldResponse,
} from '../src/shared/types.ts';

interface IdempotencyEntry {
  actionId: string;
  timestamp: number;
  response: WorldResponse;
}

interface PersistedDatabase {
  version: number;
  players: Record<string, PlayerState>;
  observations: Record<string, SignalObservation[]>;
  actionCache: Record<string, IdempotencyEntry[]>;
  chat: Record<string, ChatMessage[]>;
}

const VALID_CLASSES: ExplorerClass[] = ['pathfinder', 'signalist', 'scavenger'];
const VALID_REALMS: RealmId[] = ['harbor-standard', 'harbor-quiet', 'harbor-rush'];
const MAX_CHAT_PER_REALM = 40;
const CHAT_COOLDOWN_MS = 1200;

const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || 'data');
const DB_FILE = path.join(DATA_DIR, 'game-state.json');
const MAX_JOURNAL = 32;
const MAX_OBSERVATIONS_PER_CELL = 160;
const MAX_IDEMPOTENCY_PER_PLAYER = 40;
const SIGNAL_LOG_COOLDOWN_MS = 4000;
const BONUS_SUPPLY_COOLDOWN_MS = 12 * 60 * 60 * 1000;

export function sanitizePlayerId(raw: unknown): string {
  if (typeof raw !== 'string') return 'explorer-default';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned.length >= 3 ? cleaned : 'explorer-default';
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Explorer';
  const cleaned = raw.trim().replace(/[^\w\s-]/g, '').slice(0, 22);
  return cleaned.length > 0 ? cleaned : 'Explorer';
}

function makeJournal(kind: JournalEntry['kind'], message: string, now = Date.now()): JournalEntry {
  return {
    id: crypto.randomUUID(),
    timestamp: now,
    kind,
    message,
  };
}

function pushJournal(player: PlayerState, entry: JournalEntry): void {
  player.journal = [entry, ...player.journal].slice(0, MAX_JOURNAL);
}

function pruneBuffs(player: PlayerState, now: number): void {
  player.activeBuffs = player.activeBuffs.filter((b) => b.expiresAt > now);
}

function addOrExtendBuff(player: PlayerState, type: ActiveBuff['type'], label: string, durationSec: number, now: number): void {
  pruneBuffs(player, now);
  const existing = player.activeBuffs.find((b) => b.type === type);
  const durationMs = durationSec * 1000;
  if (existing) {
    existing.expiresAt = Math.max(existing.expiresAt, now) + durationMs;
    existing.label = label;
  } else {
    player.activeBuffs.push({ type, label, expiresAt: now + durationMs });
  }
}

function createInitialPlayer(playerId: string, displayName: string, now: number): PlayerState {
  const scene = getSceneById(DEFAULT_SCENE_ID);
  const gps = tileToGps(scene, scene.spawn.x, scene.spawn.y);
  const revealed = new Set<string>();
  const startTiles = computeNewlyRevealedTiles(scene.gridSize, scene.spawn.x, scene.spawn.y, 2.8, revealed);
  startTiles.forEach((t) => revealed.add(t));

  return {
    playerId,
    displayName,
    classId: 'pathfinder',
    realmId: 'harbor-standard',
    reputation: 0,
    mountUnlocked: false,
    mountEquipped: false,
    revision: 1,
    sceneId: scene.id,
    x: scene.spawn.x,
    y: scene.spawn.y,
    lat: gps.lat,
    lng: gps.lng,
    level: 1,
    xp: 0,
    totalXp: 0,
    hp: 100,
    maxHp: 100,
    armor: 25,
    maxArmor: 25,
    lives: 3,
    maxLives: 3,
    gold: 25,
    distanceMeters: 0,
    totalGathers: 0,
    totalSignalsLogged: 0,
    totalEnemiesCleared: 0,
    skills: {
      scouting: { level: 1, xp: 0, totalXp: 0 },
      signalTuning: { level: 1, xp: 0, totalXp: 0 },
      salvaging: { level: 1, xp: 0, totalXp: 0 },
      cartography: { level: 1, xp: 0, totalXp: 0 },
    },
    resources: {
      scrapAlloys: 2,
      signalShards: 2,
      opticLenses: 1,
      mapInk: 1,
    },
    items: {
      healthPotion: 1,
      fieldVest: 0,
      relayKey: 0,
      signalMagnet: 0,
      speedBoost: 1,
      phaseShield: 0,
      blinkTether: 0,
    },
    nodeCooldowns: {},
    revealedTiles: [...revealed],
    activatedLevers: [],
    collectedPickups: [],
    clearedEnemies: {},
    claimedQuests: [],
    activeBuffs: [],
    timedChallenge: null,
    lastSignalLogAt: 0,
    lastBonusSupplyAt: 0,
    lastHazardHitAt: 0,
    lastActiveAt: now,
    createdAt: now,
    relocateOnNextLogin: false,
    homeAnchor: {
      x: scene.spawn.x,
      y: scene.spawn.y,
      lat: gps.lat,
      lng: gps.lng,
      source: 'spawn',
      setAt: now,
    },
    journal: [
      makeJournal('move', 'Arrived at Harbor Plaza. Tap streets to explore and reveal the map.', now),
    ],
  };
}

function getUnlockedSecretTiles(player: PlayerState): Set<string> {
  const scene = getSceneById(player.sceneId);
  const unlocked = new Set<string>();
  for (const leverId of player.activatedLevers) {
    const lever = scene.levers.find((l) => l.id === leverId);
    if (lever?.unlocksSecretTiles) {
      for (const tile of lever.unlocksSecretTiles) {
        unlocked.add(tileKey(tile.x, tile.y));
      }
    }
  }
  return unlocked;
}

export class GameStore {
  private db: PersistedDatabase;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.db = this.loadDatabase();
    this.seedInitialObservationsIfEmpty();
    this.seedInitialChatIfEmpty();
  }

  private lastChatByPlayer = new Map<string, number>();

  private loadDatabase(): PersistedDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        if (parsed && typeof parsed === 'object' && parsed.players && parsed.observations) {
          return {
            version: 1,
            players: parsed.players,
            observations: parsed.observations,
            actionCache: parsed.actionCache ?? {},
            chat: parsed.chat ?? {},
          };
        }
      }
    } catch (err) {
      console.warn('[store] Failed to load state file, starting fresh:', err);
    }
    return {
      version: 1,
      players: {},
      observations: {},
      actionCache: {},
      chat: {},
    };
  }

  private seedInitialChatIfEmpty(): void {
    const now = Date.now();
    let changed = false;
    const greetings: Record<RealmId, string> = {
      'harbor-standard': 'Welcome to Harbor Plaza (Standard Realm). Share signal tips or swap routes here.',
      'harbor-quiet': 'Quiet Solo realm ready. Enjoy a calm charting run across the plaza.',
      'harbor-rush': 'Signal Rush realm active. Log Bluetooth and Wi-Fi pulses to push district activity.',
    };
    for (const realmId of VALID_REALMS) {
      if (!this.db.chat[realmId] || this.db.chat[realmId].length === 0) {
        this.db.chat[realmId] = [
          {
            id: crypto.randomUUID(),
            realmId,
            playerId: 'npc_mira',
            author: 'Mira · Guide',
            classId: 'pathfinder',
            text: greetings[realmId],
            timestamp: now - 5 * 60 * 1000,
          },
        ];
        changed = true;
      }
    }
    if (changed) this.persistNow();
  }

  private migratePlayer(p: PlayerState): void {
    if (!VALID_CLASSES.includes(p.classId)) p.classId = 'pathfinder';
    if (!VALID_REALMS.includes(p.realmId)) p.realmId = 'harbor-standard';
    if (typeof p.reputation !== 'number' || !Number.isFinite(p.reputation)) p.reputation = 0;
    if (typeof p.mountUnlocked !== 'boolean') p.mountUnlocked = p.reputation >= 100;
    if (typeof p.mountEquipped !== 'boolean') p.mountEquipped = false;
  }

  private addReputation(player: PlayerState, amount: number, now: number): void {
    player.reputation = Math.max(0, player.reputation + Math.round(amount));
    if (!player.mountUnlocked && player.reputation >= 100) {
      player.mountUnlocked = true;
      pushJournal(player, makeJournal('quest', 'Reached Regular Reputation (100)! Harbor Scooter mount unlocked.', now));
    }
  }

  private seedInitialObservationsIfEmpty(): void {
    const cellKey = DEFAULT_SCENE_ID;
    if (!this.db.observations[cellKey] || this.db.observations[cellKey].length === 0) {
      const now = Date.now();
      this.db.observations[cellKey] = [
        {
          id: crypto.randomUUID(),
          timestamp: now - 45 * 60 * 1000,
          source: 'desktop-sim',
          bluetoothCount: 5,
          wifiCount: 8,
          rawIntensity: 1.02,
          cellKey,
        },
        {
          id: crypto.randomUUID(),
          timestamp: now - 18 * 60 * 1000,
          source: 'desktop-sim',
          bluetoothCount: 7,
          wifiCount: 10,
          rawIntensity: 1.16,
          cellKey,
        },
      ];
      this.persistNow();
    }
  }

  private schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 120);
  }

  public persistNow(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[store] Atomic persist failed:', err);
    }
  }

  private getCellDensity(sceneId: string, now = Date.now()) {
    const obs = this.db.observations[sceneId] ?? [];
    return computeDensitySnapshot(sceneId, obs, now);
  }

  private checkIdempotency(playerId: string, actionId?: string): WorldResponse | null {
    if (!actionId || typeof actionId !== 'string') return null;
    const list = this.db.actionCache[playerId];
    if (!list) return null;
    const hit = list.find((e) => e.actionId === actionId);
    return hit ? hit.response : null;
  }

  private cacheAction(playerId: string, actionId: string | undefined, response: WorldResponse): void {
    if (!actionId || typeof actionId !== 'string') return;
    const list = (this.db.actionCache[playerId] ??= []);
    list.push({ actionId, timestamp: Date.now(), response });
    if (list.length > MAX_IDEMPOTENCY_PER_PLAYER) {
      list.splice(0, list.length - MAX_IDEMPOTENCY_PER_PLAYER);
    }
  }

  private getPeersForPlayer(player: PlayerState, now: number): PeerMarker[] {
    const cutoff = now - 24 * 60 * 60 * 1000;
    return Object.values(this.db.players)
      .filter(
        (other) =>
          other.playerId !== player.playerId &&
          other.realmId === player.realmId &&
          other.lastActiveAt >= cutoff &&
          haversineMeters(player.lat, player.lng, other.lat, other.lng) <= VIEW_RADIUS_METERS
      )
      .slice(0, 16)
      .map((other) => ({
        playerId: other.playerId,
        displayName: other.displayName,
        classId: other.classId,
        level: other.level,
        x: other.x,
        y: other.y,
        lat: other.lat,
        lng: other.lng,
        mountEquipped: other.mountEquipped,
        lastActiveAt: other.lastActiveAt,
      }));
  }

  private buildResponse(
    player: PlayerState,
    extra?: Partial<WorldResponse>,
    now = Date.now()
  ): WorldResponse {
    this.migratePlayer(player);
    pruneBuffs(player, now);
    const scene = getSceneById(player.sceneId);
    const density = this.getCellDensity(scene.id, now);
    const peers = this.getPeersForPlayer(player, now);
    const chat = (this.db.chat[player.realmId] ?? []).slice(-25);
    return {
      serverTime: now,
      player: structuredClone(player),
      density,
      scene,
      peers,
      chat,
      ...extra,
    };
  }

  private checkRevisionConflict(player: PlayerState, expectedRevision?: number, now = Date.now()): WorldResponse | null {
    if (typeof expectedRevision === 'number' && expectedRevision !== player.revision) {
      return this.buildResponse(
        player,
        {
          conflict: true,
          message: 'State updated elsewhere. Synced to latest server snapshot.',
        },
        now
      );
    }
    return null;
  }

  private grantSkill(player: PlayerState, skillId: SkillId, amount: number): boolean {
    const skill = player.skills[skillId];
    const next = applySkillXp(skill.level, skill.xp, amount);
    skill.level = next.level;
    skill.xp = next.xp;
    skill.totalXp += Math.max(0, Math.floor(amount));
    return next.leveledUp;
  }

  private grantCharXp(player: PlayerState, amount: number): number {
    const next = applyCharacterXp(player.level, player.xp, amount);
    player.level = next.level;
    player.xp = next.xp;
    player.totalXp += Math.max(0, Math.floor(amount));
    if (next.levelsGained > 0) {
      player.maxHp += next.levelsGained * 10;
      player.hp = player.maxHp;
      player.armor = player.maxArmor;
    }
    return next.levelsGained;
  }

  private ensurePlayer(rawId: unknown, displayName?: unknown): PlayerState {
    const id = sanitizePlayerId(rawId);
    if (!this.db.players[id]) {
      this.db.players[id] = createInitialPlayer(id, sanitizeDisplayName(displayName), Date.now());
      this.persistNow();
    } else {
      this.migratePlayer(this.db.players[id]);
    }
    return this.db.players[id];
  }

  private updateTimedChallengeExpiry(player: PlayerState, now: number): void {
    if (player.timedChallenge && player.timedChallenge.active && now >= player.timedChallenge.endsAt) {
      player.timedChallenge.active = false;
      if (!player.timedChallenge.completed) {
        pushJournal(player, makeJournal('quest', 'Signal Sprint expired. Start another anytime.', now));
      }
    }
  }

  public getWorld(playerId: unknown): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(playerId);
    this.updateTimedChallengeExpiry(player, now);
    return this.buildResponse(player, undefined, now);
  }

  private resolveLoginSpot(
    player: PlayerState,
    loginLocation?: LoginLocation
  ): { x: number; y: number; lat: number; lng: number; source: 'gps' | 'manual' | 'spawn' } {
    const scene = getSceneById(player.sceneId);
    const unlocked = getUnlockedSecretTiles(player);

    if (
      loginLocation &&
      typeof loginLocation.lat === 'number' &&
      typeof loginLocation.lng === 'number' &&
      Number.isFinite(loginLocation.lat) &&
      Number.isFinite(loginLocation.lng)
    ) {
      const clampedLat = Math.max(-85, Math.min(85, loginLocation.lat));
      const clampedLng = Math.max(-180, Math.min(180, loginLocation.lng));
      const worldTile = gpsToWorldTile(scene, clampedLat, clampedLng);

      // Inside Harbor Plaza starter district: snap cleanly to the nearest walkable street/plaza tile
      if (
        worldTile.x >= -1 &&
        worldTile.x <= scene.gridSize &&
        worldTile.y >= -1 &&
        worldTile.y <= scene.gridSize
      ) {
        const clamped = gpsToTile(scene, clampedLat, clampedLng);
        const walkable = findNearestWalkableTile(scene, clamped.x, clamped.y, unlocked, 4) ?? scene.spawn;
        const gps = tileToGps(scene, walkable.x, walkable.y);
        return { x: walkable.x, y: walkable.y, lat: gps.lat, lng: gps.lng, source: 'gps' };
      }

      // Anywhere else on Earth: spawn right at the player's real-world GPS location!
      return {
        x: Number(worldTile.x.toFixed(2)),
        y: Number(worldTile.y.toFixed(2)),
        lat: Number(clampedLat.toFixed(6)),
        lng: Number(clampedLng.toFixed(6)),
        source: 'gps',
      };
    }

    if (
      loginLocation &&
      typeof loginLocation.x === 'number' &&
      typeof loginLocation.y === 'number' &&
      Number.isFinite(loginLocation.x) &&
      Number.isFinite(loginLocation.y)
    ) {
      const walkable = findNearestWalkableTile(scene, loginLocation.x, loginLocation.y, unlocked, 3) ?? scene.spawn;
      const gps = tileToGps(scene, walkable.x, walkable.y);
      return {
        x: walkable.x,
        y: walkable.y,
        lat: gps.lat,
        lng: gps.lng,
        source: loginLocation.source === 'gps' ? 'gps' : 'manual',
      };
    }

    const spawnGps = tileToGps(scene, scene.spawn.x, scene.spawn.y);
    return { x: scene.spawn.x, y: scene.spawn.y, lat: spawnGps.lat, lng: spawnGps.lng, source: 'spawn' };
  }

  public startSession(
    playerId: unknown,
    displayName?: unknown,
    loginLocation?: LoginLocation
  ): WorldResponse {
    const now = Date.now();
    const id = sanitizePlayerId(playerId);
    const isNewPlayer = !this.db.players[id];
    const player = this.ensurePlayer(playerId, displayName);
    this.updateTimedChallengeExpiry(player, now);

    let catchUp: OfflineCatchUp | null = null;
    const elapsedSec = Math.floor((now - player.lastActiveAt) / 1000);
    if (!isNewPlayer && elapsedSec >= 35) {
      const cappedSec = Math.min(elapsedSec, 8 * 3600);
      const density = this.getCellDensity(player.sceneId, now);
      const minutes = cappedSec / 60;
      const distGain = Math.round(minutes * 6.5 * (1 + (player.skills.scouting.level - 1) * 0.08));
      const xpGain = Math.max(8, Math.round(minutes * 5.2 * density.yieldMultiplier));
      const goldGain = Math.max(4, Math.round(minutes * 2.4 * density.yieldMultiplier));
      const scrap = Math.max(1, Math.floor((minutes * 0.45) * density.yieldMultiplier));
      const shards = Math.floor((minutes * 0.32) * density.yieldMultiplier);
      const optics = Math.floor((minutes * 0.18) * density.yieldMultiplier);
      const ink = Math.floor((minutes * 0.15) * density.yieldMultiplier);

      player.distanceMeters += distGain;
      player.gold += goldGain;
      player.resources.scrapAlloys += scrap;
      player.resources.signalShards += shards;
      player.resources.opticLenses += optics;
      player.resources.mapInk += ink;
      const levelsGained = this.grantCharXp(player, xpGain);
      this.grantSkill(player, 'scouting', Math.max(4, Math.floor(xpGain * 0.35)));
      this.grantSkill(player, 'cartography', Math.max(3, Math.floor(xpGain * 0.25)));
      player.hp = Math.min(player.maxHp, player.hp + Math.min(35, Math.floor(minutes * 4)));
      player.revision += 1;

      catchUp = {
        elapsedSec: cappedSec,
        distanceMeters: distGain,
        xpGained: xpGain,
        goldGained: goldGain,
        resources: {
          scrapAlloys: scrap,
          signalShards: shards,
          opticLenses: optics,
          mapInk: ink,
        },
        levelsGained,
      };
      pushJournal(player, makeJournal('idle', `Idle patrol returned +${xpGain} XP and +${goldGain} Gold.`, now));
    }

    // Relocate character to their new login spot when starting fresh, after explicit logout,
    // or returning to a new session after being away (>= 60s).
    let message: string | undefined;
    const shouldRelocate =
      isNewPlayer || Boolean(player.relocateOnNextLogin) || elapsedSec >= 60;

    if (shouldRelocate) {
      const scene = getSceneById(player.sceneId);
      const spot = this.resolveLoginSpot(player, loginLocation);
      const movedFromPrev =
        Math.hypot(player.x - spot.x, player.y - spot.y) > 0.2 || Boolean(player.relocateOnNextLogin);

      player.x = spot.x;
      player.y = spot.y;
      player.lat = spot.lat;
      player.lng = spot.lng;
      player.relocateOnNextLogin = false;
      player.homeAnchor = {
        x: spot.x,
        y: spot.y,
        lat: spot.lat,
        lng: spot.lng,
        source: spot.source,
        setAt: now,
      };

      const existingReveal = new Set(player.revealedTiles);
      const revealRadius = getRevealRadius(player.skills.scouting.level);
      const newlyRevealed = computeNewlyRevealedTiles(scene.gridSize, spot.x, spot.y, revealRadius, existingReveal);
      if (newlyRevealed.length > 0) {
        player.revealedTiles = [...player.revealedTiles, ...newlyRevealed];
      }

      if (!isNewPlayer && movedFromPrev) {
        player.revision += 1;
        const spotLabel =
          spot.source === 'gps'
            ? 'your GPS check-in location'
            : spot.source === 'manual'
              ? `tile (${spot.x}, ${spot.y})`
              : 'Harbor Plaza';
        message = `Checked in at ${spotLabel}. Feel free to walk and explore.`;
        pushJournal(player, makeJournal('move', `Logged in at ${spotLabel}.`, now));
      }
    }

    player.lastActiveAt = now;
    this.schedulePersist();
    return this.buildResponse(player, { catchUp, message }, now);
  }

  public logoutPlayer(playerId: unknown): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(playerId);
    player.relocateOnNextLogin = true;
    player.lastActiveAt = now;
    player.revision += 1;
    pushJournal(
      player,
      makeJournal('move', 'Logged out. Character will appear at your next login location.', now)
    );
    this.persistNow();
    return this.buildResponse(
      player,
      { message: 'Logged out. You will spawn at your next check-in location.' },
      now
    );
  }

  public movePlayer(params: {
    playerId: unknown;
    x: number;
    y: number;
    lat?: number;
    lng?: number;
    expectedRevision?: number;
    actionId?: string;
    isBlink?: boolean;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;

    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const scene = getSceneById(player.sceneId);
    const hasGps =
      typeof params.lat === 'number' &&
      typeof params.lng === 'number' &&
      Number.isFinite(params.lat) &&
      Number.isFinite(params.lng);

    let nextLat: number;
    let nextLng: number;
    let tx: number;
    let ty: number;

    if (hasGps) {
      nextLat = Math.max(-85, Math.min(85, Number(params.lat)));
      nextLng = Math.max(-180, Math.min(180, Number(params.lng)));
      const wt = gpsToWorldTile(scene, nextLat, nextLng);
      tx = wt.x;
      ty = wt.y;
    } else {
      tx = Number(params.x);
      ty = Number(params.y);
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
        return this.buildResponse(player, { message: 'Invalid target coordinates.' }, now);
      }
      const gps = tileToGps(scene, tx, ty);
      nextLat = gps.lat;
      nextLng = gps.lng;
    }

    // Enforce Harbor Plaza wall/water collisions only when inside the starter 20x20 grid.
    // Outside Harbor Plaza, the entire real world is open to explore!
    const rx = Math.round(tx);
    const ry = Math.round(ty);
    const insideStarterGrid = rx >= 0 && ry >= 0 && rx < scene.gridSize && ry < scene.gridSize;
    if (insideStarterGrid) {
      const tile = scene.tiles[ry * scene.gridSize + rx];
      const unlocked = getUnlockedSecretTiles(player);
      if (tile && !tile.walkable && !unlocked.has(tileKey(tile.x, tile.y))) {
        return this.buildResponse(player, { message: 'Target tile is obstructed.' }, now);
      }
    }

    const meters = haversineMeters(player.lat, player.lng, nextLat, nextLng);
    const distTiles = meters / scene.metersPerTile;

    if (params.isBlink) {
      if (player.items.blinkTether <= 0) {
        return this.buildResponse(player, { message: 'Craft a Blink Tether first.' }, now);
      }
      if (distTiles > 5.8) {
        return this.buildResponse(player, { message: 'Blink target is out of range.' }, now);
      }
    }

    // Anti-cheat step cap aligned with the 244m world visibility horizon
    const maxStepMeters = params.isBlink ? 120 : VIEW_RADIUS_METERS + 30;
    if (meters > maxStepMeters) {
      return this.buildResponse(player, { message: 'Target is beyond your 244m view distance.' }, now);
    }

    player.x = Number(tx.toFixed(2));
    player.y = Number(ty.toFixed(2));
    player.lat = Number(nextLat.toFixed(6));
    player.lng = Number(nextLng.toFixed(6));

    // Reveal fog-of-war tiles when inside Harbor Plaza
    let newlyRevealed: string[] = [];
    if (insideStarterGrid) {
      const existingReveal = new Set(player.revealedTiles);
      const revealRadius = getRevealRadius(player.skills.scouting.level);
      newlyRevealed = computeNewlyRevealedTiles(scene.gridSize, player.x, player.y, revealRadius, existingReveal);
      if (newlyRevealed.length > 0) {
        player.revealedTiles = [...player.revealedTiles, ...newlyRevealed];
        this.grantSkill(player, 'cartography', newlyRevealed.length * 2);
        this.grantCharXp(player, newlyRevealed.length * 2);
      }
    }

    let xpGained = newlyRevealed.length * 2;
    let goldGained = 0;
    const skillXpGained: Partial<Record<SkillId, number>> = {};
    const skillsLeveled: SkillId[] = [];

    if (meters >= 1) {
      player.distanceMeters = Number((player.distanceMeters + meters).toFixed(1));
      const travelXp = Math.max(1, Math.floor(meters / 6));
      xpGained += travelXp;
      const scoutXp = Math.max(1, Math.floor(meters / 5));
      if (this.grantSkill(player, 'scouting', scoutXp)) skillsLeveled.push('scouting');
      skillXpGained.scouting = scoutXp;
      if (this.grantCharXp(player, travelXp) > 0) {
        pushJournal(player, makeJournal('level', `Reached Level ${player.level}! Max HP increased.`, now));
      }
    }

    // Collect ground pickups inside pickup radius (expanded by Signal Magnet)
    const pickupReach = hasBuff(player, 'magnet', now) ? 2.8 : 1.15;
    const collectedNow: string[] = [];
    const itemsEarned: Partial<Record<ToolItemId, number>> = {};
    for (const pk of scene.pickups) {
      if (player.collectedPickups.includes(pk.id)) continue;
      if (pk.secretOnly) {
        const requiredLever = pk.secretLeverId ?? 'lever_pier_valve';
        if (!player.activatedLevers.includes(requiredLever)) continue;
      }
      if (Math.hypot(pk.x - player.x, pk.y - player.y) <= pickupReach) {
        player.collectedPickups.push(pk.id);
        collectedNow.push(pk.name);
        if (pk.kind === 'gold') {
          player.gold += pk.amount;
          goldGained += pk.amount;
        } else if (pk.kind === 'potion') {
          player.items.healthPotion += pk.amount;
          itemsEarned.healthPotion = (itemsEarned.healthPotion ?? 0) + pk.amount;
        } else if (pk.kind === 'key') {
          player.items.relayKey += pk.amount;
          itemsEarned.relayKey = (itemsEarned.relayKey ?? 0) + pk.amount;
        } else if (pk.kind === 'speed') {
          addOrExtendBuff(player, 'speed', 'Stride +40%', 45, now);
        } else if (pk.kind === 'magnet') {
          addOrExtendBuff(player, 'magnet', 'Magnet', 45, now);
        } else if (pk.kind === 'shield') {
          addOrExtendBuff(player, 'shield', 'Phase Shield', 25, now);
        }
        pushJournal(player, makeJournal('gather', `Picked up ${pk.name}.`, now));
      }
    }

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      collectedNow.length > 0 || newlyRevealed.length >= 4
        ? {
            reward: {
              xpGained,
              goldGained,
              skillXpGained,
              resources: {},
              items: Object.keys(itemsEarned).length > 0 ? itemsEarned : undefined,
              critical: false,
              leveledUp: false,
              skillsLeveled,
              headline: collectedNow.length > 0 ? collectedNow.join(', ') : `Charted +${newlyRevealed.length} tiles`,
              detail: newlyRevealed.length > 0 ? `${newlyRevealed.length} new map tiles revealed` : 'Added to inventory',
            },
          }
        : undefined,
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public gatherNode(params: {
    playerId: unknown;
    nodeId: string;
    expectedRevision?: number;
    actionId?: string;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;

    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    this.updateTimedChallengeExpiry(player, now);
    const scene = getSceneById(player.sceneId);
    const worldNodes = params.nodeId.startsWith('wsn_')
      ? getWorldStreamNodes(scene, player.lat, player.lng, VIEW_RADIUS_METERS)
      : [];
    const node =
      scene.nodes.find((n) => n.id === params.nodeId) ??
      worldNodes.find((n) => n.id === params.nodeId);
    if (!node) {
      return this.buildResponse(player, { message: 'Signal node not found within range.' }, now);
    }

    if (node.secretOnly) {
      const requiredLever = node.secretLeverId ?? 'lever_pier_valve';
      if (!player.activatedLevers.includes(requiredLever)) {
        const leverLabel = scene.levers.find((l) => l.id === requiredLever)?.name ?? 'Control Lever';
        return this.buildResponse(player, { message: `Flip the ${leverLabel} to unlock this vault.` }, now);
      }
    }

    if (node.secretOnly && player.items.relayKey > 0) {
      // Bonus key not strictly required on repeat, just rewarding if present
    }

    const reachMeters = (getGatherRadius(player, now) + 0.35) * scene.metersPerTile;
    const nodeGps =
      'lat' in node && 'lng' in node && typeof node.lat === 'number' && typeof node.lng === 'number'
        ? { lat: node.lat, lng: node.lng }
        : tileToGps(scene, node.x, node.y);
    const distMeters = haversineMeters(player.lat, player.lng, nodeGps.lat, nodeGps.lng);
    if (distMeters > reachMeters) {
      return this.buildResponse(player, { message: `Move closer to ${node.name}.` }, now);
    }

    const readyAt = player.nodeCooldowns[node.id] ?? 0;
    if (readyAt > now) {
      const waitSec = Math.ceil((readyAt - now) / 1000);
      return this.buildResponse(player, { message: `${node.name} recharging (${waitSec}s).` }, now);
    }

    const density = this.getCellDensity(scene.id, now);
    const salvageMult = 1 + (player.skills.salvaging.level - 1) * 0.06;
    const critChance = getCritChance(player.skills.salvaging.level, player.classId);
    const rareChance = getRareChance(player.skills.signalTuning.level, density.rareChanceBonus, player.classId);
    const critical = Math.random() < critChance;
    const rareHit = Math.random() < rareChance;

    const primaryQty = Math.max(
      1,
      Math.floor(node.baseYield * salvageMult * density.yieldMultiplier * density.windowMultiplier) * (critical ? 2 : 1)
    );
    const secondaryQty = rareHit ? Math.max(1, Math.floor(node.tier * (critical ? 2 : 1))) : 0;

    const resourcesEarned: Partial<Record<ResourceId, number>> = {
      [node.primaryResource]: primaryQty,
    };
    player.resources[node.primaryResource] += primaryQty;
    if (secondaryQty > 0) {
      resourcesEarned[node.secondaryResource] = secondaryQty;
      player.resources[node.secondaryResource] += secondaryQty;
    }

    const classGoldMult = player.classId === 'scavenger' ? 1.1 : 1.0;
    const goldGained = Math.round((8 + node.tier * 5) * density.yieldMultiplier * classGoldMult * (critical ? 1.5 : 1));
    player.gold += goldGained;
    this.addReputation(player, 6 + node.tier * 2, now);

    const xpGained = Math.round((20 + node.tier * 12) * density.yieldMultiplier * (critical ? 1.4 : 1));
    const levelsGained = this.grantCharXp(player, xpGained);

    const skillXpGained: Partial<Record<SkillId, number>> = {
      salvaging: 14 + node.tier * 4,
      cartography: 8 + node.tier * 2,
    };
    if (node.kind === 'bluetooth' || node.kind === 'wifi') {
      skillXpGained.signalTuning = 16 + node.tier * 4;
    } else {
      skillXpGained.scouting = 14 + node.tier * 3;
    }

    const skillsLeveled: SkillId[] = [];
    for (const [skillKey, gain] of Object.entries(skillXpGained) as Array<[SkillId, number]>) {
      if (this.grantSkill(player, skillKey, gain)) {
        skillsLeveled.push(skillKey);
      }
    }

    const cdSec = Math.max(8, Math.round(node.baseCooldownSec * getCooldownMultiplier(player.skills.cartography.level)));
    player.nodeCooldowns[node.id] = now + cdSec * 1000;
    player.totalGathers += 1;

    // Timed challenge progress
    if (player.timedChallenge && player.timedChallenge.active && !player.timedChallenge.completed) {
      player.timedChallenge.progress += 1;
      if (player.timedChallenge.progress >= player.timedChallenge.target) {
        player.timedChallenge.completed = true;
        player.timedChallenge.active = false;
        player.gold += 50;
        this.grantCharXp(player, 90);
        pushJournal(player, makeJournal('quest', 'Signal Sprint cleared! +90 XP and +50 Gold.', now));
      }
    }

    const resSummary = Object.entries(resourcesEarned)
      .map(([k, v]) => `+${v} ${RESOURCE_META[k as ResourceId].shortLabel}`)
      .join(' · ');

    pushJournal(
      player,
      makeJournal('gather', `${critical ? 'Critical gather at ' : 'Gathered '}${node.name}: ${resSummary}.`, now)
    );
    if (levelsGained > 0) {
      pushJournal(player, makeJournal('level', `Reached Level ${player.level}! HP and Armor refilled.`, now));
    }
    for (const s of skillsLeveled) {
      pushJournal(player, makeJournal('level', `${SKILL_META[s].label} rose to Lv ${player.skills[s].level}.`, now));
    }

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      {
        reward: {
          xpGained,
          goldGained,
          skillXpGained,
          resources: resourcesEarned,
          critical,
          leveledUp: levelsGained > 0,
          skillsLeveled,
          headline: critical ? `Critical · ${node.name}` : node.name,
          detail: `${resSummary} · +${goldGained} Gold`,
        },
      },
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public logSignal(params: {
    playerId: unknown;
    source: SignalSource;
    bluetoothCount: number;
    wifiCount: number;
    expectedRevision?: number;
    actionId?: string;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;

    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const sinceLast = now - player.lastSignalLogAt;
    if (sinceLast < SIGNAL_LOG_COOLDOWN_MS) {
      const waitSec = Math.ceil((SIGNAL_LOG_COOLDOWN_MS - sinceLast) / 1000);
      return this.buildResponse(player, { message: `Scanner cooling down (${waitSec}s).` }, now);
    }

    const bt = Math.max(0, Math.min(40, Math.round(Number(params.bluetoothCount) || 0)));
    const wifi = Math.max(0, Math.min(50, Math.round(Number(params.wifiCount) || 0)));
    const validSources: SignalSource[] = ['web-bluetooth', 'gps-walk', 'manual-log', 'desktop-sim'];
    const source: SignalSource = validSources.includes(params.source) ? params.source : 'desktop-sim';

    // Convert raw BT + Wi-Fi density into normalized intensity (0.45..1.95)
    const rawIntensity = Number(Math.min(1.95, Math.max(0.45, 0.45 + bt * 0.065 + wifi * 0.042)).toFixed(2));
    const cellKey = player.sceneId;
    const obs: SignalObservation = {
      id: crypto.randomUUID(),
      timestamp: now,
      source,
      bluetoothCount: bt,
      wifiCount: wifi,
      rawIntensity,
      cellKey,
    };

    const list = (this.db.observations[cellKey] ??= []);
    list.push(obs);
    if (list.length > MAX_OBSERVATIONS_PER_CELL) {
      list.splice(0, list.length - MAX_OBSERVATIONS_PER_CELL);
    }

    // Small radar pulse reveals nearby fog tiles too
    const scene = getSceneById(player.sceneId);
    const existingReveal = new Set(player.revealedTiles);
    const newlyRevealed = computeNewlyRevealedTiles(scene.gridSize, player.x, player.y, 3.8, existingReveal);
    if (newlyRevealed.length > 0) {
      player.revealedTiles = [...player.revealedTiles, ...newlyRevealed];
    }

    player.totalSignalsLogged += 1;
    player.lastSignalLogAt = now;
    const xpGained = 18;
    const goldGained = 10;
    player.gold += goldGained;
    this.addReputation(player, 8, now);
    const levelsGained = this.grantCharXp(player, xpGained);
    const skillsLeveled: SkillId[] = [];
    if (this.grantSkill(player, 'signalTuning', 16)) skillsLeveled.push('signalTuning');
    if (this.grantSkill(player, 'cartography', 12)) skillsLeveled.push('cartography');
    player.revision += 1;
    player.lastActiveAt = now;

    pushJournal(
      player,
      makeJournal('signal', `Logged ${bt} BT · ${wifi} Wi-Fi signals (${source === 'web-bluetooth' ? 'Live BT' : 'Emulated'}).`, now)
    );
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      {
        reward: {
          xpGained,
          goldGained,
          skillXpGained: { signalTuning: 16, cartography: 12 },
          resources: {},
          critical: false,
          leveledUp: levelsGained > 0,
          skillsLeveled,
          headline: `Signal Pulse Logged`,
          detail: `${bt} BT · ${wifi} Wi-Fi · ${newlyRevealed.length > 0 ? `+${newlyRevealed.length} tiles revealed` : 'Density updated'}`,
        },
      },
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public flipLever(params: {
    playerId: unknown;
    leverId: string;
    expectedRevision?: number;
    actionId?: string;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const scene = getSceneById(player.sceneId);
    const lever = scene.levers.find((l) => l.id === params.leverId);
    if (!lever) return this.buildResponse(player, { message: 'Lever not found.' }, now);

    if (Math.hypot(lever.x - player.x, lever.y - player.y) > 2.5) {
      return this.buildResponse(player, { message: `Walk closer to ${lever.name}.` }, now);
    }

    if (player.activatedLevers.includes(lever.id)) {
      return this.buildResponse(player, { message: `${lever.name} is already active.` }, now);
    }

    player.activatedLevers.push(lever.id);
    // Reveal the secret vault door area
    const revealSet = new Set(player.revealedTiles);
    const secretReveal = computeNewlyRevealedTiles(scene.gridSize, 1, 9, 2.2, revealSet);
    player.revealedTiles = [...player.revealedTiles, ...secretReveal];

    const xpGained = 45;
    const goldGained = 25;
    player.gold += goldGained;
    this.addReputation(player, 18, now);
    this.grantCharXp(player, xpGained);
    this.grantSkill(player, 'cartography', 24);
    pushJournal(player, makeJournal('quest', `Flipped ${lever.name}. Hazards disabled & Vault Gate opened!`, now));

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      {
        reward: {
          xpGained,
          goldGained,
          skillXpGained: { cartography: 24 },
          resources: {},
          critical: false,
          leveledUp: false,
          skillsLeveled: [],
          headline: 'Vault Gate Unsealed',
          detail: 'Hazards shut down · West secret alcove open',
        },
      },
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public applyHazardHit(params: {
    playerId: unknown;
    sourceName: string;
    damage: number;
    expectedRevision?: number;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    // Rate limit hits so a player can't be shredded instantaneously
    if (now - player.lastHazardHitAt < 1400) {
      return this.buildResponse(player, undefined, now);
    }
    player.lastHazardHitAt = now;

    if (hasBuff(player, 'shield', now)) {
      return this.buildResponse(player, { message: 'Phase Shield absorbed the hit!' }, now);
    }

    const dmg = Math.max(4, Math.min(35, Math.round(Number(params.damage) || 12)));
    let remaining = dmg;
    if (player.armor > 0) {
      const absorbed = Math.min(player.armor, Math.ceil(remaining * 0.65));
      player.armor -= absorbed;
      remaining -= absorbed;
    }
    player.hp = Math.max(0, player.hp - remaining);

    let respawned = false;
    if (player.hp <= 0) {
      const scene = getSceneById(player.sceneId);
      player.lives = Math.max(0, player.lives - 1);
      if (player.lives <= 0) {
        player.lives = player.maxLives;
        pushJournal(player, makeJournal('hazard', 'Out of lives — rescued back to Harbor Plaza.', now));
      } else {
        pushJournal(player, makeJournal('hazard', `Downed by ${params.sourceName}. Returned to Plaza (${player.lives} lives left).`, now));
      }
      player.hp = player.maxHp;
      player.armor = player.maxArmor;
      player.x = scene.spawn.x;
      player.y = scene.spawn.y;
      const gps = tileToGps(scene, player.x, player.y);
      player.lat = gps.lat;
      player.lng = gps.lng;
      respawned = true;
    } else {
      pushJournal(player, makeJournal('hazard', `${params.sourceName} dealt ${dmg} impact damage.`, now));
    }

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();
    return this.buildResponse(
      player,
      { message: respawned ? 'Returned to Harbor Plaza safely.' : `Hit by ${params.sourceName} (-${dmg})` },
      now
    );
  }

  public clearEnemy(params: {
    playerId: unknown;
    enemyId: string;
    expectedRevision?: number;
    actionId?: string;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const scene = getSceneById(player.sceneId);
    const enemy = scene.enemies.find((e) => e.id === params.enemyId);
    if (!enemy) return this.buildResponse(player, { message: 'Construct not found.' }, now);

    const respawnAt = player.clearedEnemies[enemy.id] ?? 0;
    if (respawnAt > now) {
      return this.buildResponse(player, { message: `${enemy.name} is already powered down.` }, now);
    }

    player.clearedEnemies[enemy.id] = now + enemy.respawnSec * 1000;
    player.totalEnemiesCleared += 1;
    player.gold += enemy.rewardGold;
    this.addReputation(player, 10, now);
    const levelsGained = this.grantCharXp(player, enemy.rewardXp);
    const scrapGain = 2;
    player.resources.scrapAlloys += scrapGain;
    this.grantSkill(player, 'salvaging', 12);
    pushJournal(player, makeJournal('enemy', `EMP tagged ${enemy.name}: +${enemy.rewardXp} XP · +${enemy.rewardGold} Gold.`, now));

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      {
        reward: {
          xpGained: enemy.rewardXp,
          goldGained: enemy.rewardGold,
          skillXpGained: { salvaging: 12 },
          resources: { scrapAlloys: scrapGain },
          critical: false,
          leveledUp: levelsGained > 0,
          skillsLeveled: [],
          headline: `Tagged ${enemy.name}`,
          detail: `+${enemy.rewardGold} Gold · +${scrapGain} Scrap`,
        },
      },
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public craftItem(params: {
    playerId: unknown;
    recipeId: string;
    expectedRevision?: number;
    actionId?: string;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const cached = this.checkIdempotency(player.playerId, params.actionId);
    if (cached) return cached;
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const recipe = CRAFTING_RECIPES.find((r) => r.id === params.recipeId);
    if (!recipe) return this.buildResponse(player, { message: 'Recipe not found.' }, now);

    const discountMult = player.reputation >= 250 ? 0.9 : 1.0;
    const effectiveGoldCost = Math.max(1, Math.floor(recipe.costGold * discountMult));
    if (player.gold < effectiveGoldCost) {
      return this.buildResponse(player, { message: `Need ${effectiveGoldCost} Gold.` }, now);
    }
    for (const [resId, cost] of Object.entries(recipe.costResources) as Array<[ResourceId, number]>) {
      if ((player.resources[resId] ?? 0) < cost) {
        return this.buildResponse(player, { message: `Need ${cost} ${RESOURCE_META[resId].label}.` }, now);
      }
    }

    player.gold -= effectiveGoldCost;
    for (const [resId, cost] of Object.entries(recipe.costResources) as Array<[ResourceId, number]>) {
      player.resources[resId] -= cost;
    }

    player.items[recipe.outputId] = (player.items[recipe.outputId] ?? 0) + recipe.outputQty;
    const xpGained = 14;
    this.grantCharXp(player, xpGained);
    pushJournal(player, makeJournal('craft', `Crafted ${recipe.outputQty}× ${recipe.name}.`, now));

    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();

    const response = this.buildResponse(
      player,
      {
        reward: {
          xpGained,
          goldGained: 0,
          skillXpGained: {},
          resources: {},
          items: { [recipe.outputId]: recipe.outputQty },
          critical: false,
          leveledUp: false,
          skillsLeveled: [],
          headline: `Crafted ${recipe.name}`,
          detail: ITEM_META[recipe.outputId].description,
        },
      },
      now
    );
    this.cacheAction(player.playerId, params.actionId, response);
    return response;
  }

  public useItem(params: {
    playerId: unknown;
    itemId: ToolItemId;
    expectedRevision?: number;
  }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const qty = player.items[params.itemId] ?? 0;
    if (qty <= 0) {
      return this.buildResponse(player, { message: 'Item not available in inventory.' }, now);
    }

    let message = '';
    if (params.itemId === 'healthPotion') {
      player.items.healthPotion -= 1;
      player.hp = Math.min(player.maxHp, player.hp + 45);
      message = 'Restored +45 HP.';
    } else if (params.itemId === 'fieldVest') {
      player.items.fieldVest -= 1;
      player.maxArmor = Math.min(125, player.maxArmor + 25);
      player.armor = player.maxArmor;
      message = `Equipped Field Vest (${player.maxArmor} max Armor).`;
    } else if (params.itemId === 'speedBoost') {
      player.items.speedBoost -= 1;
      addOrExtendBuff(player, 'speed', 'Stride +40%', 60, now);
      message = 'Stride Tonic active (+40% speed, 60s).';
    } else if (params.itemId === 'signalMagnet') {
      player.items.signalMagnet -= 1;
      addOrExtendBuff(player, 'magnet', 'Magnet', 60, now);
      message = 'Signal Magnet active (60s).';
    } else if (params.itemId === 'phaseShield') {
      player.items.phaseShield -= 1;
      addOrExtendBuff(player, 'shield', 'Phase Shield', 25, now);
      message = 'Phase Shield active (25s).';
    } else {
      return this.buildResponse(player, { message: `${ITEM_META[params.itemId].label} is used automatically when exploring.` }, now);
    }

    pushJournal(player, makeJournal('craft', message, now));
    player.revision += 1;
    player.lastActiveAt = now;
    this.schedulePersist();
    return this.buildResponse(player, { message }, now);
  }

  public startTimedChallenge(params: { playerId: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    player.timedChallenge = {
      id: 'sprint_3_nodes',
      active: true,
      startedAt: now,
      endsAt: now + 60 * 1000,
      progress: 0,
      target: 3,
      completed: false,
    };
    pushJournal(player, makeJournal('quest', 'Started Signal Sprint: gather 3 nodes within 60 seconds.', now));
    player.revision += 1;
    this.schedulePersist();
    return this.buildResponse(player, { message: 'Signal Sprint started! Gather 3 nodes in 60s.' }, now);
  }

  public claimQuest(params: { playerId: unknown; questId: string; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const scene = getSceneById(player.sceneId);
    const quest = scene.quests.find((q) => q.id === params.questId);
    if (!quest) return this.buildResponse(player, { message: 'Quest not found.' }, now);
    if (player.claimedQuests.includes(quest.id)) {
      return this.buildResponse(player, { message: 'Reward already claimed.' }, now);
    }

    const totalTiles = scene.gridSize * scene.gridSize;
    const progress = getQuestProgress(quest.id, player, totalTiles);

    if (progress < quest.target) {
      return this.buildResponse(player, { message: 'Objective not completed yet.' }, now);
    }

    player.claimedQuests.push(quest.id);
    player.gold += quest.rewardGold;
    this.addReputation(player, 25, now);
    const levelsGained = this.grantCharXp(player, quest.rewardXp);
    const items: Partial<Record<ToolItemId, number>> = {};
    if (quest.rewardItem) {
      player.items[quest.rewardItem.id] = (player.items[quest.rewardItem.id] ?? 0) + quest.rewardItem.qty;
      items[quest.rewardItem.id] = quest.rewardItem.qty;
    }

    pushJournal(player, makeJournal('quest', `Completed "${quest.title}" (+${quest.rewardXp} XP · +${quest.rewardGold} Gold).`, now));
    player.revision += 1;
    this.schedulePersist();

    return this.buildResponse(
      player,
      {
        reward: {
          xpGained: quest.rewardXp,
          goldGained: quest.rewardGold,
          skillXpGained: {},
          resources: {},
          items: Object.keys(items).length > 0 ? items : undefined,
          critical: false,
          leveledUp: levelsGained > 0,
          skillsLeveled: [],
          headline: `Quest Complete`,
          detail: `${quest.title} · +${quest.rewardGold} Gold`,
        },
      },
      now
    );
  }

  public claimBonusSupply(params: { playerId: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    const elapsed = now - player.lastBonusSupplyAt;
    if (player.lastBonusSupplyAt > 0 && elapsed < BONUS_SUPPLY_COOLDOWN_MS) {
      const hrs = Math.ceil((BONUS_SUPPLY_COOLDOWN_MS - elapsed) / (60 * 60 * 1000));
      return this.buildResponse(player, { message: `Daily supply available in ${hrs}h.` }, now);
    }

    player.lastBonusSupplyAt = now;
    player.gold += 40;
    player.items.speedBoost += 1;
    pushJournal(player, makeJournal('quest', 'Claimed optional daily bonus supply (+40 Gold · Stride Tonic).', now));
    player.revision += 1;
    this.schedulePersist();

    return this.buildResponse(
      player,
      {
        reward: {
          xpGained: 0,
          goldGained: 40,
          skillXpGained: {},
          resources: {},
          items: { speedBoost: 1 },
          critical: false,
          leveledUp: false,
          skillsLeveled: [],
          headline: 'Bonus Supply Claimed',
          detail: '+40 Gold · +1 Stride Tonic',
        },
      },
      now
    );
  }

  public updateProfile(params: { playerId: unknown; displayName: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    player.displayName = sanitizeDisplayName(params.displayName);
    player.revision += 1;
    this.schedulePersist();
    return this.buildResponse(player, { message: 'Explorer name updated.' }, now);
  }

  public resetPlayer(playerId: unknown): WorldResponse {
    const now = Date.now();
    const id = sanitizePlayerId(playerId);
    const prevName = this.db.players[id]?.displayName ?? 'Explorer';
    this.db.players[id] = createInitialPlayer(id, prevName, now);
    this.db.actionCache[id] = [];
    this.persistNow();
    return this.buildResponse(this.db.players[id], { message: 'Character reset to Level 1.' }, now);
  }

  public selectClass(params: { playerId: unknown; classId: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    if (!VALID_CLASSES.includes(params.classId as ExplorerClass)) {
      return this.buildResponse(player, { message: 'Unknown explorer role.' }, now);
    }
    player.classId = params.classId as ExplorerClass;
    player.revision += 1;
    pushJournal(player, makeJournal('npc', `Switched role to ${player.classId[0].toUpperCase()}${player.classId.slice(1)}.`, now));
    this.schedulePersist();
    return this.buildResponse(player, { message: `Role set to ${player.classId}.` }, now);
  }

  public selectRealm(params: { playerId: unknown; realmId: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    if (!VALID_REALMS.includes(params.realmId as RealmId)) {
      return this.buildResponse(player, { message: 'Unknown realm.' }, now);
    }
    player.realmId = params.realmId as RealmId;
    player.revision += 1;
    this.schedulePersist();
    return this.buildResponse(player, { message: `Switched realm.` }, now);
  }

  public toggleMount(params: { playerId: unknown; expectedRevision?: number }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const conflict = this.checkRevisionConflict(player, params.expectedRevision, now);
    if (conflict) return conflict;

    if (!player.mountUnlocked && player.reputation < 100) {
      return this.buildResponse(player, { message: 'Reach 100 Reputation (Regular) to unlock Harbor Steed.' }, now);
    }
    player.mountUnlocked = true;
    player.mountEquipped = !player.mountEquipped;
    player.revision += 1;
    this.schedulePersist();
    return this.buildResponse(
      player,
      { message: player.mountEquipped ? 'Harbor Steed equipped (+25% speed).' : 'Dismounted Harbor Steed.' },
      now
    );
  }

  public getChat(playerId: unknown): { chat: ChatMessage[]; peers: PeerMarker[]; serverTime: number } {
    const now = Date.now();
    const player = this.ensurePlayer(playerId);
    return {
      chat: (this.db.chat[player.realmId] ?? []).slice(-30),
      peers: this.getPeersForPlayer(player, now),
      serverTime: now,
    };
  }

  public sendChat(params: { playerId: unknown; text: unknown }): WorldResponse {
    const now = Date.now();
    const player = this.ensurePlayer(params.playerId);
    const prevTs = this.lastChatByPlayer.get(player.playerId) ?? 0;
    if (now - prevTs < CHAT_COOLDOWN_MS) {
      return this.buildResponse(player, { message: 'Please wait a moment before sending another message.' }, now);
    }

    const raw = typeof params.text === 'string' ? params.text : '';
    const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!cleaned) {
      return this.buildResponse(player, { message: 'Message cannot be empty.' }, now);
    }

    const list = (this.db.chat[player.realmId] ??= []);
    list.push({
      id: crypto.randomUUID(),
      realmId: player.realmId,
      playerId: player.playerId,
      author: player.displayName,
      classId: player.classId,
      text: cleaned,
      timestamp: now,
    });
    if (list.length > MAX_CHAT_PER_REALM) {
      list.splice(0, list.length - MAX_CHAT_PER_REALM);
    }
    this.lastChatByPlayer.set(player.playerId, now);
    player.lastActiveAt = now;
    this.schedulePersist();
    return this.buildResponse(player, undefined, now);
  }

  public getPlayerCount(): number {
    return Object.keys(this.db.players).length;
  }

  public getRealmPeers(realmId: RealmId, now = Date.now()): PeerMarker[] {
    const cutoff = now - 24 * 60 * 60 * 1000;
    return Object.values(this.db.players)
      .filter((p) => p.realmId === realmId && p.lastActiveAt >= cutoff)
      .slice(0, 24)
      .map((p) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        classId: p.classId,
        level: p.level,
        x: p.x,
        y: p.y,
        lat: p.lat,
        lng: p.lng,
        mountEquipped: p.mountEquipped,
        lastActiveAt: p.lastActiveAt,
      }));
  }

  public getRealmChat(realmId: RealmId): ChatMessage[] {
    return (this.db.chat[realmId] ?? []).slice(-30);
  }
}

export const gameStore = new GameStore();
