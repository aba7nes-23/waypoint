# Waypoint — Protected Game Mechanics & Engineering Guardrails

These instructions define the **locked game mechanics, invariants, and technical constraints** for **Waypoint**.
Any future feature, refactor, UI tweak, or balance update **must preserve every rule in this document** unless the user explicitly asks to change that specific rule.

---

## 1. World Scale, 244m Visibility Horizon & Camera Lock
- **Source files**: `src/shared/gameMath.ts`, `src/components/SatelliteWorldMap.tsx`, `server/store.ts`, `server.ts`.
- **Full-world coordinates**: Players can log in and play anywhere on Earth using real GPS coordinates (`lat`, `lng`). Do **not** clamp GPS logins back to San Francisco / Harbor Plaza.
- **Strict 244-meter sight & streaming radius (`VIEW_RADIUS_METERS = 244`)**:
  - Never increase or remove `VIEW_RADIUS_METERS` without explicit user instruction.
  - Procedural worldwide signal nodes (`wsn_*` via `getWorldStreamNodes`) stream deterministically inside the 244m radius and skip overlap within 42m of authored Harbor Plaza nodes.
  - Server-side `getPeersForPlayer` filters visible peers to `<= VIEW_RADIUS_METERS` and includes exact `lat` / `lng`.
  - Server-side `movePlayer` enforces a step distance anti-cheat cap tied to `VIEW_RADIUS_METERS + 30`.
- **Inverted fog cutout polygon**:
  - Outer fog box (`buildOuterFogBox`) must stay **clockwise** around the player (~5.5km local square — **never** a `±180°` world ring that breaks across the antimeridian).
  - Inner cutout hole (`buildCircleRing`) must stay **counter-clockwise** (64 steps) so Google Maps cleanly cuts out the transparent 244m playable circle.
- **Minimum zoom lock**:
  - `computeMinZoomForRadius` must measure against **`Math.max(viewportWidth, viewportHeight) * 0.5`** with fractional zoom enabled (`isFractionalZoomEnabled: true`).
  - Never allow zooming out past `minZoom` (players must never see past their 244m sight radius on any edge of any screen ratio).
- **Centered player camera**:
  - Keep `draggable: false`, `disableDoubleClickZoom: true`, `keyboardShortcuts: false`, and `scrollwheel: true`.
  - Do **not** re-add `gestureHandling="greedy"` on `<GoogleMap>` (conflicts with `draggable: false`).
  - Keep the re-entrancy guarded `forceCenter()` logic inside both `zoom_changed` and `center_changed` listeners so scroll-wheel zoom and inertia never drift the player off dead-center.

---

## 2. Login Check-In Anchor & Logout Relocation
- **Source files**: `src/App.tsx`, `server/store.ts`, `server.ts`, `src/game/apiClient.ts`, `src/components/SettingsModal.tsx`.
- While logged in, players can **walk freely** away from their starting point.
- On **explicit logout** (`POST /api/logout`), the server sets `relocateOnNextLogin = true`.
- On the **next login** (`POST /api/session`), if the player is new, explicitly logged out, or offline for `>= 60s`, relocate them to their new login GPS location (`tryReadLoginGps()` with 3s timeout, falling back to Harbor Plaza `(7, 7)` if GPS is unavailable).
- **Never** call `navigator.geolocation.getCurrentPosition` *before* `signInWithPopup` (triggers browser popup blockers). Always read GPS *after* popup sign-in completes.

---

## 3. Character Movement, A* Pathfinding, Animations & Pixel RPG Style
- **Source files**: `src/components/PixelSprites.tsx`, `src/components/SatelliteWorldMap.tsx`, `src/shared/gameMath.ts`, `src/index.css`.
- Keep A* click-to-move pathfinding (`findPath` + `findNearestWalkableTile`) inside Harbor Plaza and direct smooth world walking outside Harbor Plaza.
- Keep horizontal facing flip (`scaleX(-1)`) on the **outer wrapper `<div>`** in `PixelSprites.tsx` so CSS animation `@keyframes` (`animate-pixel-walk`, `animate-pixel-gallop`, `animate-pixel-bob`, `animate-pixel-trot`, `animate-pixel-float`) never overwrite facing direction.
- Preserve the crisp pixel-RPG satellite tile filter (`.pixel-rpg-filter`) and isometric diamond overlay (`.pixel-iso-overlay`) — apply the CSS filter **only** to Google Maps satellite tile `<img>` elements, never to the player/NPC/UI layers.
- Do **not** put `backdrop-filter` blur over the Google Maps canvas.
- Keep step sound trigger tied to `onStepSound` (no duplicate arrival step sound in `handleMoveCommit`).

---

## 4. Screen Orientation Locking (Mobile Portrait / Desktop & Tablet Landscape)
- **Source files**: `src/game/orientation.ts`, `src/components/OrientationGuard.tsx`, `src/App.tsx`, `src/components/SettingsModal.tsx`.
- **Mobile phones** (classified by UA / `userAgentData.mobile` / coarse pointer + short edge `<= 560px`, *not* width alone so rotating a phone doesn't break detection):
  - Always request native `screen.orientation.lock('portrait-primary' | 'portrait')`.
  - Keep the **non-dismissible** `OrientationGuard` blocking rotate-upright overlay whenever `window.innerWidth > window.innerHeight` (required for iOS Safari and browsers ignoring software lock).
  - Keep the orientation toggle locked (`Locked: Portrait`) inside `SettingsModal`.
- **PCs, laptops, and tablets** (including iPads and Android tablets without `Mobile` UA):
  - Default to full-width **landscape** (`effectivePortraitFrame` defaults to `false`).
  - Attempt `screen.orientation.lock('landscape-primary' | 'landscape')` when supported.
  - Keep the **dismissible** landscape nudge on tablets held upright; never block narrow desktop browser windows.
- Do **not** add a static `"orientation"` value in a single web app manifest that conflicts between mobile portrait and tablet/desktop landscape.

---

## 5. Dedicated Server, Node ESM & API Contracts
- **Source files**: `server.ts`, `server/gameServer.ts`, `server/store.ts`, `src/shared/schema.ts`, `src/game/apiClient.ts`.
- Keep all **relative imports reachable from `server.ts`** using explicit **`.ts` extensions** (required by Node v22 ESM runtime).
- Preserve optimistic concurrency (`revision` / `409` conflict handling), action idempotency (`actionId`), rate limiting, and SSE real-time stream (`GET /api/stream`).
- Core routes that must remain backwards-compatible:
  - `GET /api/health`, `GET /api/server/status`, `GET /api/schema`, `GET /api/stream`, `GET /api/world`
  - `POST /api/session`, `POST /api/logout`, `POST /api/move`, `POST /api/gather`
  - Plus crafting, lever, NPC/enemy, signal logging, quest, sprint, class, realm, mount, chat, profile, and reset endpoints.
- Keep `server.ts` listening on `PORT` (default `3000`) with `"dev": "tsx server.ts"` and `"start": "node server.ts"` in `package.json`.

---

## 6. Google Maps Platform & Firebase Firestore Security
- **Google Maps (`src/components/SatelliteWorldMap.tsx`)**:
  - Keep `/// <reference types="google.maps" />` on line 1.
  - Keep `mapId="DEMO_MAP_ID"`, `internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}`, and `Map as GoogleMap`.
  - Use `<AdvancedMarker>` and imperative SDK overlays (`Polygon`, `Circle`, `Polyline`); do **not** introduce legacy `google.maps.Marker`, `gmpx-*`, or `DirectionsService`.
  - Keep the `gmp-quota-exceeded` banner listener in `src/App.tsx`.
- **Firebase Auth & Firestore (`src/firebase/config.ts`, `src/firebase/multiplayer.ts`, `firestore.rules`)**:
  - **Valid realms**: `'harbor-standard'`, `'harbor-quiet'`, `'harbor-rush'`.
  - **Valid classes**: `'pathfinder'`, `'signalist'`, `'scavenger'`.
  - **Rule coordinate constraint**: Firestore rules require `x` and `y` within `0..40` and `lat` in `-90..90`, `lng` in `-180..180`. Always clamp `x, y` to `0..40` when writing to Firestore and store real worldwide position in `lat, lng`.
  - **No PII** in `players/{uid}`, `realms/{realmId}/presence/{uid}`, or `realms/{realmId}/chat/{messageId}`.
  - Require `auth.currentUser.emailVerified` for Firestore writes, use `serverTimestamp()`, keep presence/cloud sync debounced (never per-frame).
  - Never deploy relaxed/open rules or remove the default-deny rule in `firestore.rules`.

---

## 7. Pre-Change Verification Checklist
Before completing any future edit:
1. Confirm none of the locked mechanics in Sections 1–6 were altered unintentionally.
2. Make surgical edits (`replace_file_content` / `multi_replace_file_content`) rather than rewriting unrelated working modules.
3. Co-run **both** build (`compile_applet` / `npm run build`) and type check (`lint_applet` / `npm run lint` → `tsc --noEmit`) with 0 errors.
4. If `server.ts`, `server/*`, or any shared file imported by the server changed, restart the dev server and smoke-test `/api/health`, `/api/session`, `/api/logout`, and `/api/move` (including >244m move rejection).
5. If `firestore.rules` changed, re-deploy rules via `deploy_firebase`.
