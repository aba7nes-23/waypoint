export type SkillId = 'scouting' | 'signalTuning' | 'salvaging' | 'cartography';

export type ResourceId = 'scrapAlloys' | 'signalShards' | 'opticLenses' | 'mapInk';

export type ToolItemId =
  | 'healthPotion'
  | 'fieldVest'
  | 'relayKey'
  | 'signalMagnet'
  | 'speedBoost'
  | 'phaseShield'
  | 'blinkTether';

export type NodeKind = 'bluetooth' | 'wifi' | 'landmark';

export type BiomeId = 'city' | 'jungle' | 'desert' | 'space';

export type SurfaceType =
  | 'road'
  | 'sidewalk'
  | 'plaza'
  | 'park'
  | 'water'
  | 'building'
  | 'dock'
  | 'sand'
  | 'deck'
  | 'secret';

export type SignalSource = 'web-bluetooth' | 'gps-walk' | 'manual-log' | 'desktop-sim';

export type DayWindow = 'Dawn' | 'Midday' | 'Dusk' | 'Night';

export type ActivityBand = 'Quiet' | 'Moderate' | 'Busy' | 'Peak';

export type BuffType = 'speed' | 'magnet' | 'shield';

export type ExplorerClass = 'pathfinder' | 'signalist' | 'scavenger';

export type RealmId = 'harbor-standard' | 'harbor-quiet' | 'harbor-rush';

export interface ChatMessage {
  id: string;
  realmId: RealmId;
  playerId: string;
  author: string;
  classId: ExplorerClass;
  text: string;
  timestamp: number;
}

export interface PeerMarker {
  playerId: string;
  displayName: string;
  classId: ExplorerClass;
  level: number;
  x: number;
  y: number;
  lat?: number;
  lng?: number;
  mountEquipped: boolean;
  lastActiveAt: number;
}

export interface LoginLocation {
  lat?: number;
  lng?: number;
  x?: number;
  y?: number;
  source?: 'gps' | 'manual' | 'spawn';
}

export interface HomeAnchor {
  x: number;
  y: number;
  lat: number;
  lng: number;
  source: 'gps' | 'manual' | 'spawn';
  setAt: number;
}

export interface ActiveBuff {
  type: BuffType;
  label: string;
  expiresAt: number;
}

export interface TileDef {
  x: number;
  y: number;
  surface: SurfaceType;
  walkable: boolean;
  biomeZone: BiomeId;
  elevation: number;
  building?: {
    height: number;
    roofColor: string;
    leftColor: string;
    rightColor: string;
    label?: string;
    spriteSlot?: string;
    hasAntenna?: boolean;
    isSecretDoor?: boolean;
  };
  tree?: boolean;
  lamp?: boolean;
  fountain?: boolean;
}

export interface SignalNodeDef {
  id: string;
  name: string;
  kind: NodeKind;
  x: number;
  y: number;
  tier: 1 | 2 | 3;
  baseCooldownSec: number;
  baseYield: number;
  primaryResource: ResourceId;
  secondaryResource: ResourceId;
  description: string;
  secretOnly?: boolean;
  secretLeverId?: string;
  spriteSlot?: string;
}

export interface HazardDef {
  id: string;
  name: string;
  kind: 'steam_vent' | 'pulse_grate' | 'shock_pylon';
  x: number;
  y: number;
  cycleSec: number;
  warnSec: number;
  activeSec: number;
  phaseOffsetSec: number;
  damage: number;
  disabledByLeverId?: string;
}

export interface LeverDef {
  id: string;
  name: string;
  x: number;
  y: number;
  description: string;
  unlocksSecretTiles?: Array<{ x: number; y: number }>;
  disablesHazardIds?: string[];
}

export interface NpcDef {
  id: string;
  name: string;
  role: 'guide' | 'trader' | 'neutral';
  x: number;
  y: number;
  title: string;
  accent: string;
  lines: string[];
}

export interface EnemyPatrolDef {
  id: string;
  name: string;
  kind: 'patrol_drone' | 'stray_hound' | 'arc_wisp';
  waypoints: Array<{ x: number; y: number }>;
  speed: number;
  damage: number;
  rewardGold: number;
  rewardXp: number;
  alertRadius: number;
  respawnSec: number;
}

export interface GroundPickupDef {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: 'gold' | 'potion' | 'key' | 'speed' | 'magnet' | 'shield';
  amount: number;
  secretOnly?: boolean;
  secretLeverId?: string;
}

export interface QuestDef {
  id: string;
  title: string;
  kind: 'primary' | 'side' | 'timed';
  description: string;
  target: number;
  rewardXp: number;
  rewardGold: number;
  rewardItem?: { id: ToolItemId; qty: number };
}

export interface CraftingRecipe {
  id: string;
  name: string;
  outputId: ToolItemId;
  outputQty: number;
  category: 'combine' | 'trade';
  description: string;
  costGold: number;
  costResources: Partial<Record<ResourceId, number>>;
  costItems?: Partial<Record<ToolItemId, number>>;
}

export interface BiomePalette {
  id: BiomeId;
  name: string;
  skyTop: string;
  skyBottom: string;
  fog: string;
  fogLine: string;
  ground: string;
  accent: string;
}

export interface SceneDef {
  id: string;
  name: string;
  subtitle: string;
  biome: BiomeId;
  gridSize: number;
  originLat: number;
  originLng: number;
  metersPerTile: number;
  spawn: { x: number; y: number };
  tiles: TileDef[];
  nodes: SignalNodeDef[];
  hazards: HazardDef[];
  levers: LeverDef[];
  npcs: NpcDef[];
  enemies: EnemyPatrolDef[];
  pickups: GroundPickupDef[];
  quests: QuestDef[];
}

export interface SkillProgress {
  level: number;
  xp: number;
  totalXp: number;
}

export interface JournalEntry {
  id: string;
  timestamp: number;
  kind: 'gather' | 'level' | 'signal' | 'move' | 'idle' | 'quest' | 'hazard' | 'craft' | 'npc' | 'enemy';
  message: string;
}

export interface TimedChallengeState {
  id: string;
  active: boolean;
  startedAt: number;
  endsAt: number;
  progress: number;
  target: number;
  completed: boolean;
}

export interface PlayerState {
  playerId: string;
  displayName: string;
  classId: ExplorerClass;
  realmId: RealmId;
  reputation: number;
  mountUnlocked: boolean;
  mountEquipped: boolean;
  revision: number;
  sceneId: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  level: number;
  xp: number;
  totalXp: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  lives: number;
  maxLives: number;
  gold: number;
  distanceMeters: number;
  totalGathers: number;
  totalSignalsLogged: number;
  totalEnemiesCleared: number;
  skills: Record<SkillId, SkillProgress>;
  resources: Record<ResourceId, number>;
  items: Record<ToolItemId, number>;
  nodeCooldowns: Record<string, number>;
  revealedTiles: string[];
  activatedLevers: string[];
  collectedPickups: string[];
  clearedEnemies: Record<string, number>;
  claimedQuests: string[];
  activeBuffs: ActiveBuff[];
  timedChallenge: TimedChallengeState | null;
  lastSignalLogAt: number;
  lastBonusSupplyAt: number;
  lastHazardHitAt: number;
  lastActiveAt: number;
  createdAt: number;
  relocateOnNextLogin?: boolean;
  homeAnchor?: HomeAnchor;
  journal: JournalEntry[];
}

export interface SignalObservation {
  id: string;
  timestamp: number;
  source: SignalSource;
  bluetoothCount: number;
  wifiCount: number;
  rawIntensity: number;
  cellKey: string;
}

export interface DensitySnapshot {
  cellKey: string;
  activityIndex: number;
  band: ActivityBand;
  dayWindow: DayWindow;
  diurnalBase: number;
  ewmaSignal: number;
  sampleCount: number;
  yieldMultiplier: number;
  rareChanceBonus: number;
  windowMultiplier: number;
  hourlyCurve: Array<{ hour: number; value: number }>;
  recentObservations: SignalObservation[];
}

export interface OfflineCatchUp {
  elapsedSec: number;
  distanceMeters: number;
  xpGained: number;
  goldGained: number;
  resources: Record<ResourceId, number>;
  levelsGained: number;
}

export interface WorldResponse {
  serverTime: number;
  player: PlayerState;
  density: DensitySnapshot;
  scene: SceneDef;
  peers?: PeerMarker[];
  chat?: ChatMessage[];
  catchUp?: OfflineCatchUp | null;
  reward?: {
    xpGained: number;
    goldGained: number;
    skillXpGained: Partial<Record<SkillId, number>>;
    resources: Partial<Record<ResourceId, number>>;
    items?: Partial<Record<ToolItemId, number>>;
    critical: boolean;
    leveledUp: boolean;
    skillsLeveled: SkillId[];
    headline: string;
    detail: string;
  };
  conflict?: boolean;
  message?: string;
}
