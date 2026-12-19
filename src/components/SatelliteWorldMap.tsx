/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  type MapMouseEvent,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, Layers, Minus, Plus, Sparkles } from 'lucide-react';
import {
  CLASS_META,
  VIEW_RADIUS_METERS,
  buildCircleRing,
  computeMinZoomForRadius,
  findNearestWalkableTile,
  findPath,
  getEnemyPosition,
  getGatherRadius,
  getHazardPhase,
  getWalkSpeed,
  getWorldStreamNodes,
  gpsToWorldTile,
  haversineMeters,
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
  onMoveCommit: (x: number, y: number, isBlink: boolean, lat?: number, lng?: number) => void;
  onNodeClick: (node: SignalNodeDef) => void;
  onLeverClick: (lever: LeverDef) => void;
  onNpcClick: (npc: NpcDef) => void;
  onEnemyClick: (enemy: EnemyPatrolDef) => void;
  onHazardTrigger: (sourceName: string, damage: number) => void;
  onLocalPositionChange: (x: number, y: number) => void;
  onStepSound?: () => void;
}

interface LatLng {
  lat: number;
  lng: number;
}

interface PeerRenderState {
  lat: number;
  lng: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  walkPhase: number;
  walkFrame: number;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

/**
 * Builds a ~5.5km clockwise outer box around the player (avoids Google Maps' ±180° antimeridian wrap bug)
 * so the inverted fog mask always fills the entire locked viewport outside the 244m hole.
 */
function buildOuterFogBox(center: LatLng): LatLng[] {
  const dLat = 0.05;
  const dLng = 0.05 / Math.max(0.15, Math.cos((center.lat * Math.PI) / 180));
  return [
    { lat: Math.min(85, center.lat + dLat), lng: center.lng - dLng },
    { lat: Math.min(85, center.lat + dLat), lng: center.lng + dLng },
    { lat: Math.max(-85, center.lat - dLat), lng: center.lng + dLng },
    { lat: Math.max(-85, center.lat - dLat), lng: center.lng - dLng },
  ];
}

/**
 * Clamp a clicked world GPS coordinate to stay within maxMeters of origin along the same bearing.
 */
function clampGpsDistance(origin: LatLng, target: LatLng, maxMeters: number): LatLng {
  const dist = haversineMeters(origin.lat, origin.lng, target.lat, target.lng);
  if (dist <= maxMeters || dist < 0.01) return target;
  const ratio = maxMeters / dist;
  return {
    lat: Number((origin.lat + (target.lat - origin.lat) * ratio).toFixed(6)),
    lng: Number((origin.lng + (target.lng - origin.lng) * ratio).toFixed(6)),
  };
}

/**
 * Keeps the camera strictly centered on the player, prevents zooming out past the 244m
 * load horizon, dims everything beyond 244m with an inverted world fog polygon, and
 * draws the live gather-reach ring + active walking trail using imperative SDK refs.
 */
function WorldCameraAndOverlays({
  playerPos,
  gatherMeters,
  blinkMode,
  pathPoints,
  minZoom,
  zoomDeltaSignal,
  recenterSignal,
}: {
  playerPos: LatLng;
  gatherMeters: number;
  blinkMode: boolean;
  pathPoints: LatLng[];
  minZoom: number;
  zoomDeltaSignal: { seq: number; delta: number };
  recenterSignal: number;
}) {
  const map = useMap();
  const fogMaskRef = useRef<google.maps.Polygon | null>(null);
  const lastFogCenterRef = useRef<LatLng | null>(null);
  const viewRingRef = useRef<google.maps.Circle | null>(null);
  const reachCircleRef = useRef<google.maps.Circle | null>(null);
  const blinkCircleRef = useRef<google.maps.Circle | null>(null);
  const pathGlowRef = useRef<google.maps.Polyline | null>(null);
  const pathLineRef = useRef<google.maps.Polyline | null>(null);
  const minZoomRef = useRef(minZoom);
  minZoomRef.current = minZoom;
  const playerPosRef = useRef(playerPos);
  playerPosRef.current = playerPos;
  const isSyncingCenterRef = useRef(false);

  // Enforce draggable=false, exact 244m minZoom ceiling, and dead-center player lock even while zooming
  useEffect(() => {
    if (!map) return;
    map.setOptions({
      draggable: false,
      scrollwheel: true,
      disableDoubleClickZoom: true,
      keyboardShortcuts: false,
      isFractionalZoomEnabled: true,
      minZoom,
      maxZoom: 21,
    });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < minZoom) {
      map.setZoom(minZoom);
    }

    const forceCenter = () => {
      if (isSyncingCenterRef.current) return;
      const c = map.getCenter();
      const target = playerPosRef.current;
      if (!c || haversineMeters(c.lat(), c.lng(), target.lat, target.lng) > 0.6) {
        isSyncingCenterRef.current = true;
        map.setCenter(target);
        isSyncingCenterRef.current = false;
      }
    };

    const zoomListener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (typeof z === 'number' && z < minZoomRef.current) {
        map.setZoom(minZoomRef.current);
      }
      // Prevent scroll-wheel zoom toward mouse cursor from drifting the character off-center
      forceCenter();
    });

    const centerListener = map.addListener('center_changed', forceCenter);

    return () => {
      zoomListener.remove();
      centerListener.remove();
    };
  }, [map, minZoom]);

  // Keep player character strictly centered on screen at all times
  useEffect(() => {
    if (!map) return;
    isSyncingCenterRef.current = true;
    map.setCenter(playerPos);
    isSyncingCenterRef.current = false;
  }, [map, playerPos.lat, playerPos.lng]);

  // Handle explicit zoom +/- buttons within [minZoom, 21]
  useEffect(() => {
    if (!map || zoomDeltaSignal.seq === 0) return;
    const current = map.getZoom() ?? minZoomRef.current;
    const next = Math.max(minZoomRef.current, Math.min(21, current + zoomDeltaSignal.delta));
    map.setZoom(next);
    isSyncingCenterRef.current = true;
    map.setCenter(playerPosRef.current);
    isSyncingCenterRef.current = false;
  }, [map, zoomDeltaSignal]);

  // Handle recenter/reset-angle button
  useEffect(() => {
    if (!map || recenterSignal === 0) return;
    isSyncingCenterRef.current = true;
    map.setCenter(playerPosRef.current);
    isSyncingCenterRef.current = false;
    map.setZoom(minZoomRef.current);
    map.setTilt(45);
  }, [map, recenterSignal]);

  // Inverted world fog mask dimming everything outside the 244m streaming bubble (fixed CCW hole winding)
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polygon) return;
    const last = lastFogCenterRef.current;
    if (last && haversineMeters(last.lat, last.lng, playerPos.lat, playerPos.lng) < 2) return;
    lastFogCenterRef.current = playerPos;

    const outerBox = buildOuterFogBox(playerPos);
    const innerHole = buildCircleRing(playerPos.lat, playerPos.lng, VIEW_RADIUS_METERS, 64);
    if (!fogMaskRef.current) {
      fogMaskRef.current = new google.maps.Polygon({
        paths: [outerBox, innerHole],
        fillColor: '#12100C',
        fillOpacity: 0.72,
        strokeWeight: 0,
        clickable: false,
        zIndex: 1,
        map,
      });
    } else {
      fogMaskRef.current.setPaths([outerBox, innerHole]);
    }
  }, [map, playerPos.lat, playerPos.lng]);

  // Crisp 244m visibility horizon border ring
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (!viewRingRef.current) {
      viewRingRef.current = new google.maps.Circle({
        center: playerPos,
        radius: VIEW_RADIUS_METERS,
        strokeColor: '#FDE68A',
        strokeOpacity: 0.88,
        strokeWeight: 2.5,
        fillOpacity: 0,
        clickable: false,
        zIndex: 2,
        map,
      });
    } else {
      viewRingRef.current.setCenter(playerPos);
    }
  }, [map, playerPos.lat, playerPos.lng]);

  // Live gather reach ring around character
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
        zIndex: 3,
        map,
      });
    } else {
      reachCircleRef.current.setCenter(playerPos);
      reachCircleRef.current.setRadius(gatherMeters);
    }
  }, [map, playerPos.lat, playerPos.lng, gatherMeters]);

  // Blink Tether radius indicator
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (blinkMode) {
      const blinkRadiusMeters = 5.5 * 18;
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
          zIndex: 4,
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
  }, [map, blinkMode, playerPos.lat, playerPos.lng]);

  // Dashed amber pathfinding trail
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline) return;
    if (pathPoints.length === 0) {
      pathGlowRef.current?.setMap(null);
      pathLineRef.current?.setMap(null);
      return;
    }

    const coords = [playerPos, ...pathPoints];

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
  }, [map, playerPos.lat, playerPos.lng, pathPoints]);

  useEffect(() => {
    return () => {
      fogMaskRef.current?.setMap(null);
      fogMaskRef.current = null;
      viewRingRef.current?.setMap(null);
      viewRingRef.current = null;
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
  const initialGps: LatLng = useMemo(() => {
    if (player && Number.isFinite(player.lat) && Number.isFinite(player.lng)) {
      return { lat: player.lat, lng: player.lng };
    }
    return tileToGps(scene, scene.spawn.x, scene.spawn.y);
  }, []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  const [animSec, setAnimSec] = useState(() => Date.now() / 1000);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomDeltaSignal, setZoomDeltaSignal] = useState<{ seq: number; delta: number }>({ seq: 0, delta: 0 });
  const [pixelFilter, setPixelFilter] = useState(true);

  const [playerRenderGps, setPlayerRenderGps] = useState<LatLng>(initialGps);
  const [playerFacing, setPlayerFacing] = useState<'left' | 'right'>('right');
  const [playerMoving, setPlayerMoving] = useState(false);
  const [walkFrame, setWalkFrame] = useState(0);
  const [activePath, setActivePath] = useState<LatLng[]>([]);
  const [peerRenderMap, setPeerRenderMap] = useState<Record<string, PeerRenderState>>({});

  // Measure container size so minZoom strictly respects the 244m visibility limit on every screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const minZoom = useMemo(
    () => computeMinZoomForRadius(playerRenderGps.lat, viewportSize.w, viewportSize.h, VIEW_RADIUS_METERS),
    [playerRenderGps.lat, viewportSize.w, viewportSize.h]
  );

  // Refs for silky frame-by-frame animation without resetting the rAF loop
  const renderGpsRef = useRef<LatLng>(initialGps);
  const pathRef = useRef<LatLng[]>([]);
  const destRef = useRef<LatLng | null>(null);
  const lastSyncedServerRef = useRef<LatLng | null>(null);
  const lastReportedTileRef = useRef<{ x: number; y: number }>({
    x: Math.round(player?.x ?? scene.spawn.x),
    y: Math.round(player?.y ?? scene.spawn.y),
  });
  const facingRef = useRef<'left' | 'right'>('right');
  const walkPhaseRef = useRef<number>(0);
  const lastStepSoundRef = useRef<number>(0);
  const lastHazardCheckRef = useRef<number>(0);
  const peerAnimRef = useRef<Record<string, PeerRenderState>>({});

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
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

  // Helper returning exact GPS position of any peer
  const getPeerTargetGps = useCallback(
    (peer: PeerMarker): LatLng => {
      if (typeof peer.lat === 'number' && typeof peer.lng === 'number' && Number.isFinite(peer.lat) && Number.isFinite(peer.lng)) {
        return { lat: peer.lat, lng: peer.lng };
      }
      return tileToGps(sceneRef.current, peer.x, peer.y);
    },
    []
  );

  // Sync authoritative server GPS position (initial login, GPS check-in, Blink, Reset)
  // without fighting an active local walk.
  useEffect(() => {
    if (!player || !Number.isFinite(player.lat) || !Number.isFinite(player.lng)) return;
    const prev = lastSyncedServerRef.current;
    const changed = !prev || Math.abs(prev.lat - player.lat) > 1e-6 || Math.abs(prev.lng - player.lng) > 1e-6;
    lastSyncedServerRef.current = { lat: player.lat, lng: player.lng };

    if (!changed) return;

    const isWalking = pathRef.current.length > 0;
    const distMeters = haversineMeters(renderGpsRef.current.lat, renderGpsRef.current.lng, player.lat, player.lng);

    if (!isWalking || distMeters > 12) {
      const dest = destRef.current;
      const matchesDest =
        dest && haversineMeters(dest.lat, dest.lng, player.lat, player.lng) < 2;
      if (!isWalking || !matchesDest) {
        renderGpsRef.current = { lat: player.lat, lng: player.lng };
        pathRef.current = [];
        destRef.current = null;
        const wt = gpsToWorldTile(scene, player.lat, player.lng);
        lastReportedTileRef.current = { x: Math.round(wt.x), y: Math.round(wt.y) };
        setPlayerRenderGps({ lat: player.lat, lng: player.lng });
        setActivePath([]);
        setPlayerMoving(false);
        setWalkFrame(0);
      }
    }
  }, [player?.lat, player?.lng, player, scene]);

  // Single throttled rAF loop driving worldwide smooth walking, peer interpolation, and enemy patrols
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

      // 1. Step local explorer along waypoints in real-world meters/sec
      const currentPlayer = playerRef.current;
      const activeScene = sceneRef.current;
      if (currentPlayer && pathRef.current.length > 0) {
        const speedMetersPerSec = getWalkSpeed(currentPlayer, serverNowRef.current) * activeScene.metersPerTile;
        let remainingMeters = speedMetersPerSec * dtSec;
        let curLat = renderGpsRef.current.lat;
        let curLng = renderGpsRef.current.lng;

        while (remainingMeters > 0 && pathRef.current.length > 0) {
          const wp = pathRef.current[0];
          const distMeters = haversineMeters(curLat, curLng, wp.lat, wp.lng);
          const dLng = wp.lng - curLng;

          if (Math.abs(dLng) > 1e-6) {
            facingRef.current = dLng < 0 ? 'left' : 'right';
          }

          if (distMeters <= remainingMeters || distMeters < 0.05) {
            curLat = wp.lat;
            curLng = wp.lng;
            remainingMeters -= distMeters;
            pathRef.current.shift();
            pathTrimmed = true;
          } else {
            const frac = remainingMeters / distMeters;
            curLat += (wp.lat - curLat) * frac;
            curLng += (wp.lng - curLng) * frac;
            remainingMeters = 0;
          }
        }

        renderGpsRef.current = { lat: curLat, lng: curLng };
        walkPhaseRef.current += dtSec * (currentPlayer.mountEquipped ? 11.5 : 9.5);
        playerChanged = true;

        // Rhythmic footstep / hoofbeat audio
        const nowMs = Date.now();
        const stepIntervalMs = currentPlayer.mountEquipped ? 210 : 280;
        if (nowMs - lastStepSoundRef.current >= stepIntervalMs) {
          lastStepSoundRef.current = nowMs;
          onStepSoundRef.current?.();
        }

        const wt = gpsToWorldTile(activeScene, curLat, curLng);
        const rtx = Math.round(wt.x);
        const rty = Math.round(wt.y);
        if (rtx !== lastReportedTileRef.current.x || rty !== lastReportedTileRef.current.y) {
          lastReportedTileRef.current = { x: rtx, y: rty };
          onLocalPosRef.current(rtx, rty);
        }

        // Reached destination — commit authoritative worldwide move ONCE
        if (pathRef.current.length === 0) {
          const finalDest = destRef.current ?? { lat: curLat, lng: curLng };
          const finalWt = gpsToWorldTile(activeScene, finalDest.lat, finalDest.lng);
          destRef.current = null;
          renderGpsRef.current = { lat: finalDest.lat, lng: finalDest.lng };
          setPlayerRenderGps({ lat: finalDest.lat, lng: finalDest.lng });
          setPlayerFacing(facingRef.current);
          setPlayerMoving(false);
          setWalkFrame(0);
          setActivePath([]);
          onLocalPosRef.current(Math.round(finalWt.x), Math.round(finalWt.y));
          onMoveCommitRef.current(
            Number(finalWt.x.toFixed(2)),
            Number(finalWt.y.toFixed(2)),
            false,
            finalDest.lat,
            finalDest.lng
          );
          playerChanged = false;
        }
      }

      // 2. Smoothly interpolate live multiplayer peers in real-world GPS space
      const livePeers = peersRef.current;
      const animMap = peerAnimRef.current;
      const activeIds = new Set<string>();
      for (const peer of livePeers) {
        activeIds.add(peer.playerId);
        const target = getPeerTargetGps(peer);
        const existing = animMap[peer.playerId];
        if (!existing) {
          animMap[peer.playerId] = {
            lat: target.lat,
            lng: target.lng,
            facing: 'right',
            isMoving: false,
            walkPhase: 0,
            walkFrame: 0,
          };
          continue;
        }
        const distMeters = haversineMeters(existing.lat, existing.lng, target.lat, target.lng);
        if (distMeters > 0.7) {
          if (distMeters > 120) {
            existing.lat = target.lat;
            existing.lng = target.lng;
            existing.isMoving = false;
            existing.walkFrame = 0;
            anyPeerMoving = true;
          } else {
            const glideMeters = Math.min(
              distMeters,
              (peer.mountEquipped ? 4.8 : 3.6) * activeScene.metersPerTile * dtSec
            );
            const frac = glideMeters / distMeters;
            if (Math.abs(target.lng - existing.lng) > 1e-6) {
              existing.facing = target.lng < existing.lng ? 'left' : 'right';
            }
            existing.lat += (target.lat - existing.lat) * frac;
            existing.lng += (target.lng - existing.lng) * frac;
            existing.isMoving = true;
            existing.walkPhase += dtSec * (peer.mountEquipped ? 11 : 9);
            existing.walkFrame = Math.floor(existing.walkPhase) % 4;
            anyPeerMoving = true;
          }
        } else if (existing.isMoving) {
          existing.lat = target.lat;
          existing.lng = target.lng;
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
          setPlayerRenderGps({ lat: renderGpsRef.current.lat, lng: renderGpsRef.current.lng });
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
  }, [getPeerTargetGps]);

  // Quantize stream center to ~30m grid so procedural world landmarks don't recompute every animation frame
  const streamCenter = useMemo(
    () => ({
      lat: Math.round(playerRenderGps.lat * 3500) / 3500,
      lng: Math.round(playerRenderGps.lng * 3500) / 3500,
    }),
    [playerRenderGps.lat, playerRenderGps.lng]
  );

  // Deterministic worldwide landmarks streamed within the 244m horizon anywhere on Earth
  const worldStreamNodes = useMemo(
    () => getWorldStreamNodes(scene, streamCenter.lat, streamCenter.lng, VIEW_RADIUS_METERS),
    [scene, streamCenter.lat, streamCenter.lng]
  );

  const isVisible = useCallback(
    (lat: number, lng: number) =>
      haversineMeters(playerRenderGps.lat, playerRenderGps.lng, lat, lng) <= VIEW_RADIUS_METERS,
    [playerRenderGps.lat, playerRenderGps.lng]
  );

  // Check active hazards & patrolling enemies against live explorer GPS position
  useEffect(() => {
    if (isTitleMode || !player) return;
    const nowMs = Date.now();
    if (nowMs - lastHazardCheckRef.current < 2600) return;
    if (nowMs - player.lastHazardHitAt < 2600) return;

    const pt = gpsToWorldTile(scene, renderGpsRef.current.lat, renderGpsRef.current.lng);
    if (pt.x < -1 || pt.y < -1 || pt.x > scene.gridSize || pt.y > scene.gridSize) return;

    for (const haz of scene.hazards) {
      const disabled = Boolean(haz.disabledByLeverId && player.activatedLevers.includes(haz.disabledByLeverId));
      const phase = getHazardPhase(haz, animSec, disabled);
      if (phase === 'active' && Math.hypot(haz.x - pt.x, haz.y - pt.y) < 0.85) {
        lastHazardCheckRef.current = nowMs;
        onHazardRef.current(haz.name, haz.damage);
        return;
      }
    }

    for (const enemy of scene.enemies) {
      const respawnAt = player.clearedEnemies[enemy.id] ?? 0;
      if (respawnAt > nowMs) continue;
      const pos = getEnemyPosition(enemy.waypoints, enemy.speed, animSec);
      if (Math.hypot(pos.x - pt.x, pos.y - pt.y) < 0.72) {
        lastHazardCheckRef.current = nowMs;
        onHazardRef.current(enemy.name, enemy.damage);
        return;
      }
    }
  }, [animSec, isTitleMode, player, scene]);

  // Worldwide click-to-walk: uses A* inside Harbor Plaza and direct GPS bearing anywhere else on Earth
  const startWalkToGps = useCallback(
    (rawTarget: LatLng) => {
      if (isTitleMode || !player) return;
      const current = renderGpsRef.current;
      const clampedTarget = clampGpsDistance(current, rawTarget, VIEW_RADIUS_METERS - 4);

      const startTile = gpsToWorldTile(scene, current.lat, current.lng);
      const targetTile = gpsToWorldTile(scene, clampedTarget.lat, clampedTarget.lng);
      const bothInsideStarter =
        startTile.x >= 0 &&
        startTile.x < scene.gridSize &&
        startTile.y >= 0 &&
        startTile.y < scene.gridSize &&
        targetTile.x >= 0 &&
        targetTile.x < scene.gridSize &&
        targetTile.y >= 0 &&
        targetTile.y < scene.gridSize;

      if (bothInsideStarter) {
        const walkable = findNearestWalkableTile(
          scene,
          Math.round(targetTile.x),
          Math.round(targetTile.y),
          unlockedSecretTiles,
          2
        );
        if (walkable) {
          const sx = Math.max(0, Math.min(scene.gridSize - 1, Math.round(startTile.x)));
          const sy = Math.max(0, Math.min(scene.gridSize - 1, Math.round(startTile.y)));
          const gridPath = findPath(scene, sx, sy, walkable.x, walkable.y, unlockedSecretTiles);
          if (gridPath.length > 0) {
            const gpsWaypoints = gridPath.map((pt) => tileToGps(scene, pt.x, pt.y));
            pathRef.current = gpsWaypoints;
            destRef.current = gpsWaypoints[gpsWaypoints.length - 1];
            setActivePath(gpsWaypoints);
            setPlayerMoving(true);
            return;
          }
          if (sx === walkable.x && sy === walkable.y) return;
        }
      }

      // Open worldwide movement (anywhere on Earth outside Harbor Plaza walls)
      if (haversineMeters(current.lat, current.lng, clampedTarget.lat, clampedTarget.lng) < 1) return;
      pathRef.current = [clampedTarget];
      destRef.current = clampedTarget;
      setActivePath([clampedTarget]);
      setPlayerMoving(true);
    },
    [isTitleMode, player, scene, unlockedSecretTiles]
  );

  const handleMapClick = useCallback(
    (e: MapMouseEvent) => {
      if (isTitleMode || !e.detail.latLng || !player) return;
      const clickedGps: LatLng = { lat: e.detail.latLng.lat, lng: e.detail.latLng.lng };

      if (blinkMode) {
        const target = clampGpsDistance(renderGpsRef.current, clickedGps, 5.5 * scene.metersPerTile);
        const prevLng = renderGpsRef.current.lng;
        if (Math.abs(target.lng - prevLng) > 1e-6) {
          facingRef.current = target.lng < prevLng ? 'left' : 'right';
          setPlayerFacing(facingRef.current);
        }
        const wt = gpsToWorldTile(scene, target.lat, target.lng);
        pathRef.current = [];
        destRef.current = null;
        renderGpsRef.current = target;
        lastReportedTileRef.current = { x: Math.round(wt.x), y: Math.round(wt.y) };
        setActivePath([]);
        setPlayerMoving(false);
        setWalkFrame(0);
        setPlayerRenderGps(target);
        onLocalPositionChange(Math.round(wt.x), Math.round(wt.y));
        onMoveCommit(Number(wt.x.toFixed(2)), Number(wt.y.toFixed(2)), true, target.lat, target.lng);
        return;
      }

      startWalkToGps(clickedGps);
    },
    [isTitleMode, player, scene, blinkMode, onLocalPositionChange, onMoveCommit, startWalkToGps]
  );

  const gatherMeters = useMemo(() => {
    if (!player) return 28;
    return getGatherRadius(player, serverNow) * scene.metersPerTile;
  }, [player, serverNow, scene.metersPerTile]);

  // Isometric pixel ground decals anchored under Harbor Plaza districts (streamed within 244m)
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
    <div ref={containerRef} className={`relative h-full w-full ${pixelFilter ? 'pixel-rpg-filter' : ''}`}>
      <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={initialGps}
          defaultZoom={minZoom}
          defaultTilt={45}
          minZoom={minZoom}
          maxZoom={21}
          mapTypeId={mapLayer}
          draggable={false}
          scrollwheel={true}
          disableDoubleClickZoom={true}
          keyboardShortcuts={false}
          isFractionalZoomEnabled={true}
          disableDefaultUI={true}
          clickableIcons={false}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
        >
          <WorldCameraAndOverlays
            playerPos={playerRenderGps}
            gatherMeters={gatherMeters}
            blinkMode={blinkMode}
            pathPoints={activePath}
            minZoom={minZoom}
            zoomDeltaSignal={zoomDeltaSignal}
            recenterSignal={recenterSignal}
          />

          {/* Isometric pixel-art ground decals (streamed within 244m) */}
          {groundDecals.map((dec) => {
            const pos = tileToGps(scene, dec.x, dec.y);
            if (!isVisible(pos.lat, pos.lng)) return null;
            return (
              <AdvancedMarker key={dec.id} position={pos} zIndex={2}>
                <PixelGroundTileDecal variant={dec.variant} />
              </AdvancedMarker>
            );
          })}

          {/* Login check-in anchor flag (visible within 244m once player walks away) */}
          {player?.homeAnchor &&
            haversineMeters(
              playerRenderGps.lat,
              playerRenderGps.lng,
              player.homeAnchor.lat,
              player.homeAnchor.lng
            ) > 12 &&
            isVisible(player.homeAnchor.lat, player.homeAnchor.lng) && (
              <AdvancedMarker
                position={{ lat: player.homeAnchor.lat, lng: player.homeAnchor.lng }}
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

          {/* Pulsing destination beacon */}
          {activeDest && (
            <AdvancedMarker position={activeDest} zIndex={14}>
              <div
                className="pointer-events-none flex h-6 w-6 items-center justify-center"
                aria-hidden="true"
              >
                <div className="h-4 w-4 border-2 border-amber-200 bg-teal-500/45 shadow-md animate-dest-beacon" />
              </div>
            </AdvancedMarker>
          )}

          {/* Ground Pickups (streamed within 244m) */}
          {player &&
            scene.pickups.map((pk) => {
              if (player.collectedPickups.includes(pk.id)) return null;
              if (pk.secretOnly && !player.activatedLevers.includes(pk.secretLeverId ?? 'lever_pier_valve')) {
                return null;
              }
              const pos = tileToGps(scene, pk.x, pk.y);
              if (!isVisible(pos.lat, pos.lng)) return null;
              return (
                <AdvancedMarker key={pk.id} position={pos} title={pk.name} zIndex={12}>
                  <button
                    type="button"
                    onClick={() => startWalkToGps(pos)}
                    className="cursor-pointer transition-transform hover:scale-110"
                    aria-label={`Walk to collect ${pk.name}`}
                  >
                    <PixelPickupSprite kind={pk.kind} />
                  </button>
                </AdvancedMarker>
              );
            })}

          {/* Cycling Hazards (streamed within 244m) */}
          {player &&
            scene.hazards.map((haz) => {
              const disabled = Boolean(haz.disabledByLeverId && player.activatedLevers.includes(haz.disabledByLeverId));
              if (disabled) return null;
              const phase = getHazardPhase(haz, animSec, false);
              if (phase === 'idle' || phase === 'disabled') return null;
              const pos = tileToGps(scene, haz.x, haz.y);
              if (!isVisible(pos.lat, pos.lng)) return null;
              return (
                <AdvancedMarker key={haz.id} position={pos} title={`${haz.name} (${phase})`} zIndex={15}>
                  <PixelHazardSprite kind={haz.kind} phase={phase} />
                </AdvancedMarker>
              );
            })}

          {/* Fixed Interactive Levers (streamed within 244m) */}
          {player &&
            scene.levers.map((lever) => {
              const pos = tileToGps(scene, lever.x, lever.y);
              if (!isVisible(pos.lat, pos.lng)) return null;
              const pulled = player.activatedLevers.includes(lever.id);
              return (
                <AdvancedMarker key={lever.id} position={pos} title={lever.name} zIndex={22}>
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

          {/* Authored Harbor Plaza Signal Nodes (streamed within 244m) */}
          {scene.nodes.map((node) => {
            if (
              node.secretOnly &&
              (!player || !player.activatedLevers.includes(node.secretLeverId ?? 'lever_pier_valve'))
            ) {
              return null;
            }
            const pos = tileToGps(scene, node.x, node.y);
            if (!isVisible(pos.lat, pos.lng)) return null;
            const ready = !player || (player.nodeCooldowns[node.id] ?? 0) <= serverNow;
            return (
              <AdvancedMarker key={node.id} position={pos} title={`${node.name} (Tier ${node.tier})`} zIndex={25}>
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

          {/* Worldwide Procedural Landmarks (dynamically streamed within 244m anywhere on Earth) */}
          {worldStreamNodes.map((node) => {
            if (!isVisible(node.lat, node.lng)) return null;
            const ready = !player || (player.nodeCooldowns[node.id] ?? 0) <= serverNow;
            return (
              <AdvancedMarker
                key={node.id}
                position={{ lat: node.lat, lng: node.lng }}
                title={`${node.name} (Tier ${node.tier})`}
                zIndex={24}
              >
                <button
                  type="button"
                  onClick={() => onNodeClick(node)}
                  className="flex flex-col items-center gap-0.5 cursor-pointer group"
                  aria-label={`Gather ${node.name}`}
                >
                  <div className="transition-transform group-hover:scale-110">
                    <PixelNodeSprite kind={node.kind} ready={ready} />
                  </div>
                  <span className="rounded bg-[#2B241C]/88 px-1.5 py-0.5 text-[10px] font-medium text-amber-100 border border-amber-400/40 whitespace-nowrap shadow">
                    {node.name}
                  </span>
                </button>
              </AdvancedMarker>
            );
          })}

          {/* NPCs (streamed within 244m) */}
          {scene.npcs.map((npc) => {
            const pos = tileToGps(scene, npc.x, npc.y);
            if (!isVisible(pos.lat, pos.lng)) return null;
            return (
              <AdvancedMarker key={npc.id} position={pos} title={`${npc.name} — ${npc.title}`} zIndex={20}>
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
            );
          })}

          {/* Patrolling Enemies (streamed within 244m) */}
          {player &&
            scene.enemies.map((enemy) => {
              const respawnAt = player.clearedEnemies[enemy.id] ?? 0;
              if (respawnAt > serverNow) return null;
              const p = getEnemyPosition(enemy.waypoints, enemy.speed, animSec);
              const pos = tileToGps(scene, p.x, p.y);
              if (!isVisible(pos.lat, pos.lng)) return null;
              return (
                <AdvancedMarker key={enemy.id} position={pos} title={`${enemy.name} — click to EMP tag`} zIndex={26}>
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

          {/* Live Online Multiplayer Peers (streamed within 244m anywhere on Earth) */}
          {peers.map((peer) => {
            const meta = CLASS_META[peer.classId];
            const rs = peerRenderMap[peer.playerId];
            const target = getPeerTargetGps(peer);
            const pLat = rs ? rs.lat : target.lat;
            const pLng = rs ? rs.lng : target.lng;
            if (!isVisible(pLat, pLng)) return null;
            return (
              <AdvancedMarker
                key={peer.playerId}
                position={{ lat: pLat, lng: pLng }}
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

          {/* Player Explorer strictly centered on screen */}
          {player && (
            <AdvancedMarker position={playerRenderGps} title={player.displayName} zIndex={40}>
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

      {/* Minimal map controls (Zoom +/- clamped to 244m, Reset View, Satellite/Labels, Pixel RPG filter) */}
      {!isTitleMode && (
        <div className="pointer-events-auto absolute left-3 bottom-24 sm:left-4 sm:bottom-24 z-20 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: 0.5 }))}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: -0.5 }))}
            aria-label="Zoom out (max 244m view)"
            title="Zoom out (locked at 244m horizon)"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setRecenterSignal((n) => n + 1)}
            aria-label="Reset camera view"
            title="Reset camera angle & zoom"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Crosshair className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleMapLayer}
            aria-label="Toggle street labels"
            title={mapLayer === 'satellite' ? 'Show street labels (Hybrid)' : 'Pure Satellite view'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-800 shadow-sm hover:bg-white cursor-pointer"
          >
            <Layers className={`h-4 w-4 ${mapLayer === 'hybrid' ? 'text-blue-700' : 'text-slate-700'}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setPixelFilter((v) => !v)}
            aria-label="Toggle pixel RPG filter"
            title={pixelFilter ? 'Disable Pixel RPG filter' : 'Enable Pixel RPG filter'}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm cursor-pointer ${
              pixelFilter
                ? 'border-amber-600 bg-amber-100/95 text-amber-900 hover:bg-amber-200'
                : 'border-[#CFC0A3] bg-[#FFFDF8]/95 text-slate-600 hover:bg-white'
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="mt-0.5 rounded bg-[#2B241C]/90 px-1.5 py-0.5 font-mono-num text-[9px] font-semibold text-amber-200 border border-amber-400/40 whitespace-nowrap shadow">
            {VIEW_RADIUS_METERS}m
          </span>
        </div>
      )}
    </div>
  );
}
