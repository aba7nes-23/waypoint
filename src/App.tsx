/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { type User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { CatchUpModal } from './components/CatchUpModal';
import { GearDrawer } from './components/GearDrawer';
import { HudOverlay, type ActiveDrawer } from './components/HudOverlay';
import { OrientationGuard } from './components/OrientationGuard';
import { QuestsDrawer } from './components/QuestsDrawer';
import { SatelliteWorldMap } from './components/SatelliteWorldMap';
import { SettingsModal } from './components/SettingsModal';
import { SignalsDrawer } from './components/SignalsDrawer';
import { SkillsDrawer } from './components/SkillsDrawer';
import { SocialDrawer } from './components/SocialDrawer';
import { TitleScreen } from './components/TitleScreen';
import { auth, googleProvider } from './firebase/config';
import {
  publishRealmPresence,
  removeRealmPresence,
  sendRealmChatMessage,
  subscribeRealmChat,
  subscribeRealmPresence,
  syncPlayerCloudSave,
} from './firebase/multiplayer';
import { apiClient, getOrCreatePlayerId } from './game/apiClient';
import { soundEngine } from './game/audio';
import { useDeviceOrientation } from './game/orientation';
import { gpsToWorldTile } from './shared/gameMath';
import { DEFAULT_SCENE_ID, getSceneById } from './shared/scene';
import type {
  ChatMessage,
  DensitySnapshot,
  EnemyPatrolDef,
  ExplorerClass,
  LeverDef,
  NpcDef,
  OfflineCatchUp,
  PeerMarker,
  PlayerState,
  RealmId,
  SceneDef,
  SignalNodeDef,
  SignalSource,
  ToolItemId,
  WorldResponse,
} from './shared/types';

type GamePhase = 'title' | 'playing';

function tryReadLoginGps(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 3000, maximumAge: 30000 }
    );
  });
}

export default function App() {
  const playerRef = useRef<PlayerState | null>(null);
  const playerIdRef = useRef<string>('explorer-default');
  const gpsWatchRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const serverOffsetRef = useRef<number>(0);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const lastPresenceRealmRef = useRef<RealmId | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scene, setScene] = useState<SceneDef>(() => getSceneById(DEFAULT_SCENE_ID));
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [density, setDensity] = useState<DensitySnapshot | null>(null);
  const [ssePeers, setSsePeers] = useState<PeerMarker[]>([]);
  const [fsPeers, setFsPeers] = useState<PeerMarker[]>([]);
  const [sseChat, setSseChat] = useState<ChatMessage[]>([]);
  const [fsChat, setFsChat] = useState<ChatMessage[]>([]);
  const [localPos, setLocalPos] = useState<{ x: number; y: number }>({ x: 7, y: 7 });
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [activeNpc, setActiveNpc] = useState<NpcDef | null>(null);
  const [npcLineIdx, setNpcLineIdx] = useState(0);
  const [catchUp, setCatchUp] = useState<OfflineCatchUp | null>(null);
  const [blinkMode, setBlinkMode] = useState(false);
  const [mapLayer, setMapLayer] = useState<'satellite' | 'hybrid'>('satellite');
  const [muted, setMuted] = useState(false);
  const [isPortraitFrame, setIsPortraitFrame] = useState(false);
  const orientation = useDeviceOrientation();
  const effectivePortraitFrame = orientation.deviceClass === 'mobile' ? false : isPortraitFrame;
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('Using click-to-move GPS emulation on Satellite view.');
  const [toast, setToast] = useState<string | null>(null);
  const [serverNow, setServerNow] = useState<number>(() => Date.now());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Listen for Google Maps Demo Key quota / auth events (Case A)
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Initialize guest fallback ID + Firebase Auth state listener
  useEffect(() => {
    playerIdRef.current = getOrCreatePlayerId();
    const unsub = onAuthStateChanged(auth, (user) => {
      setGoogleUser(user);
      if (user) {
        playerIdRef.current = user.uid;
      } else {
        playerIdRef.current = getOrCreatePlayerId();
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Debounced Firestore cloud save + live realm presence update (never per-frame)
  const scheduleCloudSync = useCallback((nextPlayer: PlayerState) => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    if (cloudSyncTimerRef.current !== null) window.clearTimeout(cloudSyncTimerRef.current);
    cloudSyncTimerRef.current = window.setTimeout(() => {
      cloudSyncTimerRef.current = null;
      void publishRealmPresence(nextPlayer).catch(() => {});
      void syncPlayerCloudSave(nextPlayer).catch(() => {});
    }, 1200);
  }, []);

  const applyServerResponse = useCallback(
    (res: WorldResponse) => {
      serverOffsetRef.current = res.serverTime - Date.now();
      setServerNow(res.serverTime);
      setScene(res.scene);
      setPlayer(res.player);
      setDensity(res.density);
      if (res.peers) setSsePeers(res.peers.filter((p) => p.playerId !== playerIdRef.current));
      if (res.chat) setSseChat(res.chat);
      playerRef.current = res.player;
      setLocalPos({ x: res.player.x, y: res.player.y });
      scheduleCloudSync(res.player);

      if (res.conflict) {
        showToast(res.message ?? 'Synced with latest server state.');
      } else if (res.message) {
        showToast(res.message);
      }

      if (res.reward) {
        if (res.reward.leveledUp || res.reward.skillsLeveled.length > 0) {
          soundEngine.levelUp();
          showToast(res.reward.leveledUp ? `Level ${res.player.level} reached!` : `${res.reward.headline} · Skill Up!`);
        } else {
          showToast(`${res.reward.headline} · ${res.reward.detail}`);
        }
      }
    },
    [showToast, scheduleCloudSync]
  );

  // Tick HUD countdowns every second while playing
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => {
      setServerNow(Date.now() + serverOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Real-time dedicated server stream (SSE) for density, world events, and fallback peers/chat
  useEffect(() => {
    if (phase !== 'playing') return;
    const pid = playerIdRef.current;
    let source: EventSource | null = null;
    let fallbackId: number | null = null;

    const filterPeers = (list: PeerMarker[]) => list.filter((p) => p.playerId !== pid);

    const startFallbackPoll = () => {
      if (fallbackId !== null) return;
      fallbackId = window.setInterval(async () => {
        try {
          const res = await apiClient.fetchChat(pid);
          setSseChat(res.chat);
          setSsePeers(filterPeers(res.peers));
        } catch {
          // ignore transient reconnect error
        }
      }, 10000);
    };

    try {
      source = new EventSource(`/api/stream?playerId=${encodeURIComponent(pid)}`);
      source.addEventListener('welcome', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { serverTime?: number };
          if (data.serverTime) serverOffsetRef.current = data.serverTime - Date.now();
        } catch {
          // ignore
        }
      });
      source.addEventListener('peers', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { peers: PeerMarker[] };
          setSsePeers(filterPeers(data.peers ?? []));
        } catch {
          // ignore
        }
      });
      source.addEventListener('chat', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { chat: ChatMessage[] };
          if (Array.isArray(data.chat)) setSseChat(data.chat);
        } catch {
          // ignore
        }
      });
      source.addEventListener('density', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { density: DensitySnapshot };
          if (data.density) setDensity(data.density);
        } catch {
          // ignore
        }
      });
      source.addEventListener('world_event', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { worldEvent?: { label: string; bonusText: string } };
          if (data.worldEvent) {
            showToast(`${data.worldEvent.label} · ${data.worldEvent.bonusText}`);
          }
        } catch {
          // ignore
        }
      });
      source.onerror = () => startFallbackPoll();
    } catch {
      startFallbackPoll();
    }

    return () => {
      source?.close();
      if (fallbackId !== null) window.clearInterval(fallbackId);
    };
  }, [phase, showToast]);

  // Live Firestore real-time multiplayer presence & realm chat (only when signed in with Google)
  const activeRealmId = player?.realmId ?? null;
  const authUid = googleUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !authUid || phase !== 'playing' || !activeRealmId) {
      setFsPeers([]);
      setFsChat([]);
      return;
    }

    if (lastPresenceRealmRef.current && lastPresenceRealmRef.current !== activeRealmId) {
      void removeRealmPresence(lastPresenceRealmRef.current);
    }
    lastPresenceRealmRef.current = activeRealmId;

    if (playerRef.current) {
      void publishRealmPresence(playerRef.current).catch(() => {});
    }

    const unsubPeers = subscribeRealmPresence(activeRealmId, authUid, setFsPeers);
    const unsubChat = subscribeRealmChat(activeRealmId, setFsChat);

    return () => {
      unsubPeers();
      unsubChat();
    };
  }, [authReady, authUid, phase, activeRealmId]);

  // Merge Firestore live peers (preferred for Google online players) with SSE peers
  const mergedPeers = (() => {
    const byId = new Map<string, PeerMarker>();
    for (const p of ssePeers) {
      if (p.playerId !== playerIdRef.current) byId.set(p.playerId, p);
    }
    for (const p of fsPeers) {
      if (p.playerId !== playerIdRef.current) byId.set(p.playerId, p);
    }
    return [...byId.values()];
  })();

  // Merge chat messages (prefer Firestore live stream when signed in, else SSE realm chat)
  const mergedChat = googleUser && fsChat.length > 0 ? fsChat : sseChat;

  const enterWorldWithId = useCallback(
    async (id: string, displayName?: string) => {
      setLoading(true);
      soundEngine.tap();
      try {
        playerIdRef.current = id;
        const gpsSpot = await tryReadLoginGps();
        const res = await apiClient.startSession(
          id,
          displayName,
          gpsSpot ? { lat: gpsSpot.lat, lng: gpsSpot.lng, source: 'gps' } : undefined
        );
        applyServerResponse(res);
        setLocalPos({ x: res.player.x, y: res.player.y });
        if (res.catchUp) setCatchUp(res.catchUp);
        setPhase('playing');
      } catch {
        showToast('Server unavailable. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [applyServerResponse, showToast]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      setGoogleUser(user);
      const friendlyName = (user.displayName ?? user.email?.split('@')[0] ?? 'Explorer').slice(0, 22);
      await enterWorldWithId(user.uid, friendlyName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in canceled.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed before completing.');
      } else {
        setAuthError('Could not complete Google sign-in. You can retry or continue as Guest.');
      }
    } finally {
      setLoading(false);
    }
  }, [enterWorldWithId]);

  const handleStartSignedIn = useCallback(async () => {
    if (googleUser) {
      const friendlyName = (googleUser.displayName ?? googleUser.email?.split('@')[0] ?? 'Explorer').slice(0, 22);
      await enterWorldWithId(googleUser.uid, friendlyName);
    } else {
      await enterWorldWithId(getOrCreatePlayerId());
    }
  }, [googleUser, enterWorldWithId]);

  const handleSignOut = useCallback(async () => {
    try {
      await apiClient.logout(playerIdRef.current);
    } catch {
      // non-fatal during sign-out cleanup
    }
    if (lastPresenceRealmRef.current) {
      await removeRealmPresence(lastPresenceRealmRef.current);
      lastPresenceRealmRef.current = null;
    }
    await signOut(auth);
    setActiveDrawer(null);
    setPhase('title');
    setFsPeers([]);
    setFsChat([]);
    setBlinkMode(false);
    showToast('Logged out. Your character will spawn where you log on next.');
  }, [showToast]);

  const handleGuestLogout = useCallback(async () => {
    try {
      await apiClient.logout(playerIdRef.current);
    } catch {
      // non-fatal during logout
    }
    setActiveDrawer(null);
    setPhase('title');
    setBlinkMode(false);
    showToast('Logged out. Your character will spawn where you log on next.');
  }, [showToast]);

  // Global keyboard shortcuts (Escape + T for Blink)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        if (activeNpc) setActiveNpc(null);
        else if (activeDrawer) setActiveDrawer(null);
        else if (blinkMode) setBlinkMode(false);
        else if (phase === 'playing') setActiveDrawer('settings');
      }
      if (e.key.toLowerCase() === 't' && phase === 'playing' && (playerRef.current?.items.blinkTether ?? 0) > 0) {
        setBlinkMode((prev) => {
          const next = !prev;
          showToast(next ? 'Blink active — tap anywhere on the map within 5.5 tiles.' : 'Blink canceled.');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, activeDrawer, activeNpc, blinkMode, showToast]);

  const handleMoveCommit = useCallback(
    async (x: number, y: number, isBlink: boolean, lat?: number, lng?: number) => {
      const current = playerRef.current;
      if (!current) return;
      try {
        if (isBlink) {
          soundEngine.blink();
          setBlinkMode(false);
        }
        const res = await apiClient.move(playerIdRef.current, x, y, current.revision, isBlink, lat, lng);
        applyServerResponse(res);
      } catch {
        showToast('Connection interrupted while syncing move.');
      }
    },
    [applyServerResponse, showToast]
  );

  const handleNodeClick = useCallback(
    async (node: SignalNodeDef) => {
      const current = playerRef.current;
      if (!current) return;
      setBusy(true);
      try {
        const res = await apiClient.gather(playerIdRef.current, node.id, current.revision);
        if (res.reward) soundEngine.gather(res.reward.critical);
        else soundEngine.tap();
        applyServerResponse(res);
      } catch {
        showToast('Could not reach server to gather.');
      } finally {
        setBusy(false);
      }
    },
    [applyServerResponse, showToast]
  );

  const handleLeverClick = useCallback(
    async (lever: LeverDef) => {
      const current = playerRef.current;
      if (!current) return;
      setBusy(true);
      try {
        const res = await apiClient.flipLever(playerIdRef.current, lever.id, current.revision);
        if (res.reward) soundEngine.lever();
        applyServerResponse(res);
      } finally {
        setBusy(false);
      }
    },
    [applyServerResponse]
  );

  const handleEnemyClick = useCallback(
    async (enemy: EnemyPatrolDef) => {
      const current = playerRef.current;
      if (!current) return;
      setBusy(true);
      try {
        const res = await apiClient.clearEnemy(playerIdRef.current, enemy.id, current.revision);
        if (res.reward) soundEngine.signalPulse();
        applyServerResponse(res);
      } finally {
        setBusy(false);
      }
    },
    [applyServerResponse]
  );

  const handleHazardTrigger = useCallback(
    async (sourceName: string, damage: number) => {
      const current = playerRef.current;
      if (!current) return;
      soundEngine.hit();
      try {
        const res = await apiClient.hazardHit(playerIdRef.current, sourceName, damage, current.revision);
        applyServerResponse(res);
      } catch {
        // ignore transient error
      }
    },
    [applyServerResponse]
  );

  const handleToggleGps = () => {
    if (gpsActive) {
      if (gpsWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      setGpsActive(false);
      setGpsStatus('Switched back to click-to-move emulation.');
      return;
    }

    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable in this browser. Click-to-move remains active.');
      return;
    }

    setGpsStatus('Requesting device GPS permission…');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsActive(true);
        setGpsStatus(`Live GPS lock (±${Math.round(pos.coords.accuracy)}m).`);
        const mapped = gpsToWorldTile(scene, pos.coords.latitude, pos.coords.longitude);
        void handleMoveCommit(
          Number(mapped.x.toFixed(2)),
          Number(mapped.y.toFixed(2)),
          false,
          pos.coords.latitude,
          pos.coords.longitude
        );
      },
      () => {
        setGpsActive(false);
        setGpsStatus('GPS permission denied or unavailable. Click-to-move remains active.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    gpsWatchRef.current = watchId;
  };

  const handleLogSignal = async (source: SignalSource, btCount: number, wifiCount: number) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.logSignal(playerIdRef.current, source, btCount, wifiCount, current.revision);
      if (res.reward) soundEngine.signalPulse();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleCraft = async (recipeId: string) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.craft(playerIdRef.current, recipeId, current.revision);
      if (res.reward) soundEngine.gather(false);
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleUseItem = async (itemId: ToolItemId) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.useItem(playerIdRef.current, itemId, current.revision);
      soundEngine.signalPulse();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleClaimQuest = async (questId: string) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.claimQuest(playerIdRef.current, questId, current.revision);
      if (res.reward) soundEngine.levelUp();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleStartSprint = async () => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.startChallenge(playerIdRef.current, current.revision);
      soundEngine.signalPulse();
      applyServerResponse(res);
      setActiveDrawer(null);
    } finally {
      setBusy(false);
    }
  };

  const handleClaimBonusSupply = async () => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.claimBonusSupply(playerIdRef.current, current.revision);
      if (res.reward) soundEngine.gather(true);
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (name: string) => {
    const current = playerRef.current;
    if (!current) return;
    const res = await apiClient.updateProfile(playerIdRef.current, name, current.revision);
    applyServerResponse(res);
  };

  const handleReset = async () => {
    const res = await apiClient.resetPlayer(playerIdRef.current);
    applyServerResponse(res);
    setLocalPos({ x: res.player.x, y: res.player.y });
    setActiveDrawer(null);
    setBlinkMode(false);
  };

  const handleSelectClass = async (classId: ExplorerClass) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.selectClass(playerIdRef.current, classId, current.revision);
      soundEngine.tap();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectRealm = async (realmId: RealmId) => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.selectRealm(playerIdRef.current, realmId, current.revision);
      soundEngine.signalPulse();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMount = async () => {
    const current = playerRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const res = await apiClient.toggleMount(playerIdRef.current, current.revision);
      soundEngine.tap();
      applyServerResponse(res);
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (text: string) => {
    setBusy(true);
    try {
      const res = await apiClient.sendChat(playerIdRef.current, text);
      applyServerResponse(res);
      if (auth.currentUser && auth.currentUser.emailVerified && playerRef.current) {
        await sendRealmChatMessage(playerRef.current, text);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleBlink = () => {
    setBlinkMode((prev) => {
      const next = !prev;
      showToast(next ? 'Blink active — tap anywhere on the map within 5.5 tiles.' : 'Blink canceled.');
      return next;
    });
  };

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden bg-slate-900 ${
        effectivePortraitFrame ? 'flex items-center justify-center' : ''
      }`}
    >
      {/* Orientation lock: mobile locked to portrait, tablet/PC/laptop default to landscape */}
      <OrientationGuard
        mustRotateToPortrait={orientation.mustRotateToPortrait}
        shouldSuggestLandscape={orientation.shouldSuggestLandscape}
      />

      {/* Case A: Google Maps Platform Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center fixed top-0 inset-x-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Full-screen Google Maps Satellite World */}
      <div
        className={`relative overflow-hidden ${
          effectivePortraitFrame
            ? 'h-[min(812px,96vh)] w-[min(390px,96vw)] rounded-3xl border-4 border-slate-800 shadow-2xl'
            : 'h-full w-full'
        }`}
      >
        <SatelliteWorldMap
          scene={scene}
          player={player}
          peers={mergedPeers}
          serverNow={serverNow}
          isTitleMode={phase === 'title'}
          blinkMode={blinkMode}
          mapLayer={mapLayer}
          onToggleMapLayer={() => setMapLayer((l) => (l === 'satellite' ? 'hybrid' : 'satellite'))}
          onMoveCommit={handleMoveCommit}
          onNodeClick={handleNodeClick}
          onLeverClick={handleLeverClick}
          onNpcClick={(npc) => {
            soundEngine.tap();
            setActiveNpc(npc);
            setNpcLineIdx(0);
          }}
          onEnemyClick={handleEnemyClick}
          onHazardTrigger={handleHazardTrigger}
          onLocalPositionChange={(x, y) => setLocalPos({ x, y })}
          onStepSound={() => soundEngine.step()}
        />

        {phase === 'title' && (
          <TitleScreen
            loading={loading}
            authReady={authReady}
            googleUser={googleUser}
            authError={authError}
            onGoogleSignIn={handleGoogleSignIn}
            onEnterAsGuest={() => void enterWorldWithId(getOrCreatePlayerId())}
            onStart={handleStartSignedIn}
          />
        )}

        {phase === 'playing' && player && density && (
          <HudOverlay
            scene={scene}
            player={player}
            density={density}
            peers={mergedPeers}
            localPos={localPos}
            serverNow={serverNow}
            activeDrawer={activeDrawer}
            blinkMode={blinkMode}
            gpsActive={gpsActive}
            isPortraitFrame={effectivePortraitFrame || orientation.deviceClass === 'mobile'}
            toast={toast}
            onSelectDrawer={setActiveDrawer}
            onToggleBlink={toggleBlink}
            onQuickGather={handleNodeClick}
            onQuickLever={handleLeverClick}
            onQuickNpc={(npc) => {
              soundEngine.tap();
              setActiveNpc(npc);
              setNpcLineIdx(0);
            }}
          />
        )}

        {/* Active NPC Dialog Card */}
        {phase === 'playing' && activeNpc && (
          <div className="fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md rounded-2xl border border-slate-300 bg-white p-4 shadow-lg animate-drawer-up">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {activeNpc.name} <span className="font-normal text-slate-500">· {activeNpc.title}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {activeNpc.lines[npcLineIdx % activeNpc.lines.length]}
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2">
              {activeNpc.role === 'trader' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveNpc(null);
                    setActiveDrawer('gear');
                  }}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Open Trade Bench
                </button>
              )}
              {activeNpc.lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setNpcLineIdx((i) => (i + 1) % activeNpc.lines.length)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Next
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveNpc(null)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Drawers */}
        {phase === 'playing' && player && density && activeDrawer === 'skills' && (
          <SkillsDrawer player={player} density={density} onClose={() => setActiveDrawer(null)} />
        )}
        {phase === 'playing' && player && activeDrawer === 'gear' && (
          <GearDrawer
            player={player}
            serverNow={serverNow}
            busy={busy}
            onCraft={handleCraft}
            onUseItem={handleUseItem}
            onClaimBonusSupply={handleClaimBonusSupply}
            onClose={() => setActiveDrawer(null)}
          />
        )}
        {phase === 'playing' && player && density && activeDrawer === 'signals' && (
          <SignalsDrawer
            player={player}
            density={density}
            gpsActive={gpsActive}
            gpsStatus={gpsStatus}
            busy={busy}
            onToggleGps={handleToggleGps}
            onLogSignal={handleLogSignal}
            onClose={() => setActiveDrawer(null)}
          />
        )}
        {phase === 'playing' && player && activeDrawer === 'quests' && (
          <QuestsDrawer
            scene={scene}
            player={player}
            serverNow={serverNow}
            busy={busy}
            onClaimQuest={handleClaimQuest}
            onStartSprint={handleStartSprint}
            onClose={() => setActiveDrawer(null)}
          />
        )}
        {phase === 'playing' && player && activeDrawer === 'social' && (
          <SocialDrawer
            player={player}
            peers={mergedPeers}
            chat={mergedChat}
            busy={busy}
            onSelectClass={handleSelectClass}
            onSelectRealm={handleSelectRealm}
            onToggleMount={handleToggleMount}
            onSendChat={handleSendChat}
            onClose={() => setActiveDrawer(null)}
          />
        )}
        {phase === 'playing' && player && activeDrawer === 'settings' && (
          <SettingsModal
            player={player}
            googleUser={googleUser}
            muted={muted}
            isPortraitFrame={effectivePortraitFrame}
            deviceClass={orientation.deviceClass}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onLogout={handleGuestLogout}
            onToggleMute={() => setMuted(soundEngine.toggleMute())}
            onTogglePortraitFrame={() => {
              if (orientation.deviceClass === 'mobile') return;
              setIsPortraitFrame((v) => !v);
            }}
            onRename={handleRename}
            onReset={handleReset}
            onClose={() => setActiveDrawer(null)}
          />
        )}
        {catchUp && <CatchUpModal catchUp={catchUp} onDismiss={() => setCatchUp(null)} />}
      </div>
    </div>
  );
}
