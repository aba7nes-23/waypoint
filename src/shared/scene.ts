import type { BiomeId, SceneDef, SurfaceType, TileDef } from './types.ts';

function createHarborPlazaScene(): SceneDef {
  const gridSize = 14;
  const tiles: TileDef[] = [];

  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      let surface: SurfaceType = 'sidewalk';
      let walkable = true;
      let biomeZone: BiomeId = 'city';
      let elevation = 0;
      let building: TileDef['building'];
      let tree = false;
      let lamp = false;
      let fountain = false;

      // Harbor waterfront along southern edge (y = 12..13)
      if (y === 13 || (y === 12 && x >= 1 && x <= 12 && x !== 6 && x !== 7)) {
        surface = 'water';
        walkable = false;
        elevation = -0.35;
      } else if (y === 12 && (x === 6 || x === 7)) {
        // Wooden/stone pier deck
        surface = 'dock';
        walkable = true;
        biomeZone = 'desert';
      } else if (y === 11) {
        // Sandy coastal promenade
        surface = x >= 2 && x <= 5 ? 'sand' : 'dock';
        walkable = true;
        biomeZone = 'desert';
      }

      // Main arterial city roads forming a clean cross
      if (y === 6 || y === 7 || x === 6 || x === 7) {
        if (y < 12) {
          surface = 'road';
          walkable = true;
        }
      }

      // Central Harbor Plaza square
      if (x >= 5 && x <= 8 && y >= 5 && y <= 8) {
        surface = 'plaza';
        walkable = true;
      }

      // Center fountain centerpiece
      if (x === 6 && y === 6) {
        fountain = true;
        walkable = false;
      }

      // Northwest Botanical Conservatory Park (micro jungle biome!)
      if (x >= 1 && x <= 4 && y >= 1 && y <= 4) {
        surface = 'park';
        biomeZone = 'jungle';
        if ((x === 1 && y === 1) || (x === 4 && y === 1) || (x === 1 && y === 4)) {
          tree = true;
          walkable = false;
        }
      }

      // Northeast Tech Beacon Deck (micro space/orbital aesthetic!)
      if (x >= 9 && x <= 12 && y >= 1 && y <= 4) {
        surface = 'deck';
        biomeZone = 'space';
      }

      // Southwest Secret Vault Room (revealed by flipping the Pier Lever!)
      if (x === 1 && y === 9) {
        surface = 'secret';
        walkable = true;
      }
      if (x === 2 && y === 9) {
        surface = 'building';
        walkable = false;
        building = {
          height: 24,
          roofColor: '#7C6F64',
          leftColor: '#9C8E7D',
          rightColor: '#B8AA98',
          label: 'Vault Gate',
          isSecretDoor: true,
        };
      }

      // Sunlit medieval stone cottages, guildhall, keep, and terracotta-roofed market buildings
      const buildingSpecs: Record<string, TileDef['building']> = {
        '0,0': { height: 40, roofColor: '#B55B45', leftColor: '#C9B89C', rightColor: '#DECFAF', spriteSlot: 'bldg_nw_1' },
        '2,0': { height: 32, roofColor: '#C46F4B', leftColor: '#CBBBA0', rightColor: '#E1D4BB', spriteSlot: 'bldg_nw_2' },
        '5,0': { height: 54, roofColor: '#4E6B7E', leftColor: '#BFB3A2', rightColor: '#D6CCBD', hasAntenna: true, label: 'Guild Keep' },
        '8,0': { height: 36, roofColor: '#B85F47', leftColor: '#CCBFA7', rightColor: '#E2D6C0' },
        '10,0': { height: 48, roofColor: '#4C6475', leftColor: '#B8B0A3', rightColor: '#D0C8BA', hasAntenna: true, label: 'Watchtower' },
        '12,0': { height: 34, roofColor: '#C26C48', leftColor: '#CEBFAA', rightColor: '#E4D8C4' },
        '0,3': { height: 28, roofColor: '#B9644A', leftColor: '#C8B99E', rightColor: '#DED0B7' },
        '13,3': { height: 42, roofColor: '#526B7C', leftColor: '#B9AEA0', rightColor: '#CFC5B7', hasAntenna: true },
        '1,8': { height: 30, roofColor: '#C16B4A', leftColor: '#C9B99F', rightColor: '#E0D3BC' },
        '0,9': { height: 34, roofColor: '#A85643', leftColor: '#C3B49C', rightColor: '#D9CCB5' },
        '0,10': { height: 28, roofColor: '#BF694A', leftColor: '#CCBFA8', rightColor: '#E2D7C2' },
        '3,9': { height: 28, roofColor: '#5B6F5A', leftColor: '#C5BBA8', rightColor: '#DCD2C0', label: 'Archive' },
        '10,9': { height: 42, roofColor: '#B35942', leftColor: '#C9BAA0', rightColor: '#DFD2BA', hasAntenna: true, label: 'Market Hall' },
        '11,9': { height: 32, roofColor: '#C9754D', leftColor: '#CBBCA4', rightColor: '#E1D4BE' },
        '13,8': { height: 30, roofColor: '#AD5A46', leftColor: '#C4B59D', rightColor: '#DACCB5' },
      };

      const spec = buildingSpecs[`${x},${y}`];
      if (spec) {
        surface = 'building';
        walkable = false;
        building = spec;
      }

      // Wrought-iron summer lantern braziers lining the central square
      if ((x === 5 && y === 4) || (x === 8 && y === 4) || (x === 5 && y === 9) || (x === 8 && y === 9)) {
        lamp = true;
      }

      tiles.push({
        x,
        y,
        surface,
        walkable,
        biomeZone,
        elevation,
        building,
        tree,
        lamp,
        fountain,
      });
    }
  }

  return {
    id: 'harbor-plaza',
    name: 'Oakhaven Harbor',
    subtitle: 'Sunlit Medieval Market Town',
    biome: 'city',
    gridSize,
    originLat: 37.7955,
    originLng: -122.3937,
    metersPerTile: 14,
    spawn: { x: 7, y: 7 },
    tiles,
    nodes: [
      {
        id: 'node_bt_kiosk',
        name: 'Market Runestone',
        kind: 'bluetooth',
        x: 8,
        y: 6,
        tier: 1,
        baseCooldownSec: 16,
        baseYield: 3,
        primaryResource: 'signalShards',
        secondaryResource: 'scrapAlloys',
        description: 'Short-range cobalt runestone beacon beside the square.',
      },
      {
        id: 'node_wifi_cafe',
        name: 'Tavern Belfry',
        kind: 'wifi',
        x: 4,
        y: 6,
        tier: 1,
        baseCooldownSec: 18,
        baseYield: 3,
        primaryResource: 'opticLenses',
        secondaryResource: 'mapInk',
        description: 'Warm teal chime relay perched near the tavern lane.',
      },
      {
        id: 'node_landmark_fountain',
        name: 'Royal Sunwell',
        kind: 'landmark',
        x: 7,
        y: 5,
        tier: 2,
        baseCooldownSec: 26,
        baseYield: 4,
        primaryResource: 'mapInk',
        secondaryResource: 'signalShards',
        description: 'Gilded sundial marker synced to the daylight hours.',
      },
      {
        id: 'node_bt_grove',
        name: 'Orchard Waystone',
        kind: 'bluetooth',
        x: 2,
        y: 3,
        tier: 2,
        baseCooldownSec: 22,
        baseYield: 4,
        primaryResource: 'mapInk',
        secondaryResource: 'opticLenses',
        description: 'Mossy waystone hidden among the sunlit summer oaks.',
      },
      {
        id: 'node_wifi_deck',
        name: 'Citadel Spire',
        kind: 'wifi',
        x: 11,
        y: 2,
        tier: 3,
        baseCooldownSec: 30,
        baseYield: 5,
        primaryResource: 'signalShards',
        secondaryResource: 'opticLenses',
        description: 'High stone watch-terrace relay sweeping the coast.',
      },
      {
        id: 'node_bt_pier',
        name: 'Harbor Wharf Bell',
        kind: 'bluetooth',
        x: 6,
        y: 12,
        tier: 2,
        baseCooldownSec: 24,
        baseYield: 4,
        primaryResource: 'scrapAlloys',
        secondaryResource: 'signalShards',
        description: 'Brass mooring beacon overlooking the sparkling bay.',
      },
      {
        id: 'node_wifi_exchange',
        name: 'Guild Hall Loom',
        kind: 'wifi',
        x: 10,
        y: 8,
        tier: 2,
        baseCooldownSec: 22,
        baseYield: 4,
        primaryResource: 'scrapAlloys',
        secondaryResource: 'opticLenses',
        description: 'Lively merchant bell-relay outside the Market Hall.',
      },
      {
        id: 'node_secret_vault',
        name: 'Relic Vault Chest',
        kind: 'landmark',
        x: 1,
        y: 9,
        tier: 3,
        baseCooldownSec: 45,
        baseYield: 7,
        primaryResource: 'opticLenses',
        secondaryResource: 'mapInk',
        description: 'Hidden stone vault behind the west gate. Pull the Wharf Lever to open.',
        secretOnly: true,
      },
    ],
    hazards: [
      {
        id: 'haz_steam_west',
        name: 'Forge Vent',
        kind: 'steam_vent',
        x: 4,
        y: 9,
        cycleSec: 8,
        warnSec: 2.0,
        activeSec: 2.2,
        phaseOffsetSec: 0,
        damage: 14,
        disabledByLeverId: 'lever_pier_valve',
      },
      {
        id: 'haz_pulse_east',
        name: 'Flame Grate',
        kind: 'pulse_grate',
        x: 10,
        y: 4,
        cycleSec: 9,
        warnSec: 2.2,
        activeSec: 2.2,
        phaseOffsetSec: 3,
        damage: 16,
      },
      {
        id: 'haz_shock_south',
        name: 'Rune Brazier',
        kind: 'shock_pylon',
        x: 8,
        y: 10,
        cycleSec: 10,
        warnSec: 2.4,
        activeSec: 2.0,
        phaseOffsetSec: 5.5,
        damage: 18,
        disabledByLeverId: 'lever_pier_valve',
      },
    ],
    levers: [
      {
        id: 'lever_pier_valve',
        name: 'Wharf Gate Lever',
        x: 7,
        y: 11,
        description: 'Quenches the Forge Vent and Rune Brazier, and unseals the Relic Vault Gate.',
        unlocksSecretTiles: [{ x: 2, y: 9 }],
        disablesHazardIds: ['haz_steam_west', 'haz_shock_south'],
      },
    ],
    npcs: [
      {
        id: 'npc_mira',
        name: 'Mira',
        role: 'guide',
        x: 6,
        y: 5,
        title: 'Town Chronicler',
        accent: '#0F766E',
        lines: [
          'Welcome to Oakhaven Harbor! Stroll the sunlit cobblestones to lift the fog from your parchment map.',
          'Head down the timber wharf and pull the Gate Lever to calm the forge vents and unseal the west Relic Vault.',
          'Keep an eye on glowing warning rings around vents and braziers before crossing.',
        ],
      },
      {
        id: 'npc_orin',
        name: 'Orin',
        role: 'trader',
        x: 8,
        y: 8,
        title: 'Guild Smith',
        accent: '#B45309',
        lines: [
          'Bring me iron scrap, runestone shards, lenses, and ink to forge field vests, potions, and the Blink Tether.',
          'Earn Trusted Reputation (250) around town for a 10% guild crafting discount.',
        ],
      },
      {
        id: 'npc_cass',
        name: 'Cass',
        role: 'neutral',
        x: 5,
        y: 8,
        title: 'Harbor Bailiff',
        accent: '#475569',
        lines: [
          'I keep neutral ledger counts of Oakhaven reputation and realm travelers.',
          'Reach Regular Reputation (100) to claim your chestnut Harbor Steed mount for swift travel.',
          'Switch realms in Social anytime for a calm solo stroll or an active signal rush.',
        ],
      },
    ],
    enemies: [
      {
        id: 'enemy_drone_deck',
        name: 'Clockwork Sentinel',
        kind: 'patrol_drone',
        waypoints: [
          { x: 9, y: 2 },
          { x: 12, y: 2 },
          { x: 12, y: 5 },
          { x: 9, y: 5 },
        ],
        speed: 1.15,
        damage: 15,
        rewardGold: 18,
        rewardXp: 35,
        alertRadius: 1.8,
        respawnSec: 28,
      },
      {
        id: 'enemy_wisp_park',
        name: 'Meadow Wisp',
        kind: 'arc_wisp',
        waypoints: [
          { x: 2, y: 2 },
          { x: 4, y: 2 },
          { x: 4, y: 4 },
          { x: 2, y: 4 },
        ],
        speed: 0.95,
        damage: 12,
        rewardGold: 14,
        rewardXp: 28,
        alertRadius: 1.6,
        respawnSec: 25,
      },
    ],
    pickups: [
      { id: 'pk_gold_plaza', name: 'Lost Coin Pouch', x: 5, y: 5, kind: 'gold', amount: 25 },
      { id: 'pk_potion_park', name: 'Field Tonic', x: 3, y: 1, kind: 'potion', amount: 1 },
      { id: 'pk_magnet_road', name: 'Copper Magnet', x: 11, y: 6, kind: 'magnet', amount: 1 },
      { id: 'pk_speed_sand', name: 'Breeze Vial', x: 3, y: 11, kind: 'speed', amount: 1 },
      { id: 'pk_shield_deck', name: 'Shield Cell', x: 12, y: 1, kind: 'shield', amount: 1 },
      { id: 'pk_key_vault', name: 'Gold Reserve', x: 1, y: 10, kind: 'gold', amount: 65, secretOnly: true },
    ],
    quests: [
      {
        id: 'q_main_gather',
        title: 'Chart & Gather Harbor Plaza',
        kind: 'primary',
        description: 'Gather from 5 signal nodes to calibrate the starter district.',
        target: 5,
        rewardXp: 120,
        rewardGold: 55,
      },
      {
        id: 'q_side_fog',
        title: 'Reveal 70% of the District',
        kind: 'side',
        description: 'Explore streets, park, deck, and pier to clear the fog-of-war.',
        target: 70,
        rewardXp: 90,
        rewardGold: 45,
        rewardItem: { id: 'speedBoost', qty: 1 },
      },
      {
        id: 'q_side_secret',
        title: 'Unseal the Secret Archive',
        kind: 'side',
        description: 'Flip the Pier Control Lever to open the west Vault Gate.',
        target: 1,
        rewardXp: 110,
        rewardGold: 60,
        rewardItem: { id: 'relayKey', qty: 1 },
      },
      {
        id: 'q_side_signal',
        title: 'Log 2 Signal Scans',
        kind: 'side',
        description: 'Record Bluetooth or Wi-Fi activity to train the density model.',
        target: 2,
        rewardXp: 75,
        rewardGold: 35,
        rewardItem: { id: 'signalMagnet', qty: 1 },
      },
    ],
  };
}

export const SCENE_REGISTRY: Record<string, SceneDef> = {
  'harbor-plaza': createHarborPlazaScene(),
};

export const DEFAULT_SCENE_ID = 'harbor-plaza';

export function getSceneById(id: string): SceneDef {
  return SCENE_REGISTRY[id] ?? SCENE_REGISTRY[DEFAULT_SCENE_ID];
}
