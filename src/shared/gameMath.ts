import type {
  ActivityBand,
  BiomeId,
  BiomePalette,
  CraftingRecipe,
  DayWindow,
  DensitySnapshot,
  ExplorerClass,
  HazardDef,
  NodeKind,
  PlayerState,
  RealmId,
  ResourceId,
  SceneDef,
  SignalNodeDef,
  SignalObservation,
  SkillId,
  ToolItemId,
} from './types.ts';

/** Maximum world streaming and camera visibility radius around the player (meters). */
export const VIEW_RADIUS_METERS = 244;

export const CLASS_META: Record<
  ExplorerClass,
  { label: string; bonus: string; accent: string; description: string }
> = {
  pathfinder: {
    label: 'Pathfinder',
    bonus: '+15% speed · +0.4 reach',
    accent: '#0F766E',
    description: 'Agile city scout built for revealing fog and covering distance quickly.',
  },
  signalist: {
    label: 'Signalist',
    bonus: '+8% rare signal odds',
    accent: '#1D4ED8',
    description: 'Specialist in tuning Bluetooth and Wi-Fi beacons for rare materials.',
  },
  scavenger: {
    label: 'Scavenger',
    bonus: '+8% crit double · +10% gold',
    accent: '#D97706',
    description: 'Resourceful salvager who stretches every drop and trade.',
  },
};

export const REALM_META: Record<
  RealmId,
  { label: string; playstyle: string; description: string }
> = {
  'harbor-standard': {
    label: 'Standard',
    playstyle: 'Balanced',
    description: 'Shared city activity, chat, and balanced spawn cadence.',
  },
  'harbor-quiet': {
    label: 'Quiet Solo',
    playstyle: 'Relaxed',
    description: 'Low-traffic instance ideal for calm exploration and charting.',
  },
  'harbor-rush': {
    label: 'Signal Rush',
    playstyle: 'Active',
    description: 'Lively realm tuned for frequent Bluetooth/Wi-Fi logging and sprints.',
  },
};

export const REPUTATION_TIERS: Array<{ min: number; label: string; perk: string }> = [
  { min: 0, label: 'Newcomer', perk: 'Starter town access' },
  { min: 100, label: 'Regular', perk: 'Unlock Harbor Steed mount' },
  { min: 250, label: 'Trusted', perk: '10% Guild Smith discount' },
  { min: 500, label: 'Steward', perk: 'High-tier vault bonus' },
];

export function getReputationTier(rep: number): {
  current: { min: number; label: string; perk: string };
  next: { min: number; label: string; perk: string } | null;
  progressPct: number;
} {
  let idx = 0;
  for (let i = 0; i < REPUTATION_TIERS.length; i++) {
    if (rep >= REPUTATION_TIERS[i].min) idx = i;
  }
  const current = REPUTATION_TIERS[idx];
  const next = REPUTATION_TIERS[idx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.round(((rep - current.min) / (next.min - current.min)) * 100))
    : 100;
  return { current, next, progressPct };
}

export const SKILL_META: Record<
  SkillId,
  { label: string; shortBonus: string; accent: string; description: string }
> = {
  scouting: {
    label: 'Scouting',
    shortBonus: '+0.35 reach · +fog reveal',
    accent: '#0F766E',
    description: 'Extends node gather reach and fog-of-war reveal radius while traveling.',
  },
  signalTuning: {
    label: 'Signal Tuning',
    shortBonus: '+3.5% rare odds / lv',
    accent: '#1D4ED8',
    description: 'Improves Bluetooth and Wi-Fi resonance for higher rare material chances.',
  },
  salvaging: {
    label: 'Salvaging',
    shortBonus: '+6% yield / lv',
    accent: '#D97706',
    description: 'Boosts resource quantities gathered and critical double-yield odds.',
  },
  cartography: {
    label: 'Cartography',
    shortBonus: '-2.5% cooldown / lv',
    accent: '#047857',
    description: 'Speeds node recharge timers and refines local area-density predictions.',
  },
};

export const RESOURCE_META: Record<
  ResourceId,
  { label: string; shortLabel: string; color: string }
> = {
  scrapAlloys: { label: 'Scrap Alloys', shortLabel: 'Scrap', color: '#475569' },
  signalShards: { label: 'Signal Shards', shortLabel: 'Shards', color: '#1D4ED8' },
  opticLenses: { label: 'Optic Lenses', shortLabel: 'Optics', color: '#0F766E' },
  mapInk: { label: 'Map Ink', shortLabel: 'Ink', color: '#B45309' },
};

export const ITEM_META: Record<
  ToolItemId,
  { label: string; category: 'usable' | 'gear' | 'key' | 'tool'; description: string; color: string }
> = {
  healthPotion: {
    label: 'Health Potion',
    category: 'usable',
    description: 'Restores 45 HP immediately.',
    color: '#DC2626',
  },
  fieldVest: {
    label: 'Field Vest',
    category: 'gear',
    description: 'Equip to add +25 max Armor and restore Armor.',
    color: '#334155',
  },
  relayKey: {
    label: 'Relay Key',
    category: 'key',
    description: 'Unlocks the hidden Secret Vault terminal.',
    color: '#D97706',
  },
  signalMagnet: {
    label: 'Signal Magnet',
    category: 'usable',
    description: 'Expands gather & pickup radius for 60s.',
    color: '#1D4ED8',
  },
  speedBoost: {
    label: 'Stride Tonic',
    category: 'usable',
    description: '+40% movement speed for 60s.',
    color: '#0F766E',
  },
  phaseShield: {
    label: 'Phase Shield',
    category: 'usable',
    description: 'Blocks hazard and drone damage for 25s.',
    color: '#047857',
  },
  blinkTether: {
    label: 'Blink Tether',
    category: 'tool',
    description: 'Short-range teleport tool (press T or click Blink).',
    color: '#7C3AED',
  },
};

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_potion',
    name: 'Health Potion',
    outputId: 'healthPotion',
    outputQty: 1,
    category: 'trade',
    description: 'Restores 45 HP on demand.',
    costGold: 20,
    costResources: {},
  },
  {
    id: 'craft_vest',
    name: 'Field Vest',
    outputId: 'fieldVest',
    outputQty: 1,
    category: 'combine',
    description: 'Combines Scrap & Optics into +25 Armor plating.',
    costGold: 30,
    costResources: { scrapAlloys: 6, opticLenses: 2 },
  },
  {
    id: 'craft_key',
    name: 'Relay Key',
    outputId: 'relayKey',
    outputQty: 1,
    category: 'combine',
    description: 'Combines Shards & Ink to crack locked caches.',
    costGold: 15,
    costResources: { signalShards: 5, mapInk: 3 },
  },
  {
    id: 'craft_magnet',
    name: 'Signal Magnet',
    outputId: 'signalMagnet',
    outputQty: 1,
    category: 'combine',
    description: 'Attracts distant node drops for 60 seconds.',
    costGold: 25,
    costResources: { scrapAlloys: 3, signalShards: 4 },
  },
  {
    id: 'craft_speed',
    name: 'Stride Tonic',
    outputId: 'speedBoost',
    outputQty: 1,
    category: 'trade',
    description: 'Boosts walking speed by 40% for 60 seconds.',
    costGold: 22,
    costResources: { mapInk: 2 },
  },
  {
    id: 'craft_shield',
    name: 'Phase Shield',
    outputId: 'phaseShield',
    outputQty: 1,
    category: 'combine',
    description: 'Negates all hazard and patrol hits for 25 seconds.',
    costGold: 35,
    costResources: { signalShards: 4, opticLenses: 3 },
  },
  {
    id: 'craft_blink',
    name: 'Blink Tether',
    outputId: 'blinkTether',
    outputQty: 1,
    category: 'combine',
    description: 'Portable short-range jump tool across the harbor.',
    costGold: 55,
    costResources: { scrapAlloys: 5, signalShards: 6, opticLenses: 4 },
  },
  // --- 7 Expanded District Recipes (+100% crafting options) ---
  {
    id: 'craft_potion_pack',
    name: 'Apothecary Satchel (×3)',
    outputId: 'healthPotion',
    outputQty: 3,
    category: 'trade',
    description: 'Bundle of three Health Potions at a steep harbor discount.',
    costGold: 48,
    costResources: { mapInk: 3 },
  },
  {
    id: 'craft_vest_heavy',
    name: 'Tempered Brigandine',
    outputId: 'fieldVest',
    outputQty: 2,
    category: 'combine',
    description: 'Forges two reinforced vests from scrap and lenses.',
    costGold: 52,
    costResources: { scrapAlloys: 10, opticLenses: 4 },
  },
  {
    id: 'craft_magnet_pair',
    name: 'Twin Lodestone (×2)',
    outputId: 'signalMagnet',
    outputQty: 2,
    category: 'combine',
    description: 'Pair of wide-radius Signal Magnets for busy sprint windows.',
    costGold: 42,
    costResources: { scrapAlloys: 5, signalShards: 7 },
  },
  {
    id: 'craft_speed_pair',
    name: 'Gale Flasks (×2)',
    outputId: 'speedBoost',
    outputQty: 2,
    category: 'trade',
    description: 'Two Stride Tonics tuned for crossing the 20×20 waterfront.',
    costGold: 36,
    costResources: { mapInk: 3, opticLenses: 1 },
  },
  {
    id: 'craft_shield_pair',
    name: 'Aegis Cells (×2)',
    outputId: 'phaseShield',
    outputQty: 2,
    category: 'combine',
    description: 'Dual Phase Shields to shrug off outer-pier hazards.',
    costGold: 58,
    costResources: { signalShards: 7, opticLenses: 5 },
  },
  {
    id: 'craft_key_master',
    name: 'Harbor Skeleton Key',
    outputId: 'relayKey',
    outputQty: 2,
    category: 'combine',
    description: 'Dual Relay Keys shaped for west and east vault caches.',
    costGold: 28,
    costResources: { signalShards: 8, mapInk: 5 },
  },
  {
    id: 'craft_blink_bundle',
    name: 'Wayfarer Tether (×2)',
    outputId: 'blinkTether',
    outputQty: 2,
    category: 'combine',
    description: 'Two precision Blink Tethers for long-distance satellite hops.',
    costGold: 92,
    costResources: { scrapAlloys: 8, signalShards: 10, opticLenses: 6 },
  },
];

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  city: {
    id: 'city',
    name: 'Oakhaven Meadow',
    skyTop: '#BDDDF2',
    skyBottom: '#EEF3E4',
    fog: '#E6DEC9',
    fogLine: '#C6BA9F',
    ground: '#EAE2CC',
    accent: '#0F766E',
  },
  jungle: {
    id: 'jungle',
    name: 'Conservatory Grove',
    skyTop: '#D4E4DA',
    skyBottom: '#E9F0E6',
    fog: '#DDE7DC',
    fogLine: '#B9CCB7',
    ground: '#D7E5CE',
    accent: '#047857',
  },
  desert: {
    id: 'desert',
    name: 'Sandstone Terrace',
    skyTop: '#EFE3D1',
    skyBottom: '#F5EFE4',
    fog: '#EDE4D7',
    fogLine: '#D4C4AD',
    ground: '#EFE1C6',
    accent: '#D97706',
  },
  space: {
    id: 'space',
    name: 'Orbital Beacon Deck',
    skyTop: '#CFD9E6',
    skyBottom: '#E4EAF2',
    fog: '#DCE3EC',
    fogLine: '#B6C3D4',
    ground: '#DFE5EC',
    accent: '#1D4ED8',
  },
};

export function tileKey(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

/**
 * Character XP needed to advance from level L to L + 1.
 * Fast early levels for immediate motivation, smooth mid-game curve.
 */
export function xpForNextLevel(level: number): number {
  return Math.floor(100 * Math.pow(Math.max(1, level), 1.55));
}

/**
 * Skill XP needed to advance a skill from level S to S + 1.
 */
export function xpForNextSkillLevel(level: number): number {
  return Math.floor(60 * Math.pow(Math.max(1, level), 1.45));
}

export function applyCharacterXp(
  level: number,
  xp: number,
  gain: number
): { level: number; xp: number; levelsGained: number } {
  let nextLevel = level;
  let nextXp = xp + Math.max(0, Math.floor(gain));
  let levelsGained = 0;

  while (nextXp >= xpForNextLevel(nextLevel) && nextLevel < 100) {
    nextXp -= xpForNextLevel(nextLevel);
    nextLevel += 1;
    levelsGained += 1;
  }

  return { level: nextLevel, xp: nextXp, levelsGained };
}

export function applySkillXp(
  level: number,
  xp: number,
  gain: number
): { level: number; xp: number; leveledUp: boolean } {
  let nextLevel = level;
  let nextXp = xp + Math.max(0, Math.floor(gain));
  let leveledUp = false;

  while (nextXp >= xpForNextSkillLevel(nextLevel) && nextLevel < 99) {
    nextXp -= xpForNextSkillLevel(nextLevel);
    nextLevel += 1;
    leveledUp = true;
  }

  return { level: nextLevel, xp: nextXp, leveledUp };
}

export function hasBuff(player: Pick<PlayerState, 'activeBuffs'>, type: 'speed' | 'magnet' | 'shield', now = Date.now()): boolean {
  return player.activeBuffs.some((b) => b.type === type && b.expiresAt > now);
}

/**
 * Effective gather reach in isometric tile units.
 */
export function getGatherRadius(
  player: Pick<PlayerState, 'skills' | 'activeBuffs' | 'classId'>,
  now = Date.now()
): number {
  const base = 1.9;
  const scoutingBonus = (player.skills.scouting.level - 1) * 0.35;
  const classBonus = player.classId === 'pathfinder' ? 0.4 : 0;
  const magnetBonus = hasBuff(player, 'magnet', now) ? 2.4 : 0;
  return Math.min(6.4, Number((base + scoutingBonus + classBonus + magnetBonus).toFixed(2)));
}

/**
 * Fog-of-war tile reveal radius around player position.
 */
export function getRevealRadius(scoutingLevel: number): number {
  return Math.min(4.6, 2.3 + (scoutingLevel - 1) * 0.25);
}

/**
 * Walk speed in tiles/sec.
 */
export function getWalkSpeed(
  player: Pick<PlayerState, 'skills' | 'activeBuffs' | 'classId' | 'mountEquipped'>,
  now = Date.now()
): number {
  const base = 3.1;
  const scoutingSpeed = Math.min(0.9, (player.skills.scouting.level - 1) * 0.08);
  const classMult = player.classId === 'pathfinder' ? 1.15 : 1.0;
  const mountMult = player.mountEquipped ? 1.25 : 1.0;
  const buffMult = hasBuff(player, 'speed', now) ? 1.4 : 1.0;
  return (base + scoutingSpeed) * classMult * mountMult * buffMult;
}

/**
 * Node cooldown multiplier based on Cartography level (capped at 45% reduction).
 */
export function getCooldownMultiplier(cartographyLevel: number): number {
  return Math.max(0.55, 1 - (cartographyLevel - 1) * 0.025);
}

/**
 * Rare secondary material chance (0..0.85).
 */
export function getRareChance(
  signalTuningLevel: number,
  densityBonus: number,
  classId?: ExplorerClass
): number {
  const base = 0.2;
  const classBonus = classId === 'signalist' ? 0.08 : 0;
  return Math.min(0.85, base + (signalTuningLevel - 1) * 0.035 + densityBonus + classBonus);
}

/**
 * Critical double-yield chance (0..0.55).
 */
export function getCritChance(salvagingLevel: number, classId?: ExplorerClass): number {
  const classBonus = classId === 'scavenger' ? 0.08 : 0;
  return Math.min(0.55, 0.08 + (salvagingLevel - 1) * 0.022 + classBonus);
}

/**
 * Diurnal city activity curve (0.45 overnight -> 1.45 peak midday/early evening).
 */
export function getDiurnalActivity(hour: number): number {
  const normalized = ((hour % 24) + 24) % 24;
  // Two soft urban peaks: around 12:30 and 18:00
  const middayPeak = 0.55 * Math.exp(-Math.pow((normalized - 12.5) / 3.8, 2));
  const eveningPeak = 0.45 * Math.exp(-Math.pow((normalized - 18.2) / 3.0, 2));
  return Number(Math.min(1.5, Math.max(0.45, 0.5 + middayPeak + eveningPeak)).toFixed(3));
}

export function getDayWindow(hour: number): DayWindow {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 10) return 'Dawn';
  if (h >= 10 && h < 17) return 'Midday';
  if (h >= 17 && h < 21) return 'Dusk';
  return 'Night';
}

export function getWindowMultiplier(window: DayWindow): number {
  switch (window) {
    case 'Dawn':
      return 1.05;
    case 'Midday':
      return 1.15;
    case 'Dusk':
      return 1.12;
    case 'Night':
      return 0.96;
  }
}

export function classifyActivityBand(index: number): ActivityBand {
  if (index < 0.72) return 'Quiet';
  if (index < 1.05) return 'Moderate';
  if (index < 1.38) return 'Busy';
  return 'Peak';
}

/**
 * Bayesian-smoothed EWMA area density computation.
 * Combines real/emulated BT+Wi-Fi logs (half-life = 2h) with diurnal curve and prior = 1.0
 * so desktop & solo players always experience fair probability-matched activity.
 */
export function computeDensitySnapshot(
  cellKey: string,
  observations: SignalObservation[],
  now = Date.now()
): DensitySnapshot {
  const date = new Date(now);
  const hour = date.getHours() + date.getMinutes() / 60;
  const diurnalBase = getDiurnalActivity(hour);
  const dayWindow = getDayWindow(hour);
  const windowMultiplier = getWindowMultiplier(dayWindow);

  const halfLifeMs = 2 * 60 * 60 * 1000;
  let weightSum = 0;
  let weightedSignal = 0;

  for (const obs of observations) {
    const ageMs = Math.max(0, now - obs.timestamp);
    if (ageMs > 12 * 60 * 60 * 1000) continue;
    const weight = Math.pow(0.5, ageMs / halfLifeMs);
    weightSum += weight;
    weightedSignal += obs.rawIntensity * weight;
  }

  const ewmaSignal = weightSum > 0 ? weightedSignal / weightSum : diurnalBase;
  // Bayesian smoothing: blend EWMA with diurnal prior so sparse samples stay fair
  const priorWeight = 2.2;
  const activityIndex = Number(
    Math.min(2.0, Math.max(0.35, (priorWeight * diurnalBase + weightSum * ewmaSignal) / (priorWeight + weightSum))).toFixed(2)
  );

  const yieldMultiplier = Number(Math.min(1.5, Math.max(0.85, 0.75 + activityIndex * 0.35)).toFixed(2));
  const rareChanceBonus = Number(Math.min(0.28, Math.max(0, (activityIndex - 0.65) * 0.18)).toFixed(3));

  const hourlyCurve = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    value: getDiurnalActivity(h),
  }));

  return {
    cellKey,
    activityIndex,
    band: classifyActivityBand(activityIndex),
    dayWindow,
    diurnalBase,
    ewmaSignal: Number(ewmaSignal.toFixed(2)),
    sampleCount: observations.length,
    yieldMultiplier,
    rareChanceBonus,
    windowMultiplier,
    hourlyCurve,
    recentObservations: [...observations].sort((a, b) => b.timestamp - a.timestamp).slice(0, 8),
  };
}

/**
 * Deterministic tile -> simulated real-world GPS coordinate conversion.
 */
export function tileToGps(scene: SceneDef, x: number, y: number): { lat: number; lng: number } {
  const latOffset = ((y - scene.spawn.y) * scene.metersPerTile) / 111320;
  const lngScale = Math.cos((scene.originLat * Math.PI) / 180) * 111320;
  const lngOffset = ((x - scene.spawn.x) * scene.metersPerTile) / lngScale;
  return {
    lat: Number((scene.originLat - latOffset).toFixed(6)),
    lng: Number((scene.originLng + lngOffset).toFixed(6)),
  };
}

/**
 * GPS coordinate -> clamped isometric tile conversion (for Harbor Plaza district grid).
 */
export function gpsToTile(scene: SceneDef, lat: number, lng: number): { x: number; y: number } {
  const lngScale = Math.cos((scene.originLat * Math.PI) / 180) * 111320;
  const dx = ((lng - scene.originLng) * lngScale) / scene.metersPerTile;
  const dy = ((scene.originLat - lat) * 111320) / scene.metersPerTile;
  return {
    x: Math.max(0, Math.min(scene.gridSize - 1, scene.spawn.x + dx)),
    y: Math.max(0, Math.min(scene.gridSize - 1, scene.spawn.y + dy)),
  };
}

/**
 * GPS coordinate -> unclamped world tile conversion relative to Harbor Plaza origin.
 */
export function gpsToWorldTile(scene: SceneDef, lat: number, lng: number): { x: number; y: number } {
  const lngScale = Math.cos((scene.originLat * Math.PI) / 180) * 111320;
  const dx = ((lng - scene.originLng) * lngScale) / scene.metersPerTile;
  const dy = ((scene.originLat - lat) * 111320) / scene.metersPerTile;
  return {
    x: scene.spawn.x + dx,
    y: scene.spawn.y + dy,
  };
}

/**
 * Earth-surface distance in meters between two GPS coordinates (Haversine formula).
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Offset a GPS coordinate by meters East (dx) and North (dy).
 */
export function offsetGps(
  lat: number,
  lng: number,
  dxMetersEast: number,
  dyMetersNorth: number
): { lat: number; lng: number } {
  const dLat = dyMetersNorth / 111320;
  const lngScale = Math.max(0.01, Math.cos((lat * Math.PI) / 180)) * 111320;
  const dLng = dxMetersEast / lngScale;
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
}

/**
 * Compute exact minimum Google Maps zoom level so no edge of the viewport can zoom out
 * past radiusMeters (244m). Uses the larger viewport half-span for strict horizon enforcement.
 */
export function computeMinZoomForRadius(
  lat: number,
  viewportWidth: number,
  viewportHeight: number,
  radiusMeters = VIEW_RADIUS_METERS
): number {
  const halfMaxSpanPx = Math.max(180, Math.max(viewportWidth, viewportHeight) * 0.5);
  const metersPerPxAtZ0 = 156543.03392 * Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const rawZoom = Math.log2((metersPerPxAtZ0 * halfMaxSpanPx) / Math.max(60, radiusMeters));
  const ceilStep = Math.ceil(rawZoom * 20) / 20;
  return Math.max(16.5, Math.min(20.5, Number(ceilStep.toFixed(2))));
}

/**
 * Build a counter-clockwise circular ring of GPS points so Google Maps reliably cuts out
 * an inner visibility hole inside a clockwise outer fog polygon.
 */
export function buildCircleRing(
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
  steps = 64
): Array<{ lat: number; lng: number }> {
  const pts: Array<{ lat: number; lng: number }> = [];
  for (let i = 0; i < steps; i++) {
    // Positive angle: East -> North -> West -> South (counter-clockwise on map)
    const angle = (i / steps) * Math.PI * 2;
    pts.push(offsetGps(centerLat, centerLng, Math.cos(angle) * radiusMeters, Math.sin(angle) * radiusMeters));
  }
  return pts;
}

function seededCellHash(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export interface WorldStreamNode extends SignalNodeDef {
  lat: number;
  lng: number;
}

const STREAM_CELL_DEG_LAT = 140 / 111320;
const STREAM_KINDS: NodeKind[] = ['bluetooth', 'wifi', 'landmark'];
const STREAM_RESOURCES: ResourceId[] = ['scrapAlloys', 'signalShards', 'opticLenses', 'mapInk'];
const STREAM_NAMES: Record<NodeKind, string[]> = {
  bluetooth: ['Wayward Runestone', 'Relay Cairn', 'Beacon Monolith', 'Field Stone'],
  wifi: ['Timber Belfry', 'Crossroad Lantern', 'Signal Post', 'Watch Bell'],
  landmark: ['Sunwell Shrine', 'Brass Sundial', 'Atlas Obelisk', 'Harbor Spire'],
};

/**
 * Deterministic procedural nodes streamed around ANY (lat, lng) on Earth within radiusMeters.
 * Guarantees consistent shared locations across all clients & server anti-cheat validation.
 */
export function getWorldStreamNodes(
  scene: SceneDef,
  centerLat: number,
  centerLng: number,
  radiusMeters = VIEW_RADIUS_METERS
): WorldStreamNode[] {
  const cosLat = Math.max(0.15, Math.cos((centerLat * Math.PI) / 180));
  const cellDegLng = 140 / (111320 * cosLat);
  const minCy = Math.floor((centerLat - radiusMeters / 111320) / STREAM_CELL_DEG_LAT) - 1;
  const maxCy = Math.floor((centerLat + radiusMeters / 111320) / STREAM_CELL_DEG_LAT) + 1;
  const minCx = Math.floor((centerLng - radiusMeters / (111320 * cosLat)) / cellDegLng) - 1;
  const maxCx = Math.floor((centerLng + radiusMeters / (111320 * cosLat)) / cellDegLng) + 1;

  const result: WorldStreamNode[] = [];

  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const h1 = seededCellHash(cx, cy, 1);
      const h2 = seededCellHash(cx, cy, 2);
      const h3 = seededCellHash(cx, cy, 3);
      const h4 = seededCellHash(cx, cy, 4);

      const lat = Number(((cy + 0.15 + h1 * 0.7) * STREAM_CELL_DEG_LAT).toFixed(6));
      const lng = Number(((cx + 0.15 + h2 * 0.7) * cellDegLng).toFixed(6));

      if (haversineMeters(centerLat, centerLng, lat, lng) > radiusMeters) continue;

      // Skip overlap with authored Harbor Plaza starter district nodes
      const insideStarter = scene.nodes.some((n) => {
        const ng = tileToGps(scene, n.x, n.y);
        return haversineMeters(ng.lat, ng.lng, lat, lng) < 42;
      });
      if (insideStarter) continue;

      const kind = STREAM_KINDS[Math.floor(h3 * STREAM_KINDS.length) % STREAM_KINDS.length];
      const names = STREAM_NAMES[kind];
      const name = names[Math.floor(h4 * names.length) % names.length];
      const tier = (h4 > 0.78 ? 3 : h4 > 0.35 ? 2 : 1) as 1 | 2 | 3;
      const primaryResource = STREAM_RESOURCES[Math.floor(h1 * STREAM_RESOURCES.length) % STREAM_RESOURCES.length];
      const secondaryResource = STREAM_RESOURCES[(Math.floor(h2 * STREAM_RESOURCES.length) + 1) % STREAM_RESOURCES.length];
      const wt = gpsToWorldTile(scene, lat, lng);

      result.push({
        id: `wsn_${cy}_${cx}`,
        name,
        kind,
        x: Number(wt.x.toFixed(2)),
        y: Number(wt.y.toFixed(2)),
        lat,
        lng,
        tier,
        baseCooldownSec: tier === 3 ? 35 : tier === 2 ? 25 : 18,
        baseYield: tier === 3 ? 3 : tier === 2 ? 2 : 1,
        primaryResource,
        secondaryResource,
        description: `World landmark streamed within ${VIEW_RADIUS_METERS}m horizon.`,
      });
    }
  }

  return result;
}

/**
 * Determine hazard cycle phase at a given timestamp.
 */
export function getHazardPhase(
  hazard: HazardDef,
  nowSec: number,
  disabled: boolean
): 'disabled' | 'idle' | 'warning' | 'active' {
  if (disabled) return 'disabled';
  const t = (((nowSec + hazard.phaseOffsetSec) % hazard.cycleSec) + hazard.cycleSec) % hazard.cycleSec;
  const idleEnd = Math.max(0.5, hazard.cycleSec - hazard.warnSec - hazard.activeSec);
  if (t < idleEnd) return 'idle';
  if (t < idleEnd + hazard.warnSec) return 'warning';
  return 'active';
}

/**
 * Evaluate patrolling enemy position smoothly along its closed waypoint loop.
 */
export function getEnemyPosition(
  waypoints: Array<{ x: number; y: number }>,
  speed: number,
  nowSec: number
): { x: number; y: number; dx: number; dy: number } {
  if (waypoints.length === 0) return { x: 0, y: 0, dx: 0, dy: 0 };
  if (waypoints.length === 1) return { x: waypoints[0].x, y: waypoints[0].y, dx: 0, dy: 0 };

  const segments: Array<{ ax: number; ay: number; bx: number; by: number; len: number }> = [];
  let totalLen = 0;
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, len });
    totalLen += len;
  }

  let dist = (nowSec * speed) % totalLen;
  for (const seg of segments) {
    if (dist <= seg.len || seg === segments[segments.length - 1]) {
      const t = seg.len > 0 ? Math.min(1, dist / seg.len) : 0;
      return {
        x: seg.ax + (seg.bx - seg.ax) * t,
        y: seg.ay + (seg.by - seg.ay) * t,
        dx: seg.bx - seg.ax,
        dy: seg.by - seg.ay,
      };
    }
    dist -= seg.len;
  }
  return { x: waypoints[0].x, y: waypoints[0].y, dx: 0, dy: 0 };
}

/**
 * Find the nearest walkable tile (checking radius 0..maxRadius) so clicks or GPS logins
 * on rooftops/water route cleanly to the adjacent street or pier edge.
 */
export function findNearestWalkableTile(
  scene: SceneDef,
  tx: number,
  ty: number,
  unlockedTiles: Set<string>,
  maxRadius = 2
): { x: number; y: number } | null {
  const isOpen = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= scene.gridSize || y >= scene.gridSize) return false;
    const t = scene.tiles[y * scene.gridSize + x];
    return Boolean(t && (t.walkable || unlockedTiles.has(tileKey(x, y))));
  };
  const cx = Math.max(0, Math.min(scene.gridSize - 1, Math.round(tx)));
  const cy = Math.max(0, Math.min(scene.gridSize - 1, Math.round(ty)));
  if (isOpen(cx, cy)) return { x: cx, y: cy };
  for (let r = 1; r <= maxRadius; r++) {
    let best: { x: number; y: number; d: number } | null = null;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (isOpen(nx, ny)) {
          const d = Math.hypot(dx, dy);
          if (!best || d < best.d) best = { x: nx, y: ny, d };
        }
      }
    }
    if (best) return { x: best.x, y: best.y };
  }
  return null;
}

/**
 * Simple A* grid pathfinder over walkable tiles (supports unlocked secret doors).
 */
export function findPath(
  scene: SceneDef,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  unlockedTiles: Set<string>
): Array<{ x: number; y: number }> {
  const sx = Math.max(0, Math.min(scene.gridSize - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(scene.gridSize - 1, Math.round(startY)));
  const gx = Math.max(0, Math.min(scene.gridSize - 1, Math.round(goalX)));
  const gy = Math.max(0, Math.min(scene.gridSize - 1, Math.round(goalY)));

  if (sx === gx && sy === gy) return [];

  const isWalkable = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= scene.gridSize || y >= scene.gridSize) return false;
    const t = scene.tiles[y * scene.gridSize + x];
    if (!t) return false;
    if (t.walkable) return true;
    return unlockedTiles.has(tileKey(x, y));
  };

  if (!isWalkable(gx, gy)) return [];

  const open: Array<{ x: number; y: number; g: number; f: number }> = [
    { x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) },
  ];
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[tileKey(sx, sy), 0]]);
  const closed = new Set<string>();

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift()!;
    const cKey = tileKey(current.x, current.y);
    if (current.x === gx && current.y === gy) {
      const path: Array<{ x: number; y: number }> = [];
      let cursor: string | undefined = cKey;
      while (cursor && cursor !== tileKey(sx, sy)) {
        const [px, py] = cursor.split(',').map(Number);
        path.push({ x: px, y: py });
        cursor = cameFrom.get(cursor);
      }
      return path.reverse();
    }

    closed.add(cKey);

    for (const [dx, dy] of dirs) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      const nKey = tileKey(nx, ny);
      if (closed.has(nKey) || !isWalkable(nx, ny)) continue;
      const tentativeG = current.g + 1;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nKey, cKey);
        gScore.set(nKey, tentativeG);
        const h = Math.abs(gx - nx) + Math.abs(gy - ny);
        const existing = open.find((o) => o.x === nx && o.y === ny);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }

  return [];
}

/**
 * Reveal tiles inside a circular radius around (cx, cy).
 */
export function computeNewlyRevealedTiles(
  gridSize: number,
  cx: number,
  cy: number,
  radius: number,
  existing: Set<string>
): string[] {
  const added: string[] = [];
  const rCeil = Math.ceil(radius);
  const r2 = radius * radius;
  for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
      const tx = Math.round(cx) + dx;
      const ty = Math.round(cy) + dy;
      if (tx < 0 || ty < 0 || tx >= gridSize || ty >= gridSize) continue;
      if (dx * dx + dy * dy <= r2) {
        const key = tileKey(tx, ty);
        if (!existing.has(key)) {
          added.push(key);
        }
      }
    }
  }
  return added;
}

/**
 * Unified quest progress evaluator shared across server claim validation, HUD, and Quests drawer.
 */
export function getQuestProgress(
  questId: string,
  player: Pick<
    PlayerState,
    'totalGathers' | 'revealedTiles' | 'activatedLevers' | 'totalSignalsLogged' | 'totalEnemiesCleared' | 'reputation'
  >,
  totalTiles: number
): number {
  const revealedPct = totalTiles > 0 ? Math.round((player.revealedTiles.length / totalTiles) * 100) : 0;
  switch (questId) {
    case 'q_main_gather':
    case 'q_side_outer_gather':
      return player.totalGathers;
    case 'q_side_fog':
      return revealedPct;
    case 'q_side_secret':
      return player.activatedLevers.includes('lever_pier_valve') ? 1 : 0;
    case 'q_main_east_vault':
      return player.activatedLevers.includes('lever_east_lock') ? 1 : 0;
    case 'q_side_signal':
      return player.totalSignalsLogged;
    case 'q_side_enemies':
      return player.totalEnemiesCleared;
    case 'q_side_reputation':
      return player.reputation;
    default:
      return 0;
  }
}

