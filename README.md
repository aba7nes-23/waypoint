# Waypoint

Cross-platform location- and signal-based idle MMORPG running on a dedicated Express/SSE server with **Google Maps Satellite** view, a crisp pixel-RPG filter, **Google Sign-In + Firebase Firestore** multiplayer, and the expanded 20x20 Harbor Plaza starter district.

## Core Mechanics
- **World-Scale Map & 244m Horizon**: Play anywhere on Earth with GPS or click-to-move. A fog cutout limits visibility and streaming (`wsn_*` nodes and peers) to a **244-meter** radius around the player, with fractional minimum zoom locked to the widest screen edge and the camera strictly centered on the character.
- **Check-in Anchor & Logout Relocation**: Walk freely while logged in; logging out marks your character to relocate to where you next log in.
- **Orientation Rules**: Mobile phones are locked to **portrait** (native lock + rotate-upright guard). PCs, laptops, and tablets default to **landscape**.
- **Isometric Pixel RPG**: Animated character, mount, peer, NPC (Mira & Orin), and enemy sprites with A* pathfinding in Harbor Plaza, fog-of-war mini-map, cycling hazards, secret vault lever, crafting/Blink Tether, timed Signal Sprints, Bluetooth/Wi-Fi density modeling, and offline idle catch-up.
- **Multiplayer & Dedicated Server**: Real-time SSE (`server.ts`) paired with Google Sign-In and Firestore realm presence, chat, and cloud saves (`harbor-standard`, `harbor-quiet`, `harbor-rush`).

## Protecting Existing Mechanics
Before making future changes, read:
- **`AGENTS.md`** — concise non-negotiable rules for future edits.
- **`GAME_MECHANICS_LOCK.md`** — full specification of locked gameplay mechanics, camera/fog math, orientation rules, server/ESM contracts, and Firestore security invariants.

## Scripts
- `npm run dev` — start the dedicated server + Vite dev app (`tsx server.ts`)
- `npm run build` — build the production client bundle
- `npm run lint` — run TypeScript checks (`tsc --noEmit`)
- `npm start` — run the production server (`node server.ts`)

