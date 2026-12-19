import {
  BIOME_PALETTES,
  CLASS_META,
  findPath,
  getEnemyPosition,
  getGatherRadius,
  getHazardPhase,
  getWalkSpeed,
  hasBuff,
  tileKey,
} from '../shared/gameMath';
import type {
  EnemyPatrolDef,
  LeverDef,
  NpcDef,
  PeerMarker,
  PlayerState,
  SceneDef,
  SignalNodeDef,
  SurfaceType,
  TileDef,
} from '../shared/types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Ripple {
  active: boolean;
  tx: number;
  ty: number;
  age: number;
  maxAge: number;
  color: string;
}

interface Butterfly {
  gx: number;
  gy: number;
  phase: number;
  speed: number;
  color: string;
}

interface SunMote {
  rx: number;
  ry: number;
  r: number;
  speed: number;
  phase: number;
}

export interface EngineCallbacks {
  onMoveCommit: (x: number, y: number, isBlink?: boolean) => void;
  onNodeClick: (node: SignalNodeDef) => void;
  onLeverClick: (lever: LeverDef) => void;
  onNpcClick: (npc: NpcDef) => void;
  onEnemyClick: (enemy: EnemyPatrolDef) => void;
  onHazardTrigger: (sourceName: string, damage: number) => void;
  onLocalPositionChange: (x: number, y: number) => void;
  onStepSound: () => void;
}

/**
 * Summer Isometric Game Engine — vibrant daylight medieval town renderer
 * featuring drifting cloud shadows, swaying trees, animated water ripples,
 * half-timbered cottages with pitched roofs, waving heraldic banners,
 * rising chimney smoke, flickering iron braziers, summer butterflies,
 * and rideable Harbor Steed animations.
 */
export class IsoWorldEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scene: SceneDef;
  private player: PlayerState | null = null;
  private peers: PeerMarker[] = [];
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTs = 0;
  private simTime = 0;
  private isTitlePan = true;
  private isBlinkMode = false;

  // Player smooth visual coords
  private px = 7;
  private py = 7;
  private facingX = 1;
  private path: Array<{ x: number; y: number }> = [];
  private stepAccum = 0;
  private hitFlash = 0;
  private shakeTime = 0;
  private shakeMag = 0;

  // Camera
  private camX = 7;
  private camY = 7;
  private tileW = 64;
  private tileH = 32;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  // Hover & input state
  private hoverTile: { x: number; y: number } | null = null;
  private heldKeys = new Set<string>();
  private keyMoveCooldown = 0;

  // Ambient summer wildlife & pollen motes
  private butterflies: Butterfly[] = [
    { gx: 2.5, gy: 2.8, phase: 0.4, speed: 0.55, color: '#FDE047' },
    { gx: 3.4, gy: 3.9, phase: 1.9, speed: 0.48, color: '#FFFFFF' },
    { gx: 6.2, gy: 7.4, phase: 3.1, speed: 0.52, color: '#FDBA74' },
    { gx: 8.6, gy: 5.5, phase: 4.5, speed: 0.45, color: '#FEF08A' },
    { gx: 2.8, gy: 10.6, phase: 5.2, speed: 0.5, color: '#BAE6FD' },
  ];
  private sunMotes: SunMote[] = Array.from({ length: 24 }, (_, i) => ({
    rx: ((i * 37) % 100) / 100,
    ry: ((i * 53) % 100) / 100,
    r: 1.1 + (i % 3) * 0.7,
    speed: 0.012 + (i % 4) * 0.004,
    phase: i * 1.1,
  }));

  // Pooled FX
  private particles: Particle[] = Array.from({ length: 90 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 3,
    color: '#0F766E',
  }));
  private popups: FloatingPopup[] = Array.from({ length: 24 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: -28,
    text: '',
    color: '#2B241C',
    life: 0,
    maxLife: 1,
  }));
  private ripples: Ripple[] = Array.from({ length: 12 }, () => ({
    active: false,
    tx: 0,
    ty: 0,
    age: 0,
    maxAge: 0.7,
    color: '#0F766E',
  }));

  private lastHazardNotify = 0;
  private serverOffsetMs = 0;

  constructor(canvas: HTMLCanvasElement, scene: SceneDef, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas unavailable');
    this.ctx = context;
    this.scene = scene;
    this.callbacks = callbacks;

    this.handleResize = this.handleResize.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.loop = this.loop.bind(this);

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  public setTitleMode(active: boolean): void {
    this.isTitlePan = active;
  }

  public setBlinkMode(active: boolean): void {
    this.isBlinkMode = active;
  }

  public syncState(scene: SceneDef, player: PlayerState, serverTime: number, peers?: PeerMarker[]): void {
    this.scene = scene;
    this.serverOffsetMs = serverTime - Date.now();
    if (peers) this.peers = peers;
    const prev = this.player;
    this.player = player;
    if (!prev || Math.hypot(player.x - this.px, player.y - this.py) > 2.4) {
      this.px = player.x;
      this.py = player.y;
      this.path = [];
      this.camX = player.x;
      this.camY = player.y;
    }
  }

  public walkToTile(gx: number, gy: number): void {
    if (!this.player) return;
    const unlocked = this.getUnlockedSet();
    const path = findPath(this.scene, this.px, this.py, gx, gy, unlocked);
    if (path.length > 0) {
      this.path = path;
      this.spawnRipple(gx, gy, '#0F766E');
    }
  }

  public spawnBurst(tx: number, ty: number, color: string, count = 14): void {
    const pos = this.gridToScreen(tx, ty);
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 35 + Math.random() * 95;
      p.active = true;
      p.x = pos.x;
      p.y = pos.y - 14;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 45;
      p.life = 0;
      p.maxLife = 0.45 + Math.random() * 0.35;
      p.size = 2.6 + Math.random() * 2.8;
      p.color = color;
      spawned++;
      if (spawned >= count) break;
    }
  }

  public spawnPopup(tx: number, ty: number, text: string, color = '#0F766E'): void {
    const pos = this.gridToScreen(tx, ty);
    for (const pop of this.popups) {
      if (pop.active) continue;
      pop.active = true;
      pop.x = pos.x + (Math.random() - 0.5) * 18;
      pop.y = pos.y - 38;
      pop.vy = -34;
      pop.text = text;
      pop.color = color;
      pop.life = 0;
      pop.maxLife = 1.25;
      return;
    }
  }

  public triggerHitFeedback(): void {
    this.hitFlash = 0.28;
    this.shakeTime = 0.22;
    this.shakeMag = 6;
  }

  public spawnRipple(tx: number, ty: number, color = '#0F766E'): void {
    for (const r of this.ripples) {
      if (r.active) continue;
      r.active = true;
      r.tx = tx;
      r.ty = ty;
      r.age = 0;
      r.maxAge = 0.65;
      r.color = color;
      return;
    }
  }

  public handleResize(): void {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    this.viewW = Math.max(300, width);
    this.viewH = Math.max(320, height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);

    const isPortrait = this.viewH >= this.viewW;
    const baseScale = isPortrait
      ? Math.max(46, Math.min(62, this.viewW / 7.6))
      : Math.max(60, Math.min(82, this.viewW / 18));
    this.tileW = Math.round(baseScale);
    this.tileH = Math.round(baseScale * 0.5);
  }

  private getUnlockedSet(): Set<string> {
    const set = new Set<string>();
    if (!this.player) return set;
    for (const leverId of this.player.activatedLevers) {
      const lever = this.scene.levers.find((l) => l.id === leverId);
      if (lever?.unlocksSecretTiles) {
        for (const t of lever.unlocksSecretTiles) set.add(tileKey(t.x, t.y));
      }
    }
    return set;
  }

  private gridToScreen(gx: number, gy: number): { x: number; y: number } {
    const dx = gx - this.camX;
    const dy = gy - this.camY;
    const isPortrait = this.viewH >= this.viewW;
    const centerY = isPortrait ? this.viewH * 0.48 : this.viewH * 0.52;
    return {
      x: this.viewW * 0.5 + (dx - dy) * (this.tileW * 0.5),
      y: centerY + (dx + dy) * (this.tileH * 0.5),
    };
  }

  private screenToGrid(sx: number, sy: number): { x: number; y: number } {
    const isPortrait = this.viewH >= this.viewW;
    const centerY = isPortrait ? this.viewH * 0.48 : this.viewH * 0.52;
    const rx = sx - this.viewW * 0.5;
    const ry = sy - centerY;
    const dx = (rx / (this.tileW * 0.5) + ry / (this.tileH * 0.5)) * 0.5;
    const dy = (ry / (this.tileH * 0.5) - rx / (this.tileW * 0.5)) * 0.5;
    return {
      x: this.camX + dx,
      y: this.camY + dy,
    };
  }

  private getLocalCoords(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.isTitlePan) return;
    const pt = this.getLocalCoords(e);
    const g = this.screenToGrid(pt.x, pt.y);
    const tx = Math.round(g.x);
    const ty = Math.round(g.y);
    if (tx >= 0 && ty >= 0 && tx < this.scene.gridSize && ty < this.scene.gridSize) {
      this.hoverTile = { x: tx, y: ty };
    } else {
      this.hoverTile = null;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.isTitlePan || !this.player) return;
    const pt = this.getLocalCoords(e);
    const g = this.screenToGrid(pt.x, pt.y);
    const tx = Math.round(g.x);
    const ty = Math.round(g.y);
    if (tx < 0 || ty < 0 || tx >= this.scene.gridSize || ty >= this.scene.gridSize) return;

    const nowMs = Date.now() + this.serverOffsetMs;
    const nowSec = nowMs / 1000;

    if (this.isBlinkMode && this.player.items.blinkTether > 0) {
      const unlocked = this.getUnlockedSet();
      const tile = this.scene.tiles[ty * this.scene.gridSize + tx];
      const dist = Math.hypot(tx - this.px, ty - this.py);
      if (tile && (tile.walkable || unlocked.has(tileKey(tx, ty))) && dist <= 5.5) {
        this.spawnBurst(this.px, this.py, '#7C3AED', 12);
        this.px = tx;
        this.py = ty;
        this.path = [];
        this.spawnBurst(tx, ty, '#7C3AED', 16);
        this.spawnRipple(tx, ty, '#7C3AED');
        this.callbacks.onMoveCommit(tx, ty, true);
        this.isBlinkMode = false;
      }
      return;
    }

    for (const enemy of this.scene.enemies) {
      const respawnAt = this.player.clearedEnemies[enemy.id] ?? 0;
      if (respawnAt > nowMs) continue;
      const ePos = getEnemyPosition(enemy.waypoints, enemy.speed, nowSec);
      if (Math.hypot(ePos.x - g.x, ePos.y - g.y) < 0.72) {
        this.spawnBurst(ePos.x, ePos.y, '#1D4ED8', 16);
        this.callbacks.onEnemyClick(enemy);
        return;
      }
    }

    for (const npc of this.scene.npcs) {
      if (Math.hypot(npc.x - g.x, npc.y - g.y) < 0.72) {
        this.callbacks.onNpcClick(npc);
        return;
      }
    }

    for (const lever of this.scene.levers) {
      if (Math.hypot(lever.x - g.x, lever.y - g.y) < 0.78) {
        if (Math.hypot(lever.x - this.px, lever.y - this.py) <= 2.3) {
          this.callbacks.onLeverClick(lever);
        } else {
          this.walkToTile(lever.x, lever.y);
        }
        return;
      }
    }

    for (const node of this.scene.nodes) {
      if (Math.hypot(node.x - g.x, node.y - g.y) < 0.78) {
        const reach = getGatherRadius(this.player, nowMs);
        if (Math.hypot(node.x - this.px, node.y - this.py) <= reach + 0.15) {
          this.callbacks.onNodeClick(node);
        } else {
          this.walkToTile(node.x, node.y);
        }
        return;
      }
    }

    this.walkToTile(tx, ty);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
      this.heldKeys.add(key);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.key.toLowerCase());
  }

  private handleBlur(): void {
    this.heldKeys.clear();
  }

  private loop(ts: number): void {
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  }

  private update(dt: number): void {
    this.simTime += dt;
    const nowMs = Date.now() + this.serverOffsetMs;
    const nowSec = nowMs / 1000;

    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    if (this.isTitlePan) {
      this.camX = 6.7 + Math.sin(this.simTime * 0.2) * 1.4;
      this.camY = 6.7 + Math.cos(this.simTime * 0.16) * 1.15;
      this.updateFx(dt);
      return;
    }

    if (!this.player) {
      this.updateFx(dt);
      return;
    }

    this.keyMoveCooldown = Math.max(0, this.keyMoveCooldown - dt);
    if (this.heldKeys.size > 0 && this.path.length === 0 && this.keyMoveCooldown <= 0) {
      let sx = 0;
      let sy = 0;
      if (this.heldKeys.has('w') || this.heldKeys.has('arrowup')) { sx -= 1; sy -= 1; }
      if (this.heldKeys.has('s') || this.heldKeys.has('arrowdown')) { sx += 1; sy += 1; }
      if (this.heldKeys.has('a') || this.heldKeys.has('arrowleft')) { sx -= 1; sy += 1; }
      if (this.heldKeys.has('d') || this.heldKeys.has('arrowright')) { sx += 1; sy -= 1; }
      if (sx !== 0 || sy !== 0) {
        const nx = Math.max(0, Math.min(this.scene.gridSize - 1, Math.round(this.px + Math.sign(sx))));
        const ny = Math.max(0, Math.min(this.scene.gridSize - 1, Math.round(this.py + Math.sign(sy))));
        const unlocked = this.getUnlockedSet();
        const tile = this.scene.tiles[ny * this.scene.gridSize + nx];
        if (tile && (tile.walkable || unlocked.has(tileKey(nx, ny)))) {
          this.path = [{ x: nx, y: ny }];
          this.keyMoveCooldown = 0.18;
        }
      }
    }

    if (this.path.length > 0) {
      const target = this.path[0];
      const dx = target.x - this.px;
      const dy = target.y - this.py;
      const dist = Math.hypot(dx, dy);
      const speed = getWalkSpeed(this.player, nowMs);
      const step = speed * dt;

      if (Math.abs(dx - dy) > 0.01) this.facingX = dx - dy >= 0 ? 1 : -1;

      if (dist <= step) {
        this.px = target.x;
        this.py = target.y;
        this.path.shift();
        this.callbacks.onLocalPositionChange(this.px, this.py);
        if (this.path.length === 0) {
          this.callbacks.onMoveCommit(this.px, this.py, false);
        }
      } else {
        this.px += (dx / dist) * step;
        this.py += (dy / dist) * step;
        this.callbacks.onLocalPositionChange(this.px, this.py);
      }

      this.stepAccum += step;
      if (this.stepAccum >= 0.72) {
        this.stepAccum = 0;
        this.callbacks.onStepSound();
        this.spawnBurst(this.px, this.py, this.player.mountEquipped ? '#D6C4A1' : '#B8A88A', 2);
      }
    }

    if (nowMs - this.lastHazardNotify > 1650) {
      for (const haz of this.scene.hazards) {
        const disabled = Boolean(haz.disabledByLeverId && this.player.activatedLevers.includes(haz.disabledByLeverId));
        const phase = getHazardPhase(haz, nowSec, disabled);
        if (phase === 'active' && Math.hypot(haz.x - this.px, haz.y - this.py) < 0.72) {
          this.lastHazardNotify = nowMs;
          this.callbacks.onHazardTrigger(haz.name, haz.damage);
          break;
        }
      }

      if (nowMs - this.lastHazardNotify > 1650) {
        for (const enemy of this.scene.enemies) {
          if ((this.player.clearedEnemies[enemy.id] ?? 0) > nowMs) continue;
          const ePos = getEnemyPosition(enemy.waypoints, enemy.speed, nowSec);
          if (Math.hypot(ePos.x - this.px, ePos.y - this.py) < 0.62) {
            this.lastHazardNotify = nowMs;
            this.callbacks.onHazardTrigger(enemy.name, enemy.damage);
            break;
          }
        }
      }
    }

    const lerp = Math.min(1, dt * 6.5);
    this.camX += (this.px - this.camX) * lerp;
    this.camY += (this.py - this.camY) * lerp;

    this.updateFx(dt);
  }

  private updateFx(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 170 * dt;
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }

    for (const r of this.ripples) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) r.active = false;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (this.shakeTime > 0) {
      const mag = this.shakeMag * (this.shakeTime / 0.22);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Warm sunlit summer sky gradient
    const palette = BIOME_PALETTES[this.scene.biome];
    const grad = ctx.createLinearGradient(0, 0, 0, this.viewH);
    grad.addColorStop(0, palette.skyTop);
    grad.addColorStop(0.55, '#E4EFE8');
    grad.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Golden summer sun halo from top-left
    const sunGrad = ctx.createRadialGradient(
      this.viewW * 0.14,
      this.viewH * 0.12,
      10,
      this.viewW * 0.14,
      this.viewH * 0.12,
      Math.max(this.viewW, this.viewH) * 0.52
    );
    sunGrad.addColorStop(0, 'rgba(255, 247, 205, 0.58)');
    sunGrad.addColorStop(0.35, 'rgba(255, 241, 185, 0.16)');
    sunGrad.addColorStop(1, 'rgba(255, 241, 185, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const nowMs = Date.now() + this.serverOffsetMs;
    const nowSec = nowMs / 1000;
    const revealed = new Set(this.player?.revealedTiles ?? []);
    const unlocked = this.getUnlockedSet();

    // Pass 1: Textured isometric summer medieval terrain tiles
    for (let sum = 0; sum <= (this.scene.gridSize - 1) * 2; sum++) {
      for (let x = 0; x < this.scene.gridSize; x++) {
        const y = sum - x;
        if (y < 0 || y >= this.scene.gridSize) continue;
        const tile = this.scene.tiles[y * this.scene.gridSize + x];
        if (!tile) continue;
        const isVisible = this.isTitlePan || revealed.has(tileKey(x, y));
        this.drawTileBase(ctx, tile, isVisible, unlocked.has(tileKey(x, y)), nowSec);
      }
    }

    // Destination ripples & hover highlight
    this.drawRipples(ctx);
    if (!this.isTitlePan && this.hoverTile) {
      const tile = this.scene.tiles[this.hoverTile.y * this.scene.gridSize + this.hoverTile.x];
      if (tile && (tile.walkable || unlocked.has(tileKey(tile.x, tile.y)))) {
        const color = this.isBlinkMode ? 'rgba(124, 58, 237, 0.6)' : 'rgba(15, 118, 110, 0.45)';
        this.drawTileOutline(ctx, tile.x, tile.y, color, this.isBlinkMode ? 2.2 : 1.6);
      }
    }

    // Player gather reach ring
    if (!this.isTitlePan && this.player) {
      const pos = this.gridToScreen(this.px, this.py);
      const radiusTiles = getGatherRadius(this.player, nowMs);
      const rx = radiusTiles * this.tileW * 0.52;
      const ry = radiusTiles * this.tileH * 0.52;
      ctx.save();
      ctx.strokeStyle = hasBuff(this.player, 'magnet', nowMs)
        ? 'rgba(29, 78, 216, 0.5)'
        : 'rgba(15, 118, 110, 0.32)';
      ctx.lineWidth = hasBuff(this.player, 'magnet', nowMs) ? 2.1 : 1.3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Active path breadcrumbs
    if (!this.isTitlePan && this.path.length > 0) {
      ctx.fillStyle = 'rgba(180, 83, 9, 0.6)';
      for (const node of this.path) {
        const p = this.gridToScreen(node.x, node.y);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hazards painted on ground
    for (const haz of this.scene.hazards) {
      const isVisible = this.isTitlePan || revealed.has(tileKey(haz.x, haz.y));
      if (!isVisible) continue;
      const disabled = Boolean(haz.disabledByLeverId && this.player?.activatedLevers.includes(haz.disabledByLeverId));
      this.drawHazard(ctx, haz, nowSec, disabled);
    }

    // Pass 2: Depth-sorted medieval buildings, swaying trees, braziers, market stalls, beacons, NPCs, enemies, player
    type DrawItem = { depth: number; draw: () => void };
    const drawList: DrawItem[] = [];

    for (const tile of this.scene.tiles) {
      const isVisible = this.isTitlePan || revealed.has(tileKey(tile.x, tile.y));
      if (!isVisible) continue;
      const isUnlocked = unlocked.has(tileKey(tile.x, tile.y));
      if (tile.building && !(tile.building.isSecretDoor && isUnlocked)) {
        drawList.push({
          depth: tile.x + tile.y + 0.1,
          draw: () => this.drawMedievalBuilding(ctx, tile, nowSec),
        });
      }
      if (tile.tree) {
        drawList.push({
          depth: tile.x + tile.y + 0.12,
          draw: () => this.drawSummerTree(ctx, tile.x, tile.y, nowSec),
        });
      }
      if (tile.lamp) {
        drawList.push({
          depth: tile.x + tile.y + 0.14,
          draw: () => this.drawBrazierLamp(ctx, tile.x, tile.y, nowSec),
        });
      }
      if (tile.fountain) {
        drawList.push({
          depth: tile.x + tile.y + 0.15,
          draw: () => this.drawTownWellFountain(ctx, tile.x, tile.y, nowSec),
        });
      }
      // Cozy market crates & flowerbeds on decorative edges
      if (tile.surface === 'plaza' && tile.x === 5 && tile.y === 7 && tile.walkable) {
        drawList.push({
          depth: tile.x + tile.y + 0.08,
          draw: () => this.drawFlowerPlanter(ctx, tile.x - 0.3, tile.y + 0.25),
        });
      }
      if (tile.surface === 'dock' && tile.x === 8 && tile.y === 11) {
        drawList.push({
          depth: tile.x + tile.y + 0.09,
          draw: () => this.drawBarrels(ctx, tile.x + 0.22, tile.y + 0.18),
        });
      }
    }

    for (const lever of this.scene.levers) {
      if (!this.isTitlePan && !revealed.has(tileKey(lever.x, lever.y))) continue;
      const active = Boolean(this.player?.activatedLevers.includes(lever.id));
      drawList.push({
        depth: lever.x + lever.y + 0.25,
        draw: () => this.drawLever(ctx, lever, active),
      });
    }

    for (const pk of this.scene.pickups) {
      if (this.player?.collectedPickups.includes(pk.id)) continue;
      if (pk.secretOnly && !unlocked.has(tileKey(2, 9))) continue;
      if (!this.isTitlePan && !revealed.has(tileKey(pk.x, pk.y))) continue;
      drawList.push({
        depth: pk.x + pk.y + 0.2,
        draw: () => this.drawPickup(ctx, pk.x, pk.y, pk.kind, nowSec),
      });
    }

    for (const node of this.scene.nodes) {
      if (!this.isTitlePan && !revealed.has(tileKey(node.x, node.y))) continue;
      if (node.secretOnly && !unlocked.has(tileKey(2, 9))) continue;
      const readyAt = this.player?.nodeCooldowns[node.id] ?? 0;
      const isReady = readyAt <= nowMs;
      const waitSec = isReady ? 0 : Math.ceil((readyAt - nowMs) / 1000);
      drawList.push({
        depth: node.x + node.y + 0.3,
        draw: () => this.drawSignalNode(ctx, node, isReady, waitSec, nowSec),
      });
    }

    for (const npc of this.scene.npcs) {
      if (!this.isTitlePan && !revealed.has(tileKey(npc.x, npc.y))) continue;
      drawList.push({
        depth: npc.x + npc.y + 0.32,
        draw: () => this.drawNpc(ctx, npc, nowSec),
      });
    }

    for (const enemy of this.scene.enemies) {
      if (!this.isTitlePan && this.player && (this.player.clearedEnemies[enemy.id] ?? 0) > nowMs) continue;
      const ePos = getEnemyPosition(enemy.waypoints, enemy.speed, nowSec);
      if (!this.isTitlePan && !revealed.has(tileKey(Math.round(ePos.x), Math.round(ePos.y)))) continue;
      drawList.push({
        depth: ePos.x + ePos.y + 0.35,
        draw: () => this.drawEnemy(ctx, enemy, ePos.x, ePos.y, nowSec),
      });
    }

    for (const peer of this.peers) {
      if (!this.isTitlePan && !revealed.has(tileKey(Math.round(peer.x), Math.round(peer.y)))) continue;
      drawList.push({
        depth: peer.x + peer.y + 0.34,
        draw: () => this.drawPeer(ctx, peer, nowSec),
      });
    }

    if (!this.isTitlePan && this.player) {
      drawList.push({
        depth: this.px + this.py + 0.36,
        draw: () => this.drawPlayer(ctx, nowMs),
      });
    }

    drawList.sort((a, b) => a.depth - b.depth);
    for (const item of drawList) item.draw();

    // Pass 3: Drifting summer butterflies, cloud shadows & golden sun-motes
    this.drawButterflies(ctx, nowSec, revealed);
    this.drawCloudShadows(ctx, nowSec);
    this.drawSunMotes(ctx, nowSec);
    this.drawParticlesAndPopups(ctx);

    if (this.hitFlash > 0) {
      ctx.fillStyle = `rgba(220, 38, 38, ${this.hitFlash * 0.38})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    ctx.restore();
  }

  private drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number): void {
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.5);
    ctx.lineTo(cx + w * 0.5, cy);
    ctx.lineTo(cx, cy + h * 0.5);
    ctx.lineTo(cx - w * 0.5, cy);
    ctx.closePath();
  }

  private getSurfaceColors(surface: SurfaceType, isSecretOpen: boolean): { top: string; left: string; right: string } {
    if (surface === 'secret') {
      return isSecretOpen
        ? { top: '#FBE5A2', left: '#C49A48', right: '#DEC074' }
        : { top: '#DDD5C2', left: '#B9AE96', right: '#CEC3AA' };
    }
    switch (surface) {
      case 'road':
        return { top: '#D8C9A6', left: '#A99773', right: '#BFA983' };
      case 'sidewalk':
        return { top: '#E8DEC7', left: '#BAA98B', right: '#CEC0A4' };
      case 'plaza':
        return { top: '#E2D8C3', left: '#B3A68D', right: '#C9BCA3' };
      case 'park':
        return { top: '#8CBE6D', left: '#628F4A', right: '#74A45B' };
      case 'water':
        return { top: '#5FA6C7', left: '#3D7E9E', right: '#4D92B3' };
      case 'dock':
        return { top: '#C49E72', left: '#8E6B47', right: '#A8835B' };
      case 'sand':
        return { top: '#E8D5A8', left: '#BEA87B', right: '#D4BE91' };
      case 'deck':
        return { top: '#C9C4B8', left: '#989184', right: '#AFA99C' };
      case 'building':
      default:
        return { top: '#D7CEBA', left: '#ABA08A', right: '#C1B59E' };
    }
  }

  private drawTileBase(
    ctx: CanvasRenderingContext2D,
    tile: TileDef,
    isVisible: boolean,
    isUnlocked: boolean,
    nowSec: number
  ): void {
    const pos = this.gridToScreen(tile.x, tile.y);
    const waterBob = tile.surface === 'water' ? Math.sin(nowSec * 2.1 + tile.x * 0.9 + tile.y * 0.6) * 1.8 : 0;
    const elevOffset = tile.elevation * 14 + waterBob;
    const cx = pos.x;
    const cy = pos.y - elevOffset;

    if (!isVisible) {
      // Warm antique parchment fog-of-war tile
      this.drawDiamond(ctx, cx, cy, this.tileW + 0.6, this.tileH + 0.6);
      ctx.fillStyle = '#E5DCC6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(155, 138, 108, 0.25)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      return;
    }

    const { top, left, right } = this.getSurfaceColors(tile.surface, isUnlocked);
    const slabH = tile.surface === 'water' ? 7 : 12;

    // Slab sides
    ctx.beginPath();
    ctx.moveTo(cx - this.tileW * 0.5, cy);
    ctx.lineTo(cx, cy + this.tileH * 0.5);
    ctx.lineTo(cx, cy + this.tileH * 0.5 + slabH);
    ctx.lineTo(cx - this.tileW * 0.5, cy + slabH);
    ctx.closePath();
    ctx.fillStyle = left;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + this.tileW * 0.5, cy);
    ctx.lineTo(cx, cy + this.tileH * 0.5);
    ctx.lineTo(cx, cy + this.tileH * 0.5 + slabH);
    ctx.lineTo(cx + this.tileW * 0.5, cy + slabH);
    ctx.closePath();
    ctx.fillStyle = right;
    ctx.fill();

    // Top diamond
    this.drawDiamond(ctx, cx, cy, this.tileW + 0.5, this.tileH + 0.5);
    ctx.fillStyle = top;
    ctx.fill();
    ctx.strokeStyle =
      tile.surface === 'water' ? 'rgba(255,255,255,0.18)' : 'rgba(92, 74, 48, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Grass tufts & wildflowers in the meadow
    if (tile.surface === 'park' && (tile.x + tile.y * 3) % 2 === 0) {
      ctx.fillStyle = '#6FA252';
      ctx.fillRect(cx - 8, cy - 2, 2, 5);
      ctx.fillRect(cx - 5, cy - 1, 2, 4);
      ctx.fillStyle = (tile.x * 5 + tile.y) % 3 === 0 ? '#FEF08A' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx + 8, cy + 2, 1.8, 0, Math.PI * 2);
      ctx.arc(cx + 12, cy - 1, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cobblestone road accents
    if (tile.surface === 'road') {
      ctx.fillStyle = 'rgba(255, 248, 232, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cx - 7, cy - 1, 5, 2.3, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 6, cy + 3, 4.5, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Timber pier planks
    if (tile.surface === 'dock') {
      ctx.strokeStyle = 'rgba(92, 64, 34, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 5);
      ctx.lineTo(cx + 10, cy + 5);
      ctx.moveTo(cx - 16, cy - 2);
      ctx.lineTo(cx + 4, cy + 8);
      ctx.stroke();
    }

    // Citadel terrace carved stone inlay
    if (tile.surface === 'deck') {
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
      ctx.lineWidth = 1;
      this.drawDiamond(ctx, cx, cy, this.tileW * 0.65, this.tileH * 0.65);
      ctx.stroke();
    }

    // Sparkling summer water waves
    if (tile.surface === 'water') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1.2;
      const sx = cx + Math.sin(nowSec * 1.7 + tile.x * 1.2) * 8;
      ctx.beginPath();
      ctx.moveTo(sx - 8, cy);
      ctx.lineTo(sx + 8, cy);
      ctx.stroke();
      if (tile.y === 12) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.beginPath();
        ctx.moveTo(cx - this.tileW * 0.3, cy - this.tileH * 0.2);
        ctx.lineTo(cx + this.tileW * 0.3, cy - this.tileH * 0.2);
        ctx.stroke();
      }
    }
  }

  private drawTileOutline(ctx: CanvasRenderingContext2D, tx: number, ty: number, color: string, lw: number): void {
    const pos = this.gridToScreen(tx, ty);
    this.drawDiamond(ctx, pos.x, pos.y, this.tileW - 4, this.tileH - 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  private drawRipples(ctx: CanvasRenderingContext2D): void {
    for (const r of this.ripples) {
      if (!r.active) continue;
      const t = r.age / r.maxAge;
      const pos = this.gridToScreen(r.tx, r.ty);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, this.tileW * (0.2 + t * 0.42), this.tileH * (0.2 + t * 0.42), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawMedievalBuilding(ctx: CanvasRenderingContext2D, tile: TileDef, nowSec: number): void {
    const b = tile.building;
    if (!b) return;
    const pos = this.gridToScreen(tile.x, tile.y);
    const w = this.tileW * 0.88;
    const h = this.tileH * 0.88;
    const bh = b.height * (this.tileW / 64);
    const isTower = Boolean(b.hasAntenna);

    // Warm angled summer drop shadow
    ctx.fillStyle = 'rgba(46, 54, 34, 0.16)';
    this.drawDiamond(ctx, pos.x + 12, pos.y + 6, w * 1.08, h * 1.08);
    ctx.fill();

    // Left wall (shaded warm limestone/plaster)
    ctx.beginPath();
    ctx.moveTo(pos.x - w * 0.5, pos.y);
    ctx.lineTo(pos.x, pos.y + h * 0.5);
    ctx.lineTo(pos.x, pos.y + h * 0.5 - bh);
    ctx.lineTo(pos.x - w * 0.5, pos.y - bh);
    ctx.closePath();
    ctx.fillStyle = b.leftColor;
    ctx.fill();

    // Right wall (sunlit warm plaster)
    ctx.beginPath();
    ctx.moveTo(pos.x + w * 0.5, pos.y);
    ctx.lineTo(pos.x, pos.y + h * 0.5);
    ctx.lineTo(pos.x, pos.y + h * 0.5 - bh);
    ctx.lineTo(pos.x + w * 0.5, pos.y - bh);
    ctx.closePath();
    ctx.fillStyle = b.rightColor;
    ctx.fill();

    // Half-timbered oak beams on cottages
    if (!isTower) {
      ctx.strokeStyle = 'rgba(84, 57, 36, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x - w * 0.5, pos.y - bh * 0.5);
      ctx.lineTo(pos.x, pos.y + h * 0.5 - bh * 0.5);
      ctx.lineTo(pos.x + w * 0.5, pos.y - bh * 0.5);
      ctx.moveTo(pos.x, pos.y + h * 0.5);
      ctx.lineTo(pos.x, pos.y + h * 0.5 - bh);
      ctx.stroke();
    }

    // Glowing leaded medieval windows
    const rows = Math.max(1, Math.floor(bh / 16));
    for (let r = 0; r < rows; r++) {
      const wy = pos.y - bh + 10 + r * 14;
      ctx.fillStyle = '#524034';
      ctx.fillRect(pos.x - w * 0.33, wy + 2, 5, 7);
      ctx.fillRect(pos.x + w * 0.21, wy + 4, 5, 7);
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(pos.x - w * 0.33 + 1, wy + 3, 3, 5);
      ctx.fillRect(pos.x + w * 0.21 + 1, wy + 5, 3, 5);
    }

    // Arched wooden doorway on right wall
    if (!b.isSecretDoor) {
      ctx.fillStyle = '#5C3D26';
      ctx.beginPath();
      ctx.roundRect(pos.x + w * 0.08, pos.y + h * 0.14 - 8, 7, 11, [4, 4, 0, 0]);
      ctx.fill();
    } else {
      // Vault Gate iron portcullis
      ctx.fillStyle = '#3F362E';
      ctx.fillRect(pos.x + 2, pos.y - 6, 12, 13);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(pos.x + 2, pos.y - 6, 12, 13);
    }

    // Pitched shingle roof OR castle turret crown
    if (isTower) {
      // Stone battlement rim + peaked spire
      this.drawDiamond(ctx, pos.x, pos.y - bh, w * 1.04, h * 1.04);
      ctx.fillStyle = '#A89E8E';
      ctx.fill();
      ctx.strokeStyle = '#6E6355';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Conical slate spire
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - bh - 26);
      ctx.lineTo(pos.x + w * 0.44, pos.y - bh);
      ctx.lineTo(pos.x, pos.y - bh + h * 0.44);
      ctx.closePath();
      ctx.fillStyle = b.roofColor;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - bh - 26);
      ctx.lineTo(pos.x - w * 0.44, pos.y - bh);
      ctx.lineTo(pos.x, pos.y - bh + h * 0.44);
      ctx.closePath();
      ctx.fillStyle = '#395060';
      ctx.fill();

      // Animated waving heraldic pennant banner!
      const px = pos.x;
      const py = pos.y - bh - 26;
      ctx.strokeStyle = '#4A3A28';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - 15);
      ctx.stroke();

      const wave = Math.sin(nowSec * 4.5 + tile.x) * 3;
      ctx.fillStyle = tile.x === 5 ? '#0F766E' : tile.x === 10 ? '#B45309' : '#1D4ED8';
      ctx.beginPath();
      ctx.moveTo(px, py - 15);
      ctx.quadraticCurveTo(px + 8, py - 14 + wave, px + 16, py - 11 + wave * 0.6);
      ctx.lineTo(px, py - 7);
      ctx.closePath();
      ctx.fill();
    } else {
      // Cozy pitched terracotta shingle roof
      const ridgeH = 16;
      // Left roof slope
      ctx.beginPath();
      ctx.moveTo(pos.x - w * 0.56, pos.y - bh + 2);
      ctx.lineTo(pos.x, pos.y + h * 0.56 - bh + 2);
      ctx.lineTo(pos.x, pos.y - bh - ridgeH);
      ctx.lineTo(pos.x - w * 0.25, pos.y - h * 0.25 - bh - ridgeH + 6);
      ctx.closePath();
      ctx.fillStyle = b.roofColor;
      ctx.fill();

      // Right roof slope (brighter sunlit terracotta)
      ctx.beginPath();
      ctx.moveTo(pos.x + w * 0.56, pos.y - bh + 2);
      ctx.lineTo(pos.x, pos.y + h * 0.56 - bh + 2);
      ctx.lineTo(pos.x, pos.y - bh - ridgeH);
      ctx.lineTo(pos.x + w * 0.25, pos.y - h * 0.25 - bh - ridgeH + 6);
      ctx.closePath();
      ctx.fillStyle = '#CE7954';
      ctx.fill();

      // Chimney with gently rising summer smoke
      if ((tile.x + tile.y) % 2 === 0 && !b.isSecretDoor) {
        const cx = pos.x - w * 0.18;
        const cy = pos.y - bh - 8;
        ctx.fillStyle = '#786D62';
        ctx.fillRect(cx - 3, cy - 10, 6, 12);
        for (let s = 0; s < 3; s++) {
          const st = (nowSec * 0.45 + s * 0.33 + tile.x * 0.2) % 1;
          ctx.save();
          ctx.globalAlpha = (1 - st) * 0.38;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(cx + Math.sin(nowSec + s * 2) * 4 + st * 9, cy - 12 - st * 22, 3 + st * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    if (b.label) {
      ctx.font = '600 9.5px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 253, 248, 0.9)';
      const ly = isTower ? pos.y - bh - 45 : pos.y - bh - 22;
      ctx.strokeText(b.label, pos.x, ly);
      ctx.fillStyle = '#3B2F24';
      ctx.fillText(b.label, pos.x, ly);
    }
  }

  private drawSummerTree(ctx: CanvasRenderingContext2D, tx: number, ty: number, nowSec: number): void {
    const pos = this.gridToScreen(tx, ty);
    const sway = Math.sin(nowSec * 1.8 + tx * 0.9 + ty) * 2.2;

    ctx.fillStyle = 'rgba(46, 62, 34, 0.2)';
    ctx.beginPath();
    ctx.ellipse(pos.x + 6, pos.y + 4, 15, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#6B492C';
    ctx.fillRect(pos.x - 3, pos.y - 18, 6, 19);

    // Rich layered summer oak canopy
    ctx.fillStyle = '#3E7A44';
    ctx.beginPath();
    ctx.arc(pos.x - 8 + sway * 0.6, pos.y - 21, 11, 0, Math.PI * 2);
    ctx.arc(pos.x + 8 + sway * 0.6, pos.y - 19, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5CA050';
    ctx.beginPath();
    ctx.arc(pos.x + sway * 0.85, pos.y - 28, 12.5, 0, Math.PI * 2);
    ctx.fill();

    // Sunlit crown highlight
    ctx.fillStyle = '#89C965';
    ctx.beginPath();
    ctx.arc(pos.x - 3 + sway, pos.y - 31, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBrazierLamp(ctx: CanvasRenderingContext2D, tx: number, ty: number, nowSec: number): void {
    const pos = this.gridToScreen(tx, ty);
    const lx = pos.x + 12;
    const ly = pos.y - 2;
    const flicker = Math.sin(nowSec * 14 + tx * 3) * 0.8;

    // Iron post
    ctx.strokeStyle = '#3D352E';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx, ly - 22);
    ctx.stroke();

    // Warm golden ambient glow
    const glow = ctx.createRadialGradient(lx, ly - 24, 1, lx, ly - 24, 14);
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly - 24, 14, 0, Math.PI * 2);
    ctx.fill();

    // Lantern flame
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(lx, ly - 23 + flicker * 0.3, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(lx, ly - 24, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFlowerPlanter(ctx: CanvasRenderingContext2D, tx: number, ty: number): void {
    const pos = this.gridToScreen(tx, ty);
    ctx.fillStyle = '#8B6240';
    ctx.fillRect(pos.x - 8, pos.y - 5, 16, 7);
    ctx.fillStyle = '#4E8C4A';
    ctx.beginPath();
    ctx.arc(pos.x - 3, pos.y - 6, 4.5, 0, Math.PI * 2);
    ctx.arc(pos.x + 3, pos.y - 6, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(pos.x - 5, pos.y - 8, 2.5, 2.5);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(pos.x + 2, pos.y - 9, 2.5, 2.5);
  }

  private drawBarrels(ctx: CanvasRenderingContext2D, tx: number, ty: number): void {
    const pos = this.gridToScreen(tx, ty);
    ctx.fillStyle = '#855834';
    ctx.beginPath();
    ctx.roundRect(pos.x - 6, pos.y - 10, 9, 11, 2);
    ctx.fill();
    ctx.strokeStyle = '#3F352E';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pos.x - 6, pos.y - 6);
    ctx.lineTo(pos.x + 3, pos.y - 6);
    ctx.stroke();
  }

  private drawTownWellFountain(ctx: CanvasRenderingContext2D, tx: number, ty: number, nowSec: number): void {
    const pos = this.gridToScreen(tx, ty);
    // Warm stone rim
    ctx.fillStyle = '#9C8F7D';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C9BDA9';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 3, 21, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Sparkling summer turquoise pool
    ctx.fillStyle = '#4B9FC2';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 3, 15.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Animated water jet & crown ripple
    const jetH = 13 + Math.sin(nowSec * 6.5) * 2.5;
    const rippleT = (nowSec * 1.1) % 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.globalAlpha = 1 - rippleT;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 3, 3 + rippleT * 11, 1.5 + rippleT * 5.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - 4);
    ctx.lineTo(pos.x, pos.y - 4 - jetH);
    ctx.stroke();
  }

  private drawHazard(
    ctx: CanvasRenderingContext2D,
    haz: { x: number; y: number; kind: string; cycleSec: number; warnSec: number; activeSec: number; phaseOffsetSec: number; name: string },
    nowSec: number,
    disabled: boolean
  ): void {
    const phase = getHazardPhase(
      {
        id: '',
        name: haz.name,
        kind: haz.kind as 'steam_vent',
        x: haz.x,
        y: haz.y,
        cycleSec: haz.cycleSec,
        warnSec: haz.warnSec,
        activeSec: haz.activeSec,
        phaseOffsetSec: haz.phaseOffsetSec,
        damage: 10,
      },
      nowSec,
      disabled
    );
    const pos = this.gridToScreen(haz.x, haz.y);

    ctx.fillStyle = disabled ? '#8C857A' : '#4A4038';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, 13, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (disabled) {
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (phase === 'warning') {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 14);
      ctx.strokeStyle = `rgba(217, 119, 6, ${0.48 + pulse * 0.5})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, 19 + pulse * 3, 10 + pulse * 1.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (phase === 'active') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.36)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, 20, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = haz.kind === 'steam_vent' ? 'rgba(255, 250, 240, 0.88)' : 'rgba(234, 88, 12, 0.82)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - 16 - Math.sin(nowSec * 20) * 3, 9, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawLever(ctx: CanvasRenderingContext2D, lever: LeverDef, active: boolean): void {
    const pos = this.gridToScreen(lever.x, lever.y);
    ctx.fillStyle = '#4A3B2D';
    ctx.fillRect(pos.x - 9, pos.y - 5, 18, 7);
    ctx.strokeStyle = active ? '#15803D' : '#B45309';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - 4);
    ctx.lineTo(pos.x + (active ? 9 : -9), pos.y - 20);
    ctx.stroke();
    ctx.fillStyle = active ? '#15803D' : '#D97706';
    ctx.beginPath();
    ctx.arc(pos.x + (active ? 9 : -9), pos.y - 20, 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '600 10px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFDF8';
    ctx.strokeText(active ? 'Gate Open' : 'Gate Lever', pos.x, pos.y - 30);
    ctx.fillStyle = active ? '#15803D' : '#92400E';
    ctx.fillText(active ? 'Gate Open' : 'Gate Lever', pos.x, pos.y - 30);
  }

  private drawPickup(ctx: CanvasRenderingContext2D, tx: number, ty: number, kind: string, nowSec: number): void {
    const pos = this.gridToScreen(tx, ty);
    const bob = Math.sin(nowSec * 3.8 + tx) * 3.5;
    const color =
      kind === 'gold'
        ? '#D97706'
        : kind === 'potion'
          ? '#DC2626'
          : kind === 'magnet'
            ? '#1D4ED8'
            : kind === 'shield'
              ? '#15803D'
              : '#0F766E';

    ctx.fillStyle = 'rgba(46, 54, 34, 0.2)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 1, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 11 + bob, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFDF8';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  private drawSignalNode(
    ctx: CanvasRenderingContext2D,
    node: SignalNodeDef,
    isReady: boolean,
    waitSec: number,
    nowSec: number
  ): void {
    const pos = this.gridToScreen(node.x, node.y);
    const color =
      node.kind === 'bluetooth' ? '#1D4ED8' : node.kind === 'wifi' ? '#0F766E' : '#B45309';

    if (isReady) {
      const pulse = (nowSec * 0.78 + node.x * 0.17) % 1;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - pulse) * 0.56;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, 12 + pulse * 27, 6 + pulse * 13.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Carved stone pedestal
    ctx.fillStyle = '#DED5C1';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isReady ? color : '#8C857A';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Medieval waystone pillar
    ctx.strokeStyle = isReady ? '#4B4035' : '#8C857A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - 1);
    ctx.lineTo(pos.x, pos.y - 25);
    ctx.stroke();

    const bob = isReady ? Math.sin(nowSec * 3.1 + node.y) * 2.4 : 0;
    const hy = pos.y - 30 + bob;
    ctx.fillStyle = isReady ? color : '#94A3B8';
    ctx.strokeStyle = '#FFFDF8';
    ctx.lineWidth = 2;

    if (node.kind === 'bluetooth') {
      // Glowing runestone diamond
      ctx.beginPath();
      ctx.moveTo(pos.x, hy - 10);
      ctx.lineTo(pos.x + 8.5, hy);
      ctx.lineTo(pos.x, hy + 10);
      ctx.lineTo(pos.x - 8.5, hy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (node.kind === 'wifi') {
      // Brass & teal belfry orb
      ctx.beginPath();
      ctx.arc(pos.x, hy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Golden sunwell crest hexagon
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = pos.x + Math.cos(a) * 9;
        const py = hy + Math.sin(a) * 9;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const shortTag = node.kind === 'bluetooth' ? 'BT' : node.kind === 'wifi' ? 'Wi-Fi' : 'Sun';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,253,248,0.92)';
    ctx.strokeText(isReady ? shortTag : `${waitSec}s`, pos.x, hy - 14);
    ctx.fillStyle = isReady ? '#2B241C' : '#665B4D';
    ctx.fillText(isReady ? shortTag : `${waitSec}s`, pos.x, hy - 14);
  }

  private drawNpc(ctx: CanvasRenderingContext2D, npc: NpcDef, nowSec: number): void {
    const pos = this.gridToScreen(npc.x, npc.y);
    const bob = Math.sin(nowSec * 2.4 + npc.x) * 1.4;

    ctx.fillStyle = 'rgba(46, 54, 34, 0.2)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 1, 9.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Medieval cloak & tunic
    ctx.fillStyle = npc.accent;
    ctx.beginPath();
    ctx.roundRect(pos.x - 6.5, pos.y - 19 + bob, 13, 17, 4);
    ctx.fill();
    // Belt
    ctx.fillStyle = '#4A3623';
    ctx.fillRect(pos.x - 6.5, pos.y - 9 + bob, 13, 2.5);
    // Head
    ctx.fillStyle = '#FDEBD0';
    ctx.strokeStyle = '#3B2F24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 24 + bob, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 10px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,253,248,0.92)';
    ctx.strokeText(npc.name, pos.x, pos.y - 35 + bob);
    ctx.fillStyle = '#2B241C';
    ctx.fillText(npc.name, pos.x, pos.y - 35 + bob);
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: EnemyPatrolDef, ex: number, ey: number, nowSec: number): void {
    const pos = this.gridToScreen(ex, ey);
    const hover = 12 + Math.sin(nowSec * 5 + ex) * 3;

    ctx.strokeStyle = 'rgba(220, 38, 38, 0.3)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, 18, 9, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(46, 54, 34, 0.18)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 1, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (enemy.kind === 'patrol_drone') {
      // Brass & iron Clockwork Sentinel
      ctx.fillStyle = '#8A6338';
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - hover, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(pos.x + 2, pos.y - hover, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Glowing Meadow Wisp lantern spirit
      ctx.fillStyle = 'rgba(124, 58, 237, 0.25)';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - hover, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6D28D9';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - hover, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EDE9FE';
      ctx.beginPath();
      ctx.arc(pos.x - 1, pos.y - hover - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '600 9px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#FFFDF8';
    ctx.strokeText('Tap EMP', pos.x, pos.y - hover - 14);
    ctx.fillStyle = '#991B1B';
    ctx.fillText('Tap EMP', pos.x, pos.y - hover - 14);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const pos = this.gridToScreen(this.px, this.py);
    const isMoving = this.path.length > 0;
    const bounce = isMoving ? Math.abs(Math.sin(this.simTime * 11.5)) * 5.5 : Math.sin(this.simTime * 2.5) * 1.2;
    const squashX = isMoving ? 1 + Math.cos(this.simTime * 23) * 0.05 : 1;
    const squashY = isMoving ? 1 - Math.cos(this.simTime * 23) * 0.05 : 1;
    const bodyColor = this.player ? CLASS_META[this.player.classId].accent : '#0F766E';
    const isMounted = Boolean(this.player?.mountEquipped);

    // Ground shadow
    ctx.fillStyle = 'rgba(46, 54, 34, 0.25)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 1, isMounted ? 14 : 10 - bounce * 0.35, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Phase Shield aura
    if (this.player && hasBuff(this.player, 'shield', nowMs)) {
      ctx.strokeStyle = 'rgba(21, 128, 61, 0.72)';
      ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 18 - bounce, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(pos.x, pos.y - bounce);
    ctx.scale(squashX * this.facingX, squashY);

    // Rideable Chestnut Harbor Steed (unlocked at Regular Reputation)
    if (isMounted) {
      const gallop = isMoving ? Math.sin(this.simTime * 16) * 3.5 : 0;
      // Legs
      ctx.fillStyle = '#5C3A21';
      ctx.fillRect(-9 + gallop, -8, 3, 9);
      ctx.fillRect(-3 - gallop, -8, 3, 9);
      ctx.fillRect(5 + gallop, -8, 3, 9);
      ctx.fillRect(9 - gallop, -8, 3, 9);
      // Horse body
      ctx.fillStyle = '#8B5229';
      ctx.beginPath();
      ctx.roundRect(-12, -16, 24, 10, 5);
      ctx.fill();
      // Fluttering teal/gold saddlecloth
      ctx.fillStyle = '#D97706';
      ctx.fillRect(-5, -16, 10, 7);
      // Neck & head
      ctx.fillStyle = '#8B5229';
      ctx.beginPath();
      ctx.moveTo(8, -14);
      ctx.lineTo(14, -23);
      ctx.lineTo(19, -20);
      ctx.lineTo(12, -10);
      ctx.closePath();
      ctx.fill();
      // Mane
      ctx.fillStyle = '#3B2314';
      ctx.fillRect(8, -22, 3, 7);
    }

    const riderLift = isMounted ? 10 : 0;

    // Flowing medieval cape
    const capeWave = isMoving ? Math.sin(this.simTime * 12) * 3.5 : Math.sin(this.simTime * 3) * 1.4;
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-5, -19 - riderLift);
    ctx.lineTo(-12 - capeWave * 0.6, -5 - riderLift);
    ctx.lineTo(-4, -8 - riderLift);
    ctx.closePath();
    ctx.fill();

    // Boots / Legs
    if (!isMounted) {
      ctx.fillStyle = '#3B2A1E';
      ctx.fillRect(-4, -8, 3.6, 8);
      ctx.fillRect(0.6, -8, 3.6, 8);
    }

    // Tunic
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(-7, -21 - riderLift, 14, 14, 4);
    ctx.fill();
    ctx.strokeStyle = '#FFFDF8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Leather belt & buckle
    ctx.fillStyle = '#4A3623';
    ctx.fillRect(-7, -11 - riderLift, 14, 2.6);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-1.5, -11.5 - riderLift, 3.5, 3.5);

    // Satchel
    ctx.fillStyle = '#B45309';
    ctx.fillRect(-9.5, -19 - riderLift, 3.5, 9);

    // Head
    ctx.fillStyle = '#FDEBD0';
    ctx.strokeStyle = '#2B241C';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -27 - riderLift, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Medieval feathered cap
    ctx.fillStyle = '#2B241C';
    ctx.beginPath();
    ctx.arc(0, -28.5 - riderLift, 6.2, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-1, -29.2 - riderLift, 9, 2.2);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-4, -31 - riderLift);
    ctx.lineTo(-9, -37 - riderLift);
    ctx.stroke();

    ctx.restore();
  }

  private drawPeer(ctx: CanvasRenderingContext2D, peer: PeerMarker, nowSec: number): void {
    const pos = this.gridToScreen(peer.x, peer.y);
    const bob = Math.sin(nowSec * 2.2 + peer.x) * 1.1;
    const color = CLASS_META[peer.classId]?.accent ?? '#475569';

    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(46, 54, 34, 0.16)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 1, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(pos.x - 5.5, pos.y - 17 + bob, 11, 13, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#FFFDF8';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#FDEBD0';
    ctx.strokeStyle = '#3B2F24';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 22 + bob, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 9px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,253,248,0.9)';
    ctx.strokeText(`${peer.displayName} · Lv ${peer.level}`, pos.x, pos.y - 31 + bob);
    ctx.fillStyle = '#2B241C';
    ctx.fillText(`${peer.displayName} · Lv ${peer.level}`, pos.x, pos.y - 31 + bob);
    ctx.restore();
  }

  private drawButterflies(ctx: CanvasRenderingContext2D, nowSec: number, revealed: Set<string>): void {
    for (const bf of this.butterflies) {
      const gx = bf.gx + Math.sin(nowSec * bf.speed + bf.phase) * 0.95;
      const gy = bf.gy + Math.cos(nowSec * bf.speed * 0.8 + bf.phase) * 0.85;
      if (!this.isTitlePan && !revealed.has(tileKey(Math.round(gx), Math.round(gy)))) continue;
      const pos = this.gridToScreen(gx, gy);
      const wing = Math.abs(Math.sin(nowSec * 14 + bf.phase)) * 3.5;
      const lift = 18 + Math.sin(nowSec * 3.4 + bf.phase) * 5;
      ctx.fillStyle = bf.color;
      ctx.beginPath();
      ctx.ellipse(pos.x - 2, pos.y - lift, 2.5, Math.max(0.8, wing), -0.4, 0, Math.PI * 2);
      ctx.ellipse(pos.x + 2, pos.y - lift, 2.5, Math.max(0.8, wing), 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCloudShadows(ctx: CanvasRenderingContext2D, nowSec: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(42, 68, 52, 0.055)';
    for (let i = 0; i < 3; i++) {
      const cx = ((nowSec * 22 + i * (this.viewW * 0.48)) % (this.viewW + 460)) - 230;
      const cy = this.viewH * (0.24 + i * 0.27);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 180 + i * 25, 65 + i * 10, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSunMotes(ctx: CanvasRenderingContext2D, nowSec: number): void {
    ctx.save();
    for (const m of this.sunMotes) {
      const x = ((m.rx + nowSec * m.speed * 0.4) % 1) * this.viewW;
      const y = ((m.ry + Math.sin(nowSec * 0.5 + m.phase) * 0.03 + 1) % 1) * this.viewH;
      const alpha = 0.22 + 0.22 * Math.sin(nowSec * 1.4 + m.phase);
      ctx.fillStyle = `rgba(255, 248, 200, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticlesAndPopups(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      if (!pop.active) continue;
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFFDF8';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }
}
