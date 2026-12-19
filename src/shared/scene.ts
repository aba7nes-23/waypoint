import type { BiomeId, SceneDef, SurfaceType, TileDef } from './types.ts';

function createHarborPlazaScene(): SceneDef {
  // Expanded 20x20 grid (400 tiles — >2x the original 14x14 / 196 tiles)
  const gridSize = 20;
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

      // Harbor waterfront along southern edge (y = 18..19) plus outer pier channels
      if (y === 19 || (y === 18 && x !== 6 && x !== 7 && x !== 15 && x !== 16)) {
        surface = 'water';
        walkable = false;
        elevation = -0.35;
      } else if (y === 18 && (x === 6 || x === 7 || x === 15 || x === 16)) {
        // Wooden/stone ferry piers extending into the bay
        surface = 'dock';
        walkable = true;
        biomeZone = 'desert';
      } else if (y === 17) {
        // Broad coastal promenade & sandy cove
        surface = x >= 2 && x <= 5 ? 'sand' : x >= 11 && x <= 14 ? 'sand' : 'dock';
        walkable = true;
        biomeZone = 'desert';
      }

      // Inner Harbor waterfront canal strip (original pier at y=12 stays walkable bridge + pier deck)
      if (y === 12 && (x === 6 || x === 7 || x === 15 || x === 16)) {
        surface = 'dock';
        walkable = true;
        biomeZone = 'desert';
      } else if (y === 11) {
        surface = x >= 2 && x <= 5 ? 'sand' : 'dock';
        walkable = true;
        biomeZone = 'desert';
      }

      // Main arterial city streets (classic cross + expanded east/south avenues)
      if (y === 6 || y === 7 || x === 6 || x === 7 || y === 14 || x === 15 || x === 16) {
        if (y < 18) {
          surface = 'road';
          walkable = true;
        }
      }

      // Central Harbor Plaza square
      if (x >= 5 && x <= 8 && y >= 5 && y <= 8) {
        surface = 'plaza';
        walkable = true;
      }

      // East Ferry Plaza square
      if (x >= 14 && x <= 17 && y >= 13 && y <= 15) {
        surface = 'plaza';
        walkable = true;
      }

      // Center fountain centerpiece
      if (x === 6 && y === 6) {
        fountain = true;
        walkable = false;
      }

      // Northwest Botanical Conservatory Park (jungle biome)
      if (x >= 1 && x <= 4 && y >= 1 && y <= 4) {
        surface = 'park';
        biomeZone = 'jungle';
        if ((x === 1 && y === 1) || (x === 4 && y === 1) || (x === 1 && y === 4)) {
          tree = true;
          walkable = false;
        }
      }

      // Expanded South-West Redwood & Meadow Grove (jungle biome)
      if (x >= 1 && x <= 4 && y >= 13 && y <= 16) {
        surface = 'park';
        biomeZone = 'jungle';
        if ((x === 1 && y === 13) || (x === 4 && y === 16)) {
          tree = true;
          walkable = false;
        }
      }

      // Northeast Tech Beacon Deck (orbital/space biome)
      if (x >= 9 && x <= 12 && y >= 1 && y <= 4) {
        surface = 'deck';
        biomeZone = 'space';
      }

      // Expanded Far-East Observatory Terrace (orbital/space biome)
      if (x >= 15 && x <= 18 && y >= 1 && y <= 5) {
        surface = 'deck';
        biomeZone = 'space';
      }

      // Southwest Secret Vault Room (revealed by flipping lever_pier_valve!)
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

      // East Ferry Secret Vault Room (revealed by flipping lever_east_lock!)
      if (x === 18 && y === 14) {
        surface = 'secret';
        walkable = true;
      }
      if (x === 17 && y === 14) {
        surface = 'building';
        walkable = false;
        building = {
          height: 24,
          roofColor: '#5B6470',
          leftColor: '#8B95A1',
          rightColor: '#AAB2BC',
          label: 'East Vault Gate',
          isSecretDoor: true,
        };
      }

      // District landmarks & buildings across the 20x20 grid
      const buildingSpecs: Record<string, TileDef['building']> = {
        '0,0': { height: 40, roofColor: '#B55B45', leftColor: '#C9B89C', rightColor: '#DECFAF', spriteSlot: 'bldg_nw_1' },
        '2,0': { height: 32, roofColor: '#C46F4B', leftColor: '#CBBBA0', rightColor: '#E1D4BB', spriteSlot: 'bldg_nw_2' },
        '5,0': { height: 54, roofColor: '#4E6B7E', leftColor: '#BFB3A2', rightColor: '#D6CCBD', hasAntenna: true, label: 'Guild Keep' },
        '8,0': { height: 36, roofColor: '#B85F47', leftColor: '#CCBFA7', rightColor: '#E2D6C0' },
        '10,0': { height: 48, roofColor: '#4C6475', leftColor: '#B8B0A3', rightColor: '#D0C8BA', hasAntenna: true, label: 'Watchtower' },
        '12,0': { height: 34, roofColor: '#C26C48', leftColor: '#CEBFAA', rightColor: '#E4D8C4' },
        '16,0': { height: 50, roofColor: '#3E5B74', leftColor: '#B2BBC4', rightColor: '#CDD5DE', hasAntenna: true, label: 'Observatory' },
        '19,0': { height: 38, roofColor: '#B55B45', leftColor: '#C9B89C', rightColor: '#DECFAF' },
        '0,3': { height: 28, roofColor: '#B9644A', leftColor: '#C8B99E', rightColor: '#DED0B7' },
        '13,3': { height: 42, roofColor: '#526B7C', leftColor: '#B9AEA0', rightColor: '#CFC5B7', hasAntenna: true },
        '19,4': { height: 40, roofColor: '#4C6475', leftColor: '#B8B0A3', rightColor: '#D0C8BA', hasAntenna: true },
        '1,8': { height: 30, roofColor: '#C16B4A', leftColor: '#C9B99F', rightColor: '#E0D3BC' },
        '0,9': { height: 34, roofColor: '#A85643', leftColor: '#C3B49C', rightColor: '#D9CCB5' },
        '0,10': { height: 28, roofColor: '#BF694A', leftColor: '#CCBFA8', rightColor: '#E2D7C2' },
        '3,9': { height: 28, roofColor: '#5B6F5A', leftColor: '#C5BBA8', rightColor: '#DCD2C0', label: 'Archive' },
        '10,9': { height: 42, roofColor: '#B35942', leftColor: '#C9BAA0', rightColor: '#DFD2BA', hasAntenna: true, label: 'Market Hall' },
        '11,9': { height: 32, roofColor: '#C9754D', leftColor: '#CBBCA4', rightColor: '#E1D4BE' },
        '13,8': { height: 30, roofColor: '#AD5A46', leftColor: '#C4B59D', rightColor: '#DACCB5' },
        '19,9': { height: 36, roofColor: '#B85F47', leftColor: '#CCBFA7', rightColor: '#E2D6C0', label: 'Custom House' },
        '19,13': { height: 34, roofColor: '#4E6B7E', leftColor: '#BFB3A2', rightColor: '#D6CCBD', label: 'Ferry Depot' },
        '19,15': { height: 32, roofColor: '#C26C48', leftColor: '#CEBFAA', rightColor: '#E4D8C4' },
        '0,14': { height: 32, roofColor: '#5B6F5A', leftColor: '#C5BBA8', rightColor: '#DCD2C0', label: 'Lodge' },
        '9,15': { height: 30, roofColor: '#B9644A', leftColor: '#C8B99E', rightColor: '#DED0B7', label: 'Chandler' },
      };

      const spec = buildingSpecs[`${x},${y}`];
      if (spec) {
        surface = 'building';
        walkable = false;
        building = spec;
      }

      if (
        (x === 5 && y === 4) ||
        (x === 8 && y === 4) ||
        (x === 5 && y === 9) ||
        (x === 8 && y === 9) ||
        (x === 14 && y === 12) ||
        (x === 17 && y === 16)
      ) {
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
    subtitle: 'Expanded Satellite Waterfront District (20×20)',
    biome: 'city',
    gridSize,
    // San Francisco Embarcadero Waterfront coordinates for crisp satellite imagery
    originLat: 37.7955,
    originLng: -122.3937,
    metersPerTile: 18,
    spawn: { x: 7, y: 7 },
    tiles,
    nodes: [
      // --- Original 8 Signal Nodes (IDs preserved for full save compatibility) ---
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
        description: 'Gilded sundial marker synced to daylight hours.',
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
        description: 'Mossy waystone hidden among the sunlit oaks.',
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
        secretLeverId: 'lever_pier_valve',
      },
      // --- 8 New Expanded Outer-District Nodes (+100% world content) ---
      {
        id: 'node_wifi_observatory',
        name: 'Observatory Dish',
        kind: 'wifi',
        x: 17,
        y: 2,
        tier: 3,
        baseCooldownSec: 28,
        baseYield: 6,
        primaryResource: 'opticLenses',
        secondaryResource: 'signalShards',
        description: 'Long-range orbital relay perched on the far-east terrace.',
      },
      {
        id: 'node_bt_north_quay',
        name: 'North Quay Cairn',
        kind: 'bluetooth',
        x: 15,
        y: 6,
        tier: 2,
        baseCooldownSec: 20,
        baseYield: 5,
        primaryResource: 'signalShards',
        secondaryResource: 'mapInk',
        description: 'Coastal stone cairn buzzing with commuter beacon echoes.',
      },
      {
        id: 'node_landmark_promenade',
        name: 'Compass Obelisk',
        kind: 'landmark',
        x: 15,
        y: 11,
        tier: 3,
        baseCooldownSec: 32,
        baseYield: 6,
        primaryResource: 'mapInk',
        secondaryResource: 'scrapAlloys',
        description: 'Surveyor obelisk anchoring the eastern promenade.',
      },
      {
        id: 'node_bt_ferry_tip',
        name: 'Ferry Berth Horn',
        kind: 'bluetooth',
        x: 16,
        y: 18,
        tier: 2,
        baseCooldownSec: 24,
        baseYield: 5,
        primaryResource: 'scrapAlloys',
        secondaryResource: 'signalShards',
        description: 'Outer bay mooring beacon at the tip of the east pier.',
      },
      {
        id: 'node_wifi_south_pier',
        name: 'South Pier Lantern',
        kind: 'wifi',
        x: 7,
        y: 18,
        tier: 2,
        baseCooldownSec: 24,
        baseYield: 5,
        primaryResource: 'opticLenses',
        secondaryResource: 'scrapAlloys',
        description: 'Deep-water signal lamp scanning passing harbor vessels.',
      },
      {
        id: 'node_bt_redwood',
        name: 'Redwood Totem',
        kind: 'bluetooth',
        x: 3,
        y: 14,
        tier: 2,
        baseCooldownSec: 22,
        baseYield: 5,
        primaryResource: 'mapInk',
        secondaryResource: 'opticLenses',
        description: 'Carved grove marker nestled in the southern redwoods.',
      },
      {
        id: 'node_wifi_cove',
        name: 'Breakwater Relay',
        kind: 'wifi',
        x: 12,
        y: 16,
        tier: 3,
        baseCooldownSec: 26,
        baseYield: 6,
        primaryResource: 'scrapAlloys',
        secondaryResource: 'mapInk',
        description: 'Salt-swept signal tower guarding the sandy breakwater.',
      },
      {
        id: 'node_secret_east_vault',
        name: 'East Ferry Coffer',
        kind: 'landmark',
        x: 18,
        y: 14,
        tier: 3,
        baseCooldownSec: 45,
        baseYield: 8,
        primaryResource: 'signalShards',
        secondaryResource: 'opticLenses',
        description: 'Sealed harbor treasury behind the east gate. Flip the Ferry Lock Switch.',
        secretOnly: true,
        secretLeverId: 'lever_east_lock',
      },
    ],
    hazards: [
      // --- Original 3 Hazards ---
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
      // --- 3 New Hazards (+100%) ---
      {
        id: 'haz_steam_east_dock',
        name: 'Boiler Exhaust',
        kind: 'steam_vent',
        x: 15,
        y: 15,
        cycleSec: 8.5,
        warnSec: 2.0,
        activeSec: 2.2,
        phaseOffsetSec: 2.0,
        damage: 16,
        disabledByLeverId: 'lever_east_lock',
      },
      {
        id: 'haz_pulse_observatory',
        name: 'Arc Condenser',
        kind: 'pulse_grate',
        x: 16,
        y: 4,
        cycleSec: 9.5,
        warnSec: 2.2,
        activeSec: 2.2,
        phaseOffsetSec: 4.5,
        damage: 18,
      },
      {
        id: 'haz_shock_breakwater',
        name: 'Surge Pylon',
        kind: 'shock_pylon',
        x: 10,
        y: 14,
        cycleSec: 10.5,
        warnSec: 2.4,
        activeSec: 2.1,
        phaseOffsetSec: 1.5,
        damage: 18,
        disabledByLeverId: 'lever_east_lock',
      },
    ],
    levers: [
      {
        id: 'lever_pier_valve',
        name: 'Wharf Gate Lever',
        x: 7,
        y: 11,
        description: 'Quenches Forge Vent & Rune Brazier, and unseals the west Relic Vault Gate.',
        unlocksSecretTiles: [{ x: 2, y: 9 }],
        disablesHazardIds: ['haz_steam_west', 'haz_shock_south'],
      },
      {
        id: 'lever_east_lock',
        name: 'Ferry Lock Switch',
        x: 16,
        y: 17,
        description: 'Shuts down Boiler Exhaust & Surge Pylon, and opens the East Ferry Vault Gate.',
        unlocksSecretTiles: [{ x: 17, y: 14 }],
        disablesHazardIds: ['haz_steam_east_dock', 'haz_shock_breakwater'],
      },
    ],
    npcs: [
      // --- Original 3 NPCs ---
      {
        id: 'npc_mira',
        name: 'Mira',
        role: 'guide',
        x: 6,
        y: 5,
        title: 'Town Chronicler',
        accent: '#0F766E',
        lines: [
          'Welcome to Oakhaven Harbor on live satellite view! Move across the waterfront to uncover new territory.',
          'Two locked vaults hide along the district: pull the Wharf Gate Lever (south) and Ferry Lock Switch (east).',
          'Watch pulsing warning markers before crossing active vents or arc pylons.',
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
          'Bring me scrap, shards, lenses, and ink to forge vests, potions, magnets, and Blink Tethers.',
          'Reach Trusted Reputation (250) for a permanent 10% crafting discount.',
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
          'I keep ledger records of realms, reputation, and explorers passing through.',
          'Hit Regular Reputation (100) to unlock your Harbor Steed mount for 25% faster travel.',
          'Sign in with Google to see live multiplayer explorers on the satellite map and chat across devices.',
        ],
      },
      // --- 3 New NPCs (+100%) ---
      {
        id: 'npc_tessa',
        name: 'Tessa',
        role: 'guide',
        x: 15,
        y: 7,
        title: 'Signal Scout',
        accent: '#1D4ED8',
        lines: [
          'The expanded east terrace carries stronger orbital echoes — perfect for boosting Signal Tuning.',
          'Check the Observatory Dish to the north when you need Optic Lenses.',
        ],
      },
      {
        id: 'npc_bram',
        name: 'Bram',
        role: 'trader',
        x: 15,
        y: 13,
        title: 'Dockmaster',
        accent: '#B45309',
        lines: [
          'Ferry Lock Switch is right down on the east promenade — flip it to open the Ferry Coffer.',
          'Stop by my trade bench anytime to combine resources into Blink Tethers or Field Bundles.',
        ],
      },
      {
        id: 'npc_lyra',
        name: 'Lyra',
        role: 'neutral',
        x: 3,
        y: 15,
        title: 'Grove Archivist',
        accent: '#047857',
        lines: [
          'Few travelers venture into the south redwoods — you can chart massive fog-of-war XP down here.',
          'Watch out for the Tide Phantom circling the breakwater cove.',
        ],
      },
    ],
    enemies: [
      // --- Original 2 Patrols ---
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
      // --- 2 New Patrols (+100%) ---
      {
        id: 'enemy_automaton_east',
        name: 'Harbor Automaton',
        kind: 'patrol_drone',
        waypoints: [
          { x: 16, y: 1 },
          { x: 18, y: 1 },
          { x: 18, y: 5 },
          { x: 16, y: 5 },
        ],
        speed: 1.25,
        damage: 18,
        rewardGold: 26,
        rewardXp: 48,
        alertRadius: 1.9,
        respawnSec: 32,
      },
      {
        id: 'enemy_phantom_cove',
        name: 'Tide Phantom',
        kind: 'arc_wisp',
        waypoints: [
          { x: 9, y: 16 },
          { x: 13, y: 16 },
          { x: 13, y: 17 },
          { x: 9, y: 17 },
        ],
        speed: 1.1,
        damage: 16,
        rewardGold: 22,
        rewardXp: 42,
        alertRadius: 1.8,
        respawnSec: 30,
      },
    ],
    pickups: [
      // --- Original 6 Pickups ---
      { id: 'pk_gold_plaza', name: 'Lost Coin Pouch', x: 5, y: 5, kind: 'gold', amount: 25 },
      { id: 'pk_potion_park', name: 'Field Tonic', x: 3, y: 1, kind: 'potion', amount: 1 },
      { id: 'pk_magnet_road', name: 'Copper Magnet', x: 11, y: 6, kind: 'magnet', amount: 1 },
      { id: 'pk_speed_sand', name: 'Breeze Vial', x: 3, y: 11, kind: 'speed', amount: 1 },
      { id: 'pk_shield_deck', name: 'Shield Cell', x: 12, y: 1, kind: 'shield', amount: 1 },
      { id: 'pk_key_vault', name: 'Gold Reserve', x: 1, y: 10, kind: 'gold', amount: 65, secretOnly: true, secretLeverId: 'lever_pier_valve' },
      // --- 6 New Pickups (+100%) ---
      { id: 'pk_gold_east_plaza', name: 'Ferry Fare Chest', x: 14, y: 14, kind: 'gold', amount: 40 },
      { id: 'pk_potion_redwood', name: 'Grove Elixir', x: 2, y: 16, kind: 'potion', amount: 1 },
      { id: 'pk_key_obs', name: 'Spare Relay Key', x: 18, y: 3, kind: 'key', amount: 1 },
      { id: 'pk_speed_south_pier', name: 'Tailwind Draught', x: 6, y: 17, kind: 'speed', amount: 1 },
      { id: 'pk_magnet_cove', name: 'Harbor Coil', x: 13, y: 14, kind: 'magnet', amount: 1 },
      { id: 'pk_gold_east_vault', name: 'Harbor Sovereign Cache', x: 18, y: 15, kind: 'gold', amount: 95, secretOnly: true, secretLeverId: 'lever_east_lock' },
    ],
    quests: [
      // --- Original 4 Quests ---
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
        description: 'Explore streets, groves, docks, and piers to lift the fog-of-war.',
        target: 70,
        rewardXp: 90,
        rewardGold: 45,
        rewardItem: { id: 'speedBoost', qty: 1 },
      },
      {
        id: 'q_side_secret',
        title: 'Unseal the West Relic Vault',
        kind: 'side',
        description: 'Flip the Wharf Gate Lever to open the west Vault Gate.',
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
      // --- 4 New Expansion Quests (+100%) ---
      {
        id: 'q_main_east_vault',
        title: 'Unseal the East Ferry Vault',
        kind: 'primary',
        description: 'Travel east to the outer pier and flip the Ferry Lock Switch.',
        target: 1,
        rewardXp: 160,
        rewardGold: 90,
        rewardItem: { id: 'blinkTether', qty: 1 },
      },
      {
        id: 'q_side_outer_gather',
        title: 'Harbor Veteran Collector',
        kind: 'side',
        description: 'Complete 15 total signal node gathers across Oakhaven.',
        target: 15,
        rewardXp: 180,
        rewardGold: 110,
        rewardItem: { id: 'phaseShield', qty: 1 },
      },
      {
        id: 'q_side_enemies',
        title: 'Clear 3 Patrol Sentinels',
        kind: 'side',
        description: 'EMP-tag 3 patrolling drones, automatons, or wisps.',
        target: 3,
        rewardXp: 140,
        rewardGold: 85,
        rewardItem: { id: 'healthPotion', qty: 2 },
      },
      {
        id: 'q_side_reputation',
        title: 'Earn Your Harbor Steed',
        kind: 'side',
        description: 'Reach 100 Harbor Reputation to unlock your rideable mount.',
        target: 100,
        rewardXp: 150,
        rewardGold: 100,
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
