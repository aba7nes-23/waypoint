/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  type MapMouseEvent,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, Layers, Sparkles } from 'lucide-react';
import {
  CLASS_META,
  findNearestWalkableTile,
  findPath,
  getEnemyPosition,
  getGatherRadius,
  getHazardPhase,
  getWalkSpeed,
  gpsToTile,
  tileKey,
  tileToGps,
} from '../shared/gameMath';
import type {
  EnemyPatrolDef,
  LeverDef,
  NpcDef,
  PeerMarker,
  PlayerState,
  SceneDef,
  SignalNodeDef,
} from '../shared/types';
import {
  PixelCheckInFlag,
  PixelEnemySprite,
  PixelGroundTileDecal,
  PixelHazardSprite,
  PixelLeverSprite,
  PixelNodeSprite,
  PixelNpcSprite,
  PixelPickupSprite,
  PixelPlayerModel,
} from './PixelSprites';

interface SatelliteWorldMapProps {
  scene: SceneDef;
  player: PlayerState | null;
  peers: PeerMarker[];
  serverNow: number;
  isTitleMode: boolean;
  blinkMode: boolean;
  mapLayer: 'satellite' | 'hybrid';
  onToggleMapLayer: () => void;
  onMoveCommit: (x: number, y: number, isBlink: boolean) => void;
  onNodeClick: (node: SignalNodeDef) => void;
  onLeverClick: (lever: LeverDef) => void;
  onNpcClick: (npc: NpcDef) => void;
  onEnemyClick: (enemy: EnemyPatrolDef) => void;
  onHazardTrigger: (sourceName: string, damage: number) => void;
  onLocalPositionChange: (x: number, y: number) => void;
  onStepSound?: () => void;
}

interface PeerRenderState {
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  walkPhase: number;
  walkFrame: number;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

/**
 * Draws the playable 20x20 district boundary, live gather-reach ring, and active A* path trail
 * using imperative refs so Google Maps SDK overlays never trigger React re-render loops.
 */
function DistrictOverlays({
  scene,
  playerPos,
  gatherMeters,
  blinkMode,
  pathPoints,
  recenterSignal,
}: {
  scene: SceneDef;
  playerPos: { lat: number; lng: number };
  gatherMeters: number;
  blinkMode: boolean;
  pathPoints: Array<{ x: number; y: number }>;
  recenterSignal: number;
}) {
  const map = useMap();
  const boundsPolyRef = useRef<google.maps.Polygon | null>(null);
  const reachCircleRef = useRef<google.maps.Circle | null>(null);
  const blinkCircleRef = useRef<google.maps.Circle | null>(null);
  const pathGlowRef = useRef<google.maps.Polyline | null>(null);
  const pathLineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polygon) return;
    const nw = tileToGps(scene, 0, 0);
    const ne = tileToGps(scene, scene.gridSize - 1, 0);
    const se = tileToGps(scene, scene.gridSize - 1, scene.gridSize - 1);
    const sw = tileToGps(scene, 0, scene.gridSize - 1);

    boundsPolyRef.current?.setMap(null);
    boundsPolyRef.current = new google.maps.Polygon({
      paths: [nw, ne, se, sw],
      strokeColor: '#FDE68A',
      strokeOpacity: 0.78,
      strokeWeight: 2,
      fillColor: '#0F766E',
      fillOpacity: 0.05,
      clickable: false,
      map,
    });

    return () => {
      boundsPolyRef.current?.setMap(null);
      boundsPolyRef.current = null;
    };
  }, [map, scene]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (!reachCircleRef.current) {
      reachCircleRef.current = new google.maps.Circle({
        center: playerPos,
        radius: gatherMeters,
        strokeColor: '#2DD4BF',
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor: '#14B8A6',
        fillOpacity: 0.14,
        clickable: false,
        map,
      });
    } else {
      reachCircleRef.current.setCenter(playerPos);
      reachCircleRef.current.setRadius(gatherMeters);
    }
  }, [map, playerPos.lat, playerPos.lng, gatherMeters]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (blinkMode) {
      const blinkRadiusMeters = 5.5 * scene.metersPerTile;
      if (!blinkCircleRef.current) {
        blinkCircleRef.current = new google.maps.Circle({
          center: playerPos,
          radius: blinkRadiusMeters,
          strokeColor: '#C084FC',
          strokeOpacity: 0.9,
          strokeWeight: 2,
          fillColor: '#7C3AED',
          fillOpacity: 0.12,
          clickable: false,
          map,
        });
      } else {
        blinkCircleRef.current.setCenter(playerPos);
        blinkCircleRef.current.setRadius(blinkRadiusMeters);
        blinkCircleRef.current.setMap(map);
      }
    } else if (blinkCircleRef.current) {
      blinkCircleRef.current.setMap(null);
    }
  }, [map, blinkMode, playerPos.lat, playerPos.lng, scene.metersPerTile]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline) return;
    if (pathPoints.length === 0) {
      pathGlowRef.current?.setMap(null);
      pathLineRef.current?.setMap(null);
      return;
    }

    const coords = [playerPos, ...pathPoints.map((pt) => tileToGps(scene, pt.x, pt.y))];

    if (!pathGlowRef.current) {
      pathGlowRef.current = new google.maps.Polyline({
        path: coords,
        strokeColor: '#0F766E',
        strokeOpacity: 0.45,
        strokeWeight: 6,
        clickable: false,
        zIndex: 10,
        map,
      });
    } else {
      pathGlowRef.current.setPath(coords);
      pathGlowRef.current.setMap(map);
    }

    if (!pathLineRef.current) {
      pathLineRef.current = new google.maps.Polyline({
        path: coords,
        strokeOpacity: 0,
        clickable: false,
        zIndex: 11,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeColor: '#FDE68A',
              strokeOpacity: 0.95,
              strokeWeight: 3,
              scale: 2.2,
            },
            offset: '0',
            repeat: '11px',
          },
        ],
        map,
      });
    } else {
      pathLineRef.current.setPath(coords);
      pathLineRef.current.setMap(map);
    }
  }, [map, scene, playerPos.lat, playerPos.lng, pathPoints]);

  useEffect(() => {
    return () => {
      reachCircleRef.current?.setMap(null);
      reachCircleRef.current = null;
      blinkCircleRef.current?.setMap(null);
      blinkCircleRef.current = null;
      pathGlowRef.current?.setMap(null);
      pathGlowRef.current = null;
      pathLineRef.current?.setMap(null);
      pathLineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!map || recenterSignal === 0) return;
    map.panTo(playerPos);
    map.setZoom(18);
    map.setTilt(45);
  }, [map, recenterSignal]);

  return null;
}

export function SatelliteWorldMap({
  scene,
  player,
  peers,
  serverNow,
  isTitleMode,
  blinkMode,
  mapLayer,
  onToggleMapLayer,
  onMoveCommit,
  onNodeClick,
  onLeverClick,
  onNpcClick,
  onEnemyClick,
  onHazardTrigger,
  onLocalPositionChange,
  onStepSound,
}: SatelliteWorldMapProps) {
  const initialX = player?.x ?? scene.spawn.x;
  const initialY = player?.y ?? scene.spawn.y;

  const [animSec, setAnimSec] = useState(() => Date.now() / 1000);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [pixelFilter, setPixelFilter] = useState(true);

  const [playerRenderPos, setPlayerRenderPos] = useState<{ x: number; y: number }>({
    x: initialX,
    y: initialY,
  });
  const [playerFacing, setPlayerFacing] = useState<'left' | 'right'>('right');
  const [playerMoving, setPlayerMoving] = useState(false);
  const [walkFrame, setWalkFrame] = useState(0);
  const [activePath, setActivePath] = useState<Array<{ x: number; y: number }>>([]);
  const [peerRenderMap, setPeerRenderMap] = useState<Record<string, PeerRenderState>>({});

  // Refs for smooth frame-by-frame animation without resetting the rAF loop
  const renderPosRef = useRef<{ x: number; y: number }>({ x: initialX, y: initialY });
  const pathRef = useRef<Array<{ x: number; y: number }>>([]);
  const destRef = useRef<{ x: number; y: number } | null>(null);
  const lastSyncedServerRef = useRef<{ x: number; y: number } | null>(null);
  const lastReportedTileRef = useRef<{ x: number; y: number }>({
    x: Math.round(initialX),
    y: Math.round(initialY),
  });
  const facingRef = useRef<'left' | 'right'>('right');
  const walkPhaseRef = useRef<number>(0);
  const lastStepSoundRef = useRef<number>(0);
  const lastHazardCheckRef = useRef<number>(0);
  const peerAnimRef = useRef<Record<string, PeerRenderState>>({});

  const playerRef = useRef(player);
  playerRef.current = player;
  const peersRef = useRef(peers);
  peersRef.current = peers;
  const serverNowRef = useRef(serverNow);
  serverNowRef.current = serverNow;
  const onHazardRef = useRef(onHazardTrigger);
  onHazardRef.current = onHazardTrigger;
  const onMoveCommitRef = useRef(onMoveCommit);
  onMoveCommitRef.current = onMoveCommit;
  const onLocalPosRef = useRef(onLocalPositionChange);
  onLocalPosRef.current = onLocalPositionChange;
  const onStepSoundRef = useRef(onStepSound);
  onStepSoundRef.current = onStepSound;

  const unlockedSecretTiles = useMemo(() => {
    const set = new Set<string>();
    if (!player) return set;
    for (const lever of scene.levers) {
      if (player.activatedLevers.includes(lever.id) && lever.unlocksSecretTiles) {
        for (const t of lever.unlocksSecretTiles) {
          set.add(tileKey(t.x, t.y));
        }
      }
    }
    return set;
  }, [scene.levers, player]);

  // Sync authoritative server position (initial load, Blink, Reset, or external snap)
  // without fighting an active local A* walk.
  useEffect(() => {
    if (!player) return;
    const prev = lastSyncedServerRef.current;
    const changed = !prev || prev.x !== player.x || prev.y !== player.y;
    lastSyncedServerRef.current = { x: player.x, y: player.y };

    if (!changed) return;

    const isWalking = pathRef.current.length > 0;
    const dist = Math.hypot(renderPosRef.current.x - player.x, renderPosRef.current.y - player.y);

    if (!isWalking || dist > 0.65) {
      const dest = destRef.current;
      const matchesDest = dest && Math.abs(dest.x - player.x) < 0.01 && Math.abs(dest.y - player.y) < 0.01;
      if (!isWalking || !matchesDest) {
        renderPosRef.current = { x: player.x, y: player.y };
        pathRef.current = [];
        destRef.current = null;
        lastReportedTileRef.current = { x: Math.round(player.x), y: Math.round(player.y) };
        setPlayerRenderPos({ x: player.x, y: player.y });
        setActivePath([]);
        setPlayerMoving(false);
        setWalkFrame(0);
      }
    }
  }, [player?.x, player?.y, player]);

  // Single throttled requestAnimationFrame loop driving player A* walking, peer glide, and enemy patrols
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastUiFlush = 0;
    let lastEnemyFlush = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      let playerChanged = false;
      let anyPeerMoving = false;
      let pathTrimmed = false;

      // 1. Step local player smoothly along A* waypoints
      const currentPlayer = playerRef.current;
      if (currentPlayer && pathRef.current.length > 0) {
        const speed = getWalkSpeed(currentPlayer, serverNowRef.current);
        let remainingMove = speed * dtSec;
        let px = renderPosRef.current.x;
        let py = renderPosRef.current.y;

        while (remainingMove > 0 && pathRef.current.length > 0) {
          const wp = pathRef.current[0];
          const dx = wp.x - px;
          const dy = wp.y - py;
          const dist = Math.hypot(dx, dy);

          if (Math.abs(dx) > 0.01) {
            facingRef.current = dx < 0 ? 'left' : 'right';
          }

          if (dist <= remainingMove) {
            px = wp.x;
            py = wp.y;
            remainingMove -= dist;
            pathRef.current.shift();
            pathTrimmed = true;
          } else {
            px += (dx / dist) * remainingMove;
            py += (dy / dist) * remainingMove;
            remainingMove = 0;
          }
        }

        renderPosRef.current = { x: px, y: py };
        walkPhaseRef.current += dtSec * (currentPlayer.mountEquipped ? 11.5 : 9.5);
        playerChanged = true;

        // Rhythmic footstep / hoofbeat audio
        const nowMs = Date.now();
        const stepIntervalMs = currentPlayer.mountEquipped ? 210 : 280;
        if (nowMs - lastStepSoundRef.current >= stepIntervalMs) {
          lastStepSoundRef.current = nowMs;
          onStepSoundRef.current?.();
        }

        // Notify App only when crossing a whole tile boundary
        const rtx = Math.round(px);
        const rty = Math.round(py);
        if (rtx !== lastReportedTileRef.current.x || rty !== lastReportedTileRef.current.y) {
          lastReportedTileRef.current = { x: rtx, y: rty };
          onLocalPosRef.current(rtx, rty);
        }

        // Reached destination — commit authoritative server move ONCE
        if (pathRef.current.length === 0) {
          const finalDest = destRef.current ?? { x: Math.round(px), y: Math.round(py) };
          destRef.current = null;
          renderPosRef.current = { x: finalDest.x, y: finalDest.y };
          setPlayerRenderPos({ x: finalDest.x, y: finalDest.y });
          setPlayerFacing(facingRef.current);
          setPlayerMoving(false);
          setWalkFrame(0);
          setActivePath([]);
          onLocalPosRef.current(finalDest.x, finalDest.y);
          onMoveCommitRef.current(finalDest.x, finalDest.y, false);
          playerChanged = false;
        }
      }

      // 2. Smoothly interpolate live multiplayer peers
      const livePeers = peersRef.current;
      const animMap = peerAnimRef.current;
      const activeIds = new Set<string>();
      for (const peer of livePeers) {
        activeIds.add(peer.playerId);
        const existing = animMap[peer.playerId];
        if (!existing) {
          animMap[peer.playerId] = {
            x: peer.x,
            y: peer.y,
            facing: 'right',
            isMoving: false,
            walkPhase: 0,
            walkFrame: 0,
          };
          continue;
        }
        const dx = peer.x - existing.x;
        const dy = peer.y - existing.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.04) {
          if (dist > 6.5) {
            // Large teleport jump: snap cleanly
            existing.x = peer.x;
            existing.y = peer.y;
            existing.isMoving = false;
            existing.walkFrame = 0;
            anyPeerMoving = true;
          } else {
            const glideSpeed = Math.min(dist, (peer.mountEquipped ? 4.8 : 3.6) * dtSec);
            existing.x += (dx / dist) * glideSpeed;
            existing.y += (dy / dist) * glideSpeed;
            if (Math.abs(dx) > 0.01) existing.facing = dx < 0 ? 'left' : 'right';
            existing.isMoving = true;
            existing.walkPhase += dtSec * (peer.mountEquipped ? 11 : 9);
            existing.walkFrame = Math.floor(existing.walkPhase) % 4;
            anyPeerMoving = true;
          }
        } else if (existing.isMoving) {
          existing.x = peer.x;
          existing.y = peer.y;
          existing.isMoving = false;
          existing.walkFrame = 0;
          anyPeerMoving = true;
        }
      }
      for (const id of Object.keys(animMap)) {
        if (!activeIds.has(id)) delete animMap[id];
      }

      // 3. Flush React state at ~30fps when moving, ~10fps when idle for smooth enemy patrols
      if ((playerChanged || anyPeerMoving) && now - lastUiFlush >= 33) {
        lastUiFlush = now;
        if (playerChanged) {
          setPlayerRenderPos({ x: renderPosRef.current.x, y: renderPosRef.current.y });
          setPlayerFacing(facingRef.current);
          setPlayerMoving(true);
          setWalkFrame(Math.floor(walkPhaseRef.current) % 4);
          if (pathTrimmed) setActivePath([...pathRef.current]);
        }
        if (anyPeerMoving) {
          const snapshot: Record<string, PeerRenderState> = {};
          for (const [id, st] of Object.entries(animMap)) {
            snapshot[id] = { ...st };
          }
          setPeerRenderMap(snapshot);
        }
      }

      if (now - lastEnemyFlush >= 100) {
        lastEnemyFlush = now;
        setAnimSec(Date.now() / 1000);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const playerGps = useMemo(
    () => tileToGps(scene, playerRenderPos.x, playerRenderPos.y),
    [scene, playerRenderPos.x, playerRenderPos.y]
  );

  // Check active hazards & patrolling enemies against current visual explorer position
  useEffect(() => {
    if (isTitleMode || !player) return;
    const nowMs = Date.now();
    if (nowMs - lastHazardCheckRef.current < 2600) return;
    if (nowMs - player.lastHazardHitAt < 2600) return;

    const px = renderPosRef.current.x;
    const py = renderPosRef.current.y;

    for (const haz of scene.hazards) {
      const disabled = Boolean(haz.disabledByLeverId && player.activatedLevers.includes(haz.disabledByLeverId));
      const phase = getHazardPhase(haz, animSec, disabled);
      if (phase === 'active' && Math.hypot(haz.x - px, haz.y - py) < 0.85) {
        lastHazardCheckRef.current = nowMs;
        onHazardRef.current(haz.name, haz.damage);
        return;
      }
    }

    for (const enemy of scene.enemies) {
      const respawnAt = player.clearedEnemies[enemy.id] ?? 0;
      if (respawnAt > nowMs) continue;
      const pos = getEnemyPosition(enemy.waypoints, enemy.speed, animSec);
      if (Math.hypot(pos.x - px, pos.y - py) < 0.72) {
        lastHazardCheckRef.current = nowMs;
        onHazardRef.current(enemy.name, enemy.damage);
        return;
      }
    }
  }, [animSec, isTitleMode, player, scene.enemies, scene.hazards]);

  const startWalkTo = useCallback(
    (rawX: number, rawY: number) => {
      if (isTitleMode || !player) return;
      const clampedX = Math.max(0, Math.min(scene.gridSize - 1, Math.round(rawX)));
      const clampedY = Math.max(0, Math.min(scene.gridSize - 1, Math.round(rawY)));

      const target = findNearestWalkableTile(scene, clampedX, clampedY, unlockedSecretTiles, 2);
      if (!target) return;

      const startX = Math.round(renderPosRef.current.x);
      const startY = Math.round(renderPosRef.current.y);
      let path = findPath(scene, startX, startY, target.x, target.y, unlockedSecretTiles);

      if (path.length === 0) {
        // Already on the target tile (just finish centering if slightly offset)
        if (startX === target.x && startY === target.y) {
          if (Math.hypot(target.x - renderPosRef.current.x, target.y - renderPosRef.current.y) > 0.05) {
            path = [target];
          } else {
            return;
          }
        } else {
          return;
        }
      }

      pathRef.current = path;
      destRef.current = target;
      setActivePath([...path]);
      setPlayerMoving(true);
    },
    [isTitleMode, player, scene, unlockedSecretTiles]
  );

  const handleMapClick = useCallback(
    (e: MapMouseEvent) => {
      if (isTitleMode || !e.detail.latLng || !player) return;
      const clicked = gpsToTile(scene, e.detail.latLng.lat, e.detail.latLng.lng);
      const tx = Math.max(0, Math.min(scene.gridSize - 1, Math.round(clicked.x)));
      const ty = Math.max(0, Math.min(scene.gridSize - 1, Math.round(clicked.y)));

      if (blinkMode) {
        // Cancel any active walk and blink immediately
        const prevX = renderPosRef.current.x;
        if (Math.abs(tx - prevX) > 0.01) {
          facingRef.current = tx < prevX ? 'left' : 'right';
          setPlayerFacing(facingRef.current);
        }
        pathRef.current = [];
        destRef.current = null;
        renderPosRef.current = { x: tx, y: ty };
        lastReportedTileRef.current = { x: tx, y: ty };
        setActivePath([]);
        setPlayerMoving(false);
        setWalkFrame(0);
        setPlayerRenderPos({ x: tx, y: ty });
        onLocalPositionChange(tx, ty);
        onMoveCommit(tx, ty, true);
        return;
      }

      startWalkTo(tx, ty);
    },
    [isTitleMode, player, scene, blinkMode, onLocalPositionChange, onMoveCommit, startWalkTo]
  );

  const gatherMeters = useMemo(() => {
    if (!player) return 28;
    return getGatherRadius(player, serverNow) * scene.metersPerTile;
  }, [player, serverNow, scene.metersPerTile]);

  // Isometric pixel ground decals anchored under key districts
  const groundDecals = useMemo(
    () => [
      { id: 'dec_plaza', variant: 'plaza' as const, x: 6.5, y: 6.5 },
      { id: 'dec_east_plaza', variant: 'plaza' as const, x: 15.5, y: 14 },
      { id: 'dec_west_dock', variant: 'dock' as const, x: 6.5, y: 12 },
      { id: 'dec_east_dock', variant: 'dock' as const, x: 15.5, y: 18 },
      { id: 'dec_west_vault', variant: 'vault' as const, x: 1, y: 9 },
      { id: 'dec_east_vault', variant: 'vault' as const, x: 18, y: 14 },
    ],
    []
  );

  const activeDest = activePath.length > 0 ? activePath[activePath.length - 1] : null;

  if (!MAPS_API_KEY) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#23322D] p-6 text-center text-white">
        <div className="max-w-md rounded-2xl border border-white/20 bg-slate-900/80 p-6">
          <h2 className="font-display text-lg font-bold">Google Maps Satellite Unavailable</h2>
          <p className="mt-2 text-xs text-slate-300">
            Configure <code className="font-mono-num">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to display the live satellite map.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative h-full w-full ${pixelFilter ? 'pixel-rpg-filter' : ''}`}>
      <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={playerGps}
          defaultZoom={isTitleMode ? 17 : 18}
          defaultTilt={45}
          mapTypeId={mapLayer}
          gestureHandling="greedy"
          disableDefaultUI={true}
          clickableIcons={false}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
        >
          <DistrictOverlays
            scene={scene}
            playerPos={playerGps}
            gatherMeters={gatherMeters}
            blinkMode={blinkMode}
            pathPoints={activePath}
            recenterSignal={recenterSignal}
          />

          {/* Isometric pixel-art ground texture decals */}
          {groundDecals.map((dec) => (
            <AdvancedMarker key={dec.id} position={tileToGps(scene, dec.x, dec.y)} zIndex={2}>
              <PixelGroundTileDecal variant={dec.variant} />
            </AdvancedMarker>
          ))}

          {/* Check-in login anchor flag (shown once explorer walks away from where they logged in) */}
          {player?.homeAnchor &&
            Math.hypot(playerRenderPos.x - player.homeAnchor.x, playerRenderPos.y - player.homeAnchor.y) > 0.75 && (
              <AdvancedMarker
                position={tileToGps(scene, player.homeAnchor.x, player.homeAnchor.y)}
                title="Login check-in spot"
                zIndex={13}
              >
                <div className="flex flex-col items-center gap-0.5 pointer-events-none">
                  <PixelCheckInFlag />
                  <span className="rounded bg-teal-950/88 px-1.5 py-0.5 text-[9px] font-semibold text-teal-100 border border-teal-400/40 whitespace-nowrap shadow">
                    Check-in
                  </span>
                </div>
              </AdvancedMarker>
            )}

          {/* Pulsing A* path destination beacon */}
          {activeDest && (
            <AdvancedMarker position={tileToGps(scene, activeDest.x, activeDest.y)} zIndex={14}>
              <div
                className="pointer-events-none flex h-6 w-6 items-center justify-center"
                aria-hidden="true"
              >
                <div className="h-4 w-4 border-2 border-amber-200 bg-teal-500/45 shadow-md animate-dest-beacon" />
              </div>
            </AdvancedMarker>
          )}

          {/* Ground Pickups (12 pixel sprites) */}
          {player &&
            scene.pickups.map((pk) => {
              if (player.collectedPickups.includes(pk.id)) return null;
              if (pk.secretOnly && !player.activatedLevers.includes(pk.secretLeverId ?? 'lever_pier_valve')) {
                return null;
              }
              return (
                <AdvancedMarker key={pk.id} position={tileToGps(scene, pk.x, pk.y)} title={pk.name} zIndex={12}>
                  <button
                    type="button"
                    onClick={() => startWalkTo(pk.x, pk.y)}
                    className="cursor-pointer transition-transform hover:scale-110"
                    aria-label={`Walk to collect ${pk.name}`}
                  >
                    <PixelPickupSprite kind={pk.kind} />
                  </button>
                </AdvancedMarker>
              );
            })}

          {/* Cycling Hazards (6 pixel vents / grates / braziers) */}
          {player &&
            scene.hazards.map((haz) => {
              const disabled = Boolean(haz.disabledByLeverId && player.activatedLevers.includes(haz.disabledByLeverId));
              if (disabled) return null;
              const phase = getHazardPhase(haz, animSec, false);
              if (phase === 'idle' || phase === 'disabled') return null;
              return (
                <AdvancedMarker key={haz.id} position={tileToGps(scene, haz.x, haz.y)} title={`${haz.name} (${phase})`} zIndex={15}>
                  <PixelHazardSprite kind={haz.kind} phase={phase} />
                </AdvancedMarker>
              );
            })}

          {/* Fixed Interactive Levers (2 pixel switches) */}
          {player &&
            scene.levers.map((lever) => {
              const pulled = player.activatedLevers.includes(lever.id);
              return (
                <AdvancedMarker key={lever.id} position={tileToGps(scene, lever.x, lever.y)} title={lever.name} zIndex={22}>
                  <button
                    type="button"
                    onClick={() => onLeverClick(lever)}
                    className="flex flex-col items-center gap-0.5 cursor-pointer group"
                    aria-label={lever.name}
                  >
                    <div className="transition-transform group-hover:scale-110">
                      <PixelLeverSprite pulled={pulled} />
                    </div>
                    <span className="rounded bg-[#2B241C]/88 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 border border-amber-400/40 whitespace-nowrap shadow">
                      {pulled ? 'Open' : lever.name.split(' ')[0]}
                    </span>
                  </button>
                </AdvancedMarker>
              );
            })}

          {/* Signal Nodes (16 pixel-art structures: Runestones, Belfries, Sunwells, Vault Chests) */}
          {scene.nodes.map((node) => {
            if (
              node.secretOnly &&
              (!player || !player.activatedLevers.includes(node.secretLeverId ?? 'lever_pier_valve'))
            ) {
              return null;
            }
            const ready = !player || (player.nodeCooldowns[node.id] ?? 0) <= serverNow;
            return (
              <AdvancedMarker key={node.id} position={tileToGps(scene, node.x, node.y)} title={`${node.name} (Tier ${node.tier})`} zIndex={25}>
                <button
                  type="button"
                  onClick={() => onNodeClick(node)}
                  className="flex flex-col items-center gap-0.5 cursor-pointer group"
                  aria-label={`Gather ${node.name}`}
                >
                  <div className="transition-transform group-hover:scale-110">
                    <PixelNodeSprite kind={node.kind} ready={ready} isSecretVault={Boolean(node.secretOnly)} />
                  </div>
                  <span className="rounded bg-[#2B241C]/88 px-1.5 py-0.5 text-[10px] font-medium text-[#FFFDF8] border border-[#C6BA9F]/40 whitespace-nowrap shadow">
                    {node.name}
                  </span>
                </button>
              </AdvancedMarker>
            );
          })}

          {/* NPCs (6 pixel town characters) */}
          {scene.npcs.map((npc) => (
            <AdvancedMarker key={npc.id} position={tileToGps(scene, npc.x, npc.y)} title={`${npc.name} — ${npc.title}`} zIndex={20}>
              <button
                type="button"
                onClick={() => onNpcClick(npc)}
                className="flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label={`Talk to ${npc.name}`}
              >
                <div className="transition-transform group-hover:scale-110">
                  <PixelNpcSprite role={npc.role} accent={npc.accent} />
                </div>
                <span className="rounded bg-[#FFFDF8]/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#2B241C] border border-[#C6BA9F] whitespace-nowrap shadow">
                  {npc.name}
                </span>
              </button>
            </AdvancedMarker>
          ))}

          {/* Patrolling Enemies (4 animated pixel monsters with directional facing) */}
          {player &&
            scene.enemies.map((enemy) => {
              const respawnAt = player.clearedEnemies[enemy.id] ?? 0;
              if (respawnAt > serverNow) return null;
              const p = getEnemyPosition(enemy.waypoints, enemy.speed, animSec);
              return (
                <AdvancedMarker key={enemy.id} position={tileToGps(scene, p.x, p.y)} title={`${enemy.name} — click to EMP tag`} zIndex={26}>
                  <button
                    type="button"
                    onClick={() => onEnemyClick(enemy)}
                    className="flex flex-col items-center gap-0.5 cursor-pointer group"
                    aria-label={`Clear ${enemy.name}`}
                  >
                    <div className="transition-transform group-hover:scale-110">
                      <PixelEnemySprite kind={enemy.kind} facing={p.dx < 0 ? 'left' : 'right'} />
                    </div>
                    <span className="rounded bg-rose-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-rose-100 border border-rose-400/40 whitespace-nowrap shadow">
                      {enemy.name}
                    </span>
                  </button>
                </AdvancedMarker>
              );
            })}

          {/* Live Online Multiplayer Peers with smooth glide & animated class models */}
          {peers.map((peer) => {
            const meta = CLASS_META[peer.classId];
            const rs = peerRenderMap[peer.playerId];
            const px = rs ? rs.x : peer.x;
            const py = rs ? rs.y : peer.y;
            return (
              <AdvancedMarker
                key={peer.playerId}
                position={tileToGps(scene, px, py)}
                title={`${peer.displayName} (Lv ${peer.level} ${meta.label})`}
                zIndex={32}
              >
                <div className="flex flex-col items-center gap-0.5 pointer-events-none">
                  <PixelPlayerModel
                    classId={peer.classId}
                    mounted={peer.mountEquipped}
                    isPeer
                    isMoving={rs?.isMoving ?? false}
                    facing={rs?.facing ?? 'right'}
                    walkFrame={rs?.walkFrame ?? 0}
                  />
                  <span className="rounded bg-purple-950/92 px-1.5 py-0.5 text-[10px] font-semibold text-purple-100 border border-purple-400/40 whitespace-nowrap shadow">
                    {peer.displayName} · Lv {peer.level}
                  </span>
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Player Explorer full animated pixel-art model & rideable steed */}
          {player && (
            <AdvancedMarker position={playerGps} title={player.displayName} zIndex={40}>
              <div className="flex flex-col items-center gap-0.5 pointer-events-none">
                <PixelPlayerModel
                  classId={player.classId}
                  mounted={player.mountEquipped}
                  isMoving={playerMoving}
                  facing={playerFacing}
                  walkFrame={walkFrame}
                />
                <span className="rounded bg-[#2B241C]/95 px-2 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-400/50 whitespace-nowrap shadow">
                  {player.displayName} {player.mountEquipped ? '· Steed' : ''}
                </span>
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      </APIProvider>

      {/* Non-blocking isometric diamond + pixel micro-texture overlay */}
      {pixelFilter && (
        <div className="pointer-events-none absolute inset-0 z-10 pixel-iso-overlay" aria-hidden="true" />
      )}

      {/* Minimal map controls (Recenter + Satellite/Labels + Pixel RPG filter toggle) */}
      {!isTitleMode && (
        <div className="pointer-events-auto absolute left-3 bottom-24 sm:left-4 sm:bottom-24 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setRecenterSignal((n) => n + 1)}
            aria-label="Recenter on explorer"
            title="Recenter on explorer"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Crosshair className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleMapLayer}
            aria-label="Toggle street labels"
            title={mapLayer === 'satellite' ? 'Show street labels (Hybrid)' : 'Pure Satellite view'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Layers className={`h-4 w-4 ${mapLayer === 'hybrid' ? 'text-blue-700' : 'text-slate-700'}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setPixelFilter((v) => !v)}
            aria-label="Toggle pixel RPG filter"
            title={pixelFilter ? 'Disable Pixel RPG filter' : 'Enable Pixel RPG filter'}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-sm cursor-pointer ${
              pixelFilter
                ? 'border-amber-600 bg-amber-100/95 text-amber-900 hover:bg-amber-200'
                : 'border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-600 hover:bg-white'
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
