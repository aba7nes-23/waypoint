import type {
  ChatMessage,
  ExplorerClass,
  LoginLocation,
  PeerMarker,
  RealmId,
  SignalSource,
  ToolItemId,
  WorldResponse,
} from '../shared/types';

const PLAYER_ID_KEY = 'waypoint_player_id_v1';

export function getOrCreatePlayerId(): string {
  try {
    const existing = window.localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{3,48}$/.test(existing)) {
      return existing;
    }
    const created = `exp_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(PLAYER_ID_KEY, created);
    return created;
  } catch {
    return 'explorer-default';
  }
}

function makeActionId(): string {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T;
  if (!res.ok && res.status !== 409) {
    throw new Error(`Request failed (${res.status})`);
  }
  return data;
}

export const apiClient = {
  async startSession(
    playerId: string,
    displayName?: string,
    loginLocation?: LoginLocation
  ): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/session', { playerId, displayName, loginLocation });
  },

  async logout(playerId: string): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/logout', { playerId });
  },

  async fetchWorld(playerId: string): Promise<WorldResponse> {
    const res = await fetch(`/api/world?playerId=${encodeURIComponent(playerId)}`);
    if (!res.ok) throw new Error(`World fetch failed (${res.status})`);
    return (await res.json()) as WorldResponse;
  },

  async move(
    playerId: string,
    x: number,
    y: number,
    expectedRevision: number,
    isBlink = false,
    lat?: number,
    lng?: number
  ): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/move', {
      playerId,
      x,
      y,
      lat,
      lng,
      expectedRevision,
      actionId: makeActionId(),
      isBlink,
    });
  },

  async gather(playerId: string, nodeId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/gather', {
      playerId,
      nodeId,
      expectedRevision,
      actionId: makeActionId(),
    });
  },

  async logSignal(
    playerId: string,
    source: SignalSource,
    bluetoothCount: number,
    wifiCount: number,
    expectedRevision: number
  ): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/signal/log', {
      playerId,
      source,
      bluetoothCount,
      wifiCount,
      expectedRevision,
      actionId: makeActionId(),
    });
  },

  async flipLever(playerId: string, leverId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/lever', {
      playerId,
      leverId,
      expectedRevision,
      actionId: makeActionId(),
    });
  },

  async hazardHit(
    playerId: string,
    sourceName: string,
    damage: number,
    expectedRevision: number
  ): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/hazard/hit', {
      playerId,
      sourceName,
      damage,
      expectedRevision,
    });
  },

  async clearEnemy(playerId: string, enemyId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/enemy/clear', {
      playerId,
      enemyId,
      expectedRevision,
      actionId: makeActionId(),
    });
  },

  async craft(playerId: string, recipeId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/craft', {
      playerId,
      recipeId,
      expectedRevision,
      actionId: makeActionId(),
    });
  },

  async useItem(playerId: string, itemId: ToolItemId, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/item/use', {
      playerId,
      itemId,
      expectedRevision,
    });
  },

  async startChallenge(playerId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/challenge/start', {
      playerId,
      expectedRevision,
    });
  },

  async claimQuest(playerId: string, questId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/quest/claim', {
      playerId,
      questId,
      expectedRevision,
    });
  },

  async claimBonusSupply(playerId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/bonus-supply', {
      playerId,
      expectedRevision,
    });
  },

  async updateProfile(playerId: string, displayName: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/player/profile', {
      playerId,
      displayName,
      expectedRevision,
    });
  },

  async resetPlayer(playerId: string): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/player/reset', { playerId });
  },

  async selectClass(playerId: string, classId: ExplorerClass, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/player/class', { playerId, classId, expectedRevision });
  },

  async selectRealm(playerId: string, realmId: RealmId, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/player/realm', { playerId, realmId, expectedRevision });
  },

  async toggleMount(playerId: string, expectedRevision: number): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/player/mount', { playerId, expectedRevision });
  },

  async fetchChat(playerId: string): Promise<{ chat: ChatMessage[]; peers: PeerMarker[]; serverTime: number }> {
    const res = await fetch(`/api/chat?playerId=${encodeURIComponent(playerId)}`);
    if (!res.ok) throw new Error(`Chat fetch failed (${res.status})`);
    return (await res.json()) as { chat: ChatMessage[]; peers: PeerMarker[]; serverTime: number };
  },

  async sendChat(playerId: string, text: string): Promise<WorldResponse> {
    return postJson<WorldResponse>('/api/chat', { playerId, text });
  },

  async fetchServerStatus(): Promise<{
    mode: string;
    uptimeSec: number;
    tickCount: number;
    totalPlayers: number;
    connectedClients: number;
    dayWindow: string;
    worldEvent: { id: string; label: string; bonusText: string; endsAt: number } | null;
  }> {
    const res = await fetch('/api/server/status');
    if (!res.ok) throw new Error(`Status fetch failed (${res.status})`);
    return (await res.json()) as {
      mode: string;
      uptimeSec: number;
      tickCount: number;
      totalPlayers: number;
      connectedClients: number;
      dayWindow: string;
      worldEvent: { id: string; label: string; bonusText: string; endsAt: number } | null;
    };
  },
};
