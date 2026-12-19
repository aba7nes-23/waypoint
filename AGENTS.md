# Agent Custom Instructions — Waypoint

Before editing any file in this repository, read and follow **`/GAME_MECHANICS_LOCK.md`**.

## Non-Negotiable Rules (Never Break Without Explicit User Approval)
1. **244m World Horizon & Camera Lock**:
   - Keep `VIEW_RADIUS_METERS = 244`. Worldwide GPS logins stay unclamped.
   - Fog cutout: clockwise local outer box (`buildOuterFogBox`) + counter-clockwise 64-step inner hole (`buildCircleRing`).
   - Minimum zoom (`computeMinZoomForRadius`) uses `Math.max(width, height) * 0.5` with `isFractionalZoomEnabled: true`.
   - Player stays dead-center: `draggable: false`, `disableDoubleClickZoom: true`, `keyboardShortcuts: false`, no `gestureHandling="greedy"`, guarded `forceCenter()` on both `zoom_changed` and `center_changed`.
2. **Login Anchor / Logout Relocation**:
   - Players walk freely while logged in. Logging out sets `relocateOnNextLogin = true`, moving them to where they next log in.
   - Always call `tryReadLoginGps()` *after* `signInWithPopup` (never before).
3. **Orientation Rules**:
   - Mobile phones: locked to **portrait** (native `lock('portrait-primary')` + non-dismissible rotate-upright overlay when sideways; orientation toggle locked in Settings).
   - PC, laptop, tablet: default to **landscape** (`effectivePortraitFrame` defaults to `false`; dismissible landscape tip only on tablets held upright).
4. **Animations & Pixel RPG Rendering**:
   - Keep horizontal `scaleX(-1)` flip on the outer wrapper in `PixelSprites.tsx` so CSS keyframe animations don't override facing.
   - Pixel satellite CSS filter applies only to map tile `<img>` tags; no `backdrop-filter` blur over Google Maps.
5. **Server & Node v22 ESM**:
   - Keep explicit `.ts` extensions on relative imports reachable from `server.ts`.
   - Preserve optimistic locking (`revision` / 409), `actionId` idempotency, rate limits, and `/api/stream` SSE.
6. **Google Maps & Firestore Safety**:
   - Keep `/// <reference types="google.maps" />`, `mapId="DEMO_MAP_ID"`, `internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}`, and `AdvancedMarker` in `SatelliteWorldMap.tsx`.
   - In `multiplayer.ts`, always clamp Firestore `x, y` to `0..40` while keeping real worldwide coords in `lat, lng`. Never store PII, never write per-frame, keep default-deny rules in `firestore.rules`.
7. **Verification Gate**:
   - Run surgical edits only. Always verify with both `npm run build` and `npm run lint` (`tsc --noEmit`) with zero errors before finishing.
