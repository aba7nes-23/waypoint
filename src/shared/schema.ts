import type { PlayerState, ResourceId, SignalSource, SkillId, ToolItemId } from './types.ts';

export const SCHEMA_VERSION = 1;

export interface SchemaFieldSpec {
  name: string;
  type: 'string' | 'int' | 'float' | 'boolean' | 'timestamp' | 'json';
  required: boolean;
  constraint: string;
  description: string;
}

export interface SchemaTableSpec {
  table: string;
  primaryKey: string;
  concurrencyControl: string;
  fields: SchemaFieldSpec[];
}

/**
 * Canonical database schema for Waypoint's authoritative server store.
 * Mapped 1:1 to our prototype JSON store and ready for drop-in migration
 * to PostgreSQL or Firestore without altering game math or API contracts.
 */
export const DATABASE_SCHEMA: SchemaTableSpec[] = [
  {
    table: 'players',
    primaryKey: 'player_id',
    concurrencyControl: 'Optimistic lock on integer `revision`; stale writes return HTTP 409 with latest snapshot.',
    fields: [
      { name: 'player_id', type: 'string', required: true, constraint: 'len 3..48, [a-zA-Z0-9_-]', description: 'Unique player identifier' },
      { name: 'display_name', type: 'string', required: true, constraint: 'len 1..22', description: 'Public explorer name' },
      { name: 'revision', type: 'int', required: true, constraint: '>= 1, monotonic', description: 'Authoritative state version for conflict prevention' },
      { name: 'scene_id', type: 'string', required: true, constraint: 'registered scene id', description: 'Current isometric district' },
      { name: 'pos_x / pos_y', type: 'float', required: true, constraint: '0..gridSize-1', description: 'Server-validated isometric tile coordinates' },
      { name: 'lat / lng', type: 'float', required: true, constraint: 'WGS84 decimal degrees', description: 'Mapped or real GPS coordinates' },
      { name: 'level / xp / total_xp', type: 'int', required: true, constraint: 'level 1..100, xp >= 0', description: 'Character level progression' },
      { name: 'hp / max_hp', type: 'int', required: true, constraint: '0 <= hp <= max_hp', description: 'Current vitality' },
      { name: 'armor / max_armor', type: 'int', required: true, constraint: '0 <= armor <= 125', description: 'Hazard & patrol damage buffer' },
      { name: 'lives / max_lives', type: 'int', required: true, constraint: '0..3', description: 'Respawn lives counter' },
      { name: 'gold', type: 'int', required: true, constraint: '>= 0', description: 'Primary district currency' },
      { name: 'distance_meters', type: 'float', required: true, constraint: '>= 0', description: 'Cumulative real + emulated travel distance' },
      { name: 'revealed_tiles', type: 'json', required: true, constraint: 'unique "x,y" array', description: 'Fog-of-war explored tiles' },
      { name: 'last_active_at', type: 'timestamp', required: true, constraint: 'epoch ms', description: 'Used to compute deterministic offline catch-up' },
    ],
  },
  {
    table: 'player_skills',
    primaryKey: '(player_id, skill_id)',
    concurrencyControl: 'Updated atomically inside the parent player revision transaction.',
    fields: [
      { name: 'skill_id', type: 'string', required: true, constraint: 'scouting | signalTuning | salvaging | cartography', description: 'Gathering profession key' },
      { name: 'level', type: 'int', required: true, constraint: '1..99', description: 'Current skill level' },
      { name: 'xp', type: 'int', required: true, constraint: '>= 0', description: 'XP toward next skill level' },
      { name: 'total_xp', type: 'int', required: true, constraint: '>= 0', description: 'Lifetime skill XP' },
    ],
  },
  {
    table: 'player_inventory',
    primaryKey: '(player_id, item_key)',
    concurrencyControl: 'Server-computed deltas only; client-supplied quantities rejected.',
    fields: [
      { name: 'resources', type: 'json', required: true, constraint: 'scrapAlloys, signalShards, opticLenses, mapInk >= 0', description: 'Gatherable crafting materials' },
      { name: 'items', type: 'json', required: true, constraint: 'healthPotion, fieldVest, relayKey, signalMagnet, speedBoost, phaseShield, blinkTether >= 0', description: 'Usable items, armor gear, keys, and combinable tools' },
      { name: 'node_cooldowns', type: 'json', required: true, constraint: 'node_id -> ready_epoch_ms', description: 'Per-player node recharge timers' },
      { name: 'active_buffs', type: 'json', required: true, constraint: 'type, expiresAt > now', description: 'Temporary Speed, Magnet, and Shield bonuses' },
    ],
  },
  {
    table: 'signal_observations',
    primaryKey: 'id',
    concurrencyControl: 'Append-only, rate-limited (>= 4s per player), bounded rolling window per cell.',
    fields: [
      { name: 'cell_key', type: 'string', required: true, constraint: 'district cell id', description: 'Map cell aggregated for area density' },
      { name: 'source', type: 'string', required: true, constraint: 'web-bluetooth | gps-walk | manual-log | desktop-sim', description: 'Observation origin' },
      { name: 'bluetooth_count', type: 'int', required: true, constraint: '0..40', description: 'Observed nearby BT beacons' },
      { name: 'wifi_count', type: 'int', required: true, constraint: '0..50', description: 'Observed nearby Wi-Fi APs' },
      { name: 'raw_intensity', type: 'float', required: true, constraint: '0.45..1.95', description: 'Normalized density contribution' },
      { name: 'timestamp', type: 'timestamp', required: true, constraint: 'epoch ms', description: 'Observation time for 2h EWMA decay' },
    ],
  },
  {
    table: 'action_idempotency_log',
    primaryKey: '(player_id, action_id)',
    concurrencyControl: 'Replays cached response on duplicate action_id to prevent double-gather or double-craft.',
    fields: [
      { name: 'action_id', type: 'string', required: true, constraint: 'UUID v4 / client nonce', description: 'Unique mutation key' },
      { name: 'response', type: 'json', required: true, constraint: 'WorldResponse', description: 'Cached authoritative result' },
      { name: 'timestamp', type: 'timestamp', required: true, constraint: 'epoch ms', description: 'Ring-buffer eviction marker' },
    ],
  },
  {
    table: 'realm_chat',
    primaryKey: 'id',
    concurrencyControl: 'Append-only, sanitized text (<= 160 chars), rate-limited (>= 1.5s), scoped by realm_id.',
    fields: [
      { name: 'realm_id', type: 'string', required: true, constraint: 'harbor-standard | harbor-quiet | harbor-rush', description: 'Realm cluster channel' },
      { name: 'player_id', type: 'string', required: true, constraint: 'valid player_id', description: 'Message author ID' },
      { name: 'author', type: 'string', required: true, constraint: 'len 1..22', description: 'Author display name snapshot' },
      { name: 'text', type: 'string', required: true, constraint: 'len 1..160, plain text', description: 'Sanitized chat message' },
      { name: 'timestamp', type: 'timestamp', required: true, constraint: 'epoch ms', description: 'Server creation time' },
    ],
  },
];

export const VALID_SKILL_IDS: SkillId[] = ['scouting', 'signalTuning', 'salvaging', 'cartography'];
export const VALID_RESOURCE_IDS: ResourceId[] = ['scrapAlloys', 'signalShards', 'opticLenses', 'mapInk'];
export const VALID_ITEM_IDS: ToolItemId[] = [
  'healthPotion',
  'fieldVest',
  'relayKey',
  'signalMagnet',
  'speedBoost',
  'phaseShield',
  'blinkTether',
];
export const VALID_SIGNAL_SOURCES: SignalSource[] = ['web-bluetooth', 'gps-walk', 'manual-log', 'desktop-sim'];

export function isValidActionId(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 4 && raw.length <= 80 && /^[a-zA-Z0-9_-]+$/.test(raw);
}

export function isValidPlayerState(state: unknown): state is PlayerState {
  if (!state || typeof state !== 'object') return false;
  const p = state as Partial<PlayerState>;
  return (
    typeof p.playerId === 'string' &&
    typeof p.revision === 'number' &&
    p.revision >= 1 &&
    typeof p.level === 'number' &&
    typeof p.x === 'number' &&
    typeof p.y === 'number' &&
    Boolean(p.skills && p.resources && p.items)
  );
}
