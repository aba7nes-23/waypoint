import type { Response } from 'express';
import { getDayWindow } from '../src/shared/gameMath.ts';
import type { ChatMessage, DensitySnapshot, PeerMarker, RealmId } from '../src/shared/types.ts';

export interface WorldEventState {
  id: string;
  label: string;
  bonusText: string;
  startedAt: number;
  endsAt: number;
}

export interface ServerStatus {
  mode: 'dedicated';
  startedAt: number;
  uptimeSec: number;
  tickCount: number;
  totalPlayers: number;
  connectedClients: number;
  connectionsByRealm: Record<string, number>;
  dayWindow: string;
  worldEvent: WorldEventState | null;
}

interface StreamClient {
  id: string;
  playerId: string;
  realmId: RealmId;
  res: Response;
  connectedAt: number;
}

const WORLD_EVENTS: Array<{ id: string; label: string; bonusText: string; durationSec: number }> = [
  { id: 'golden_market', label: 'Golden Market', bonusText: '+10% town activity', durationSec: 180 },
  { id: 'signal_surge', label: 'Signal Surge', bonusText: 'Runestones humming brightly', durationSec: 150 },
  { id: 'summer_breeze', label: 'Summer Breeze', bonusText: 'Calm skies across Oakhaven', durationSec: 180 },
];

export class DedicatedGameServer {
  private clients = new Map<string, StreamClient>();
  private startedAt = Date.now();
  private tickCount = 0;
  private tickTimer: NodeJS.Timeout | null = null;
  private currentEvent: WorldEventState | null = null;
  private rateWindows = new Map<string, { count: number; resetAt: number }>();

  public start(onPersistTick: () => void, getPlayerCount: () => number): void {
    if (this.tickTimer) return;
    this.startedAt = Date.now();
    this.rotateWorldEvent(this.startedAt);

    // Fixed 1 Hz authoritative server tick loop
    this.tickTimer = setInterval(() => {
      this.tickCount += 1;
      const now = Date.now();

      // Rotate server-wide world events deterministically
      if (!this.currentEvent || now >= this.currentEvent.endsAt) {
        this.rotateWorldEvent(now);
        this.broadcastAll('world_event', { worldEvent: this.currentEvent, serverTime: now });
      }

      // Heartbeat every 15 ticks so proxies keep SSE connections open
      if (this.tickCount % 15 === 0) {
        this.broadcastAll('heartbeat', {
          tick: this.tickCount,
          serverTime: now,
          connectedClients: this.clients.size,
          totalPlayers: getPlayerCount(),
        });
        onPersistTick();
      }

      // Prune stale rate limit buckets periodically
      if (this.tickCount % 60 === 0) {
        for (const [key, bucket] of this.rateWindows.entries()) {
          if (bucket.resetAt <= now) this.rateWindows.delete(key);
        }
      }
    }, 1000);
  }

  public stop(onShutdownFlush: () => void): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore closed socket errors during shutdown
      }
    }
    this.clients.clear();
    onShutdownFlush();
  }

  private rotateWorldEvent(now: number): void {
    const idx = Math.floor(now / 180000) % WORLD_EVENTS.length;
    const def = WORLD_EVENTS[idx];
    this.currentEvent = {
      id: def.id,
      label: def.label,
      bonusText: def.bonusText,
      startedAt: now,
      endsAt: now + def.durationSec * 1000,
    };
  }

  public checkRateLimit(key: string, maxRequests = 60, windowMs = 10_000): boolean {
    const now = Date.now();
    const bucket = this.rateWindows.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.rateWindows.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (bucket.count >= maxRequests) return false;
    bucket.count += 1;
    return true;
  }

  public addClient(playerId: string, realmId: RealmId, res: Response): string {
    const id = `${playerId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.clients.set(id, { id, playerId, realmId, res, connectedAt: Date.now() });
    this.sendEvent(res, 'welcome', {
      clientId: id,
      realmId,
      tick: this.tickCount,
      serverTime: Date.now(),
      worldEvent: this.currentEvent,
    });
    return id;
  }

  public removeClient(clientId: string): void {
    this.clients.delete(clientId);
  }

  public updateClientRealm(playerId: string, realmId: RealmId): void {
    for (const client of this.clients.values()) {
      if (client.playerId === playerId) client.realmId = realmId;
    }
  }

  private sendEvent(res: Response, event: string, payload: unknown): void {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // socket likely closed; close listener cleans up
    }
  }

  public broadcastRealm(realmId: RealmId, event: string, payload: unknown): void {
    for (const client of this.clients.values()) {
      if (client.realmId === realmId) {
        this.sendEvent(client.res, event, payload);
      }
    }
  }

  public broadcastAll(event: string, payload: unknown): void {
    for (const client of this.clients.values()) {
      this.sendEvent(client.res, event, payload);
    }
  }

  public broadcastChat(realmId: RealmId, chat: ChatMessage[]): void {
    this.broadcastRealm(realmId, 'chat', { realmId, chat, serverTime: Date.now() });
  }

  public broadcastPeers(realmId: RealmId, peers: PeerMarker[]): void {
    this.broadcastRealm(realmId, 'peers', { realmId, peers, serverTime: Date.now() });
  }

  public broadcastDensity(density: DensitySnapshot): void {
    this.broadcastAll('density', { density, serverTime: Date.now() });
  }

  public getStatus(totalPlayers: number): ServerStatus {
    const now = Date.now();
    const connectionsByRealm: Record<string, number> = {
      'harbor-standard': 0,
      'harbor-quiet': 0,
      'harbor-rush': 0,
    };
    for (const c of this.clients.values()) {
      connectionsByRealm[c.realmId] = (connectionsByRealm[c.realmId] ?? 0) + 1;
    }
    const hour = new Date(now).getHours() + new Date(now).getMinutes() / 60;
    return {
      mode: 'dedicated',
      startedAt: this.startedAt,
      uptimeSec: Math.floor((now - this.startedAt) / 1000),
      tickCount: this.tickCount,
      totalPlayers,
      connectedClients: this.clients.size,
      connectionsByRealm,
      dayWindow: getDayWindow(hour),
      worldEvent: this.currentEvent,
    };
  }
}

export const dedicatedServer = new DedicatedGameServer();
