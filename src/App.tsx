/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CatchUpModal } from './components/CatchUpModal';
import { GearDrawer } from './components/GearDrawer';
import { type ActiveDrawer, HudOverlay } from './components/HudOverlay';
import { QuestsDrawer } from './components/QuestsDrawer';
import { SettingsModal } from './components/SettingsModal';
import { SignalsDrawer } from './components/SignalsDrawer';
import { SkillsDrawer } from './components/SkillsDrawer';
import { SocialDrawer } from './components/SocialDrawer';
import { TitleScreen } from './components/TitleScreen';
import { apiClient, getOrCreatePlayerId } from './game/apiClient';
import { soundEngine } from './game/audio';
import { IsoWorldEngine } from './game/isoEngine';
import { gpsToTile } from './shared/gameMath';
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

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<IsoWorldEngine | null>(null);
  const playerRef = useRef<PlayerState | null>(null);
  const playerIdRef = useRef<string>('explorer-default');
  const gpsWatchRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const serverOffsetRef = useRef<number>(0);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scene, setScene] = useState<SceneDef>(() => getSceneById(DEFAULT_SCENE_ID));
  const sceneRef = useRef<SceneDef>(scene);
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [density, setDensity] = useState<DensitySnapshot | null>(null);
  const [peers, setPeers] = useState<PeerMarker[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [localPos, setLocalPos] = useState<{ x: number; y: number }>({ x: 7, y: 7 });
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [activeNpc, setActiveNpc] = useState<NpcDef | null>(null);
  const [npcLineIdx, setNpcLineIdx] = useState(0);
  const [catchUp, setCatchUp] = useState<OfflineCatchUp | null>(null);
  const [blinkMode, setBlinkMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isPortraitFrame, setIsPortraitFrame] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('Using click-to-move / keyboard GPS emulation.');
  const [toast, setToast] = useState<string | null>(null);
  const [serverNow, setServerNow] = useState<number>(() => Date.now());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const applyServerResponse = useCallback(
    (res: WorldResponse, feedbackPos?: { x: number; y: number }) => {
      serverOffsetRef.current = res.serverTime - Date.now();
      setServerNow(res.serverTime);
      setScene(res.scene);
      sceneRef.current = res.scene;
      setPlayer(res.player);
      setDensity(res.density);
      if (res.peers) setPeers(res.peers);
      if (res.chat) setChat(res.chat);
      playerRef.current = res.player;
      engineRef.current?.syncState(res.scene, res.player, res.serverTime, res.peers);

      if (res.conflict) {
        showToast(res.message ?? 'Synced with latest server state.');
      } else if (res.message) {
        showToast(res.message);
      }

      if (res.reward) {
        const px = feedbackPos?.x ?? res.player.x;
        const py = feedbackPos?.y ?? res.player.y;
        if (res.reward.xpGained > 0) {
          engineRef.current?.spawnPopup(px, py, `+${res.reward.xpGained} XP`, '#0F766E');
        }
        if (res.reward.goldGained > 0) {
          engineRef.current?.spawnPopup(px, py - 0.35, `+${res.reward.goldGained}g`, '#B45309');
        }
        if (res.reward.leveledUp || res.reward.skillsLeveled.length > 0) {
          soundEngine.levelUp();
          engineRef.current?.spawnBurst(res.player.x, res.player.y, '#D97706', 24);
          showToast(res.reward.leveledUp ? `Level ${res.player.level} reached!` : `${res.reward.headline} · Skill Up!`);
        } else {
          showToast(`${res.reward.headline} · ${res.reward.detail}`);
        }
      }
    },
    [showToast]
  );

  // Tick HUD countdowns every second smoothly while playing
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => {
      setServerNow(Date.now() + serverOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Real-time dedicated server stream (SSE) for instant peers, chat, density, and world events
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
          setChat(res.chat);
          setPeers(filterPeers(res.peers));
        } catch {
          // ignore transient reconnect failure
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
          // ignore malformed payload
        }
      });
      source.addEventListener('peers', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { peers: PeerMarker[]; serverTime?: number };
          const filtered = filterPeers(data.peers ?? []);
          setPeers(filtered);
          if (playerRef.current) {
            engineRef.current?.syncState(sceneRef.current, playerRef.current, data.serverTime ?? Date.now(), filtered);
          }
        } catch {
          // ignore
        }
      });
      source.addEventListener('chat', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { chat: ChatMessage[] };
          if (Array.isArray(data.chat)) setChat(data.chat);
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
      source.onerror = () => {
        startFallbackPoll();
      };
    } catch {
      startFallbackPoll();
    }

    return () => {
      source?.close();
      if (fallbackId !== null) window.clearInterval(fallbackId);
    };
  }, [phase, showToast]);

  // Trigger resize when toggling desktop portrait preview frame
  useEffect(() => {
    const t = window.setTimeout(() => engineRef.current?.handleResize(), 40);
    return () => window.clearTimeout(t);
  }, [isPortraitFrame]);

  // Initialize isolated 60fps isometric canvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    playerIdRef.current = getOrCreatePlayerId();

    const engine = new IsoWorldEngine(canvas, getSceneById(DEFAULT_SCENE_ID), {
      onMoveCommit: async (x, y, isBlink) => {
        const current = playerRef.current;
        if (!current) return;
        try {
          if (isBlink) {
            soundEngine.blink();
            setBlinkMode(false);
          }
          const res = await apiClient.move(playerIdRef.current, x, y, current.revision, isBlink);
          applyServerResponse(res, { x, y });
        } catch {
          showToast('Connection interrupted while syncing move.');
        }
      },
      onNodeClick: async (node: SignalNodeDef) => {
        const current = playerRef.current;
        if (!current) return;
        setBusy(true);
        try {
          const res = await apiClient.gather(playerIdRef.current, node.id, current.revision);
          if (res.reward) {
            soundEngine.gather(res.reward.critical);
            engineRef.current?.spawnBurst(
              node.x,
              node.y,
              node.kind === 'bluetooth' ? '#1D4ED8' : node.kind === 'wifi' ? '#0F766E' : '#D97706',
              res.reward.critical ? 24 : 14
            );
          } else {
            soundEngine.tap();
          }
          applyServerResponse(res, { x: node.x, y: node.y });
        } catch {
          showToast('Could not reach server to gather.');
        } finally {
          setBusy(false);
        }
      },
      onLeverClick: async (lever: LeverDef) => {
        const current = playerRef.current;
        if (!current) return;
        setBusy(true);
        try {
          const res = await apiClient.flipLever(playerIdRef.current, lever.id, current.revision);
          if (res.reward) {
            soundEngine.lever();
            engineRef.current?.spawnBurst(lever.x, lever.y, '#047857', 22);
          }
          applyServerResponse(res, { x: lever.x, y: lever.y });
        } finally {
          setBusy(false);
        }
      },
      onNpcClick: (npc: NpcDef) => {
        soundEngine.tap();
        setActiveNpc(npc);
        setNpcLineIdx(0);
      },
      onEnemyClick: async (enemy: EnemyPatrolDef) => {
        const current = playerRef.current;
        if (!current) return;
        setBusy(true);
        try {
          const res = await apiClient.clearEnemy(playerIdRef.current, enemy.id, current.revision);
          if (res.reward) {
            soundEngine.signalPulse();
          }
          applyServerResponse(res);
        } finally {
          setBusy(false);
        }
      },
      onHazardTrigger: async (sourceName: string, damage: number) => {
        const current = playerRef.current;
        if (!current) return;
        soundEngine.hit();
        engineRef.current?.triggerHitFeedback();
        try {
          const res = await apiClient.hazardHit(playerIdRef.current, sourceName, damage, current.revision);
          applyServerResponse(res);
        } catch {
          // ignore transient hit error
        }
      },
      onLocalPositionChange: (x, y) => {
        setLocalPos({ x, y });
      },
      onStepSound: () => soundEngine.step(),
    });

    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
      if (gpsWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
      }
    };
  }, [applyServerResponse, showToast]);

  const handleStart = useCallback(async () => {
    setLoading(true);
    soundEngine.tap();
    try {
      const res = await apiClient.startSession(playerIdRef.current);
      applyServerResponse(res);
      setLocalPos({ x: res.player.x, y: res.player.y });
      if (res.catchUp) setCatchUp(res.catchUp);
      engineRef.current?.setTitleMode(false);
      setPhase('playing');
    } catch {
      showToast('Server unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [applyServerResponse, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        void handleStart();
        return;
      }
      if (e.key === 'Escape') {
        if (activeNpc) setActiveNpc(null);
        else if (activeDrawer) setActiveDrawer(null);
        else if (blinkMode) {
          setBlinkMode(false);
          engineRef.current?.setBlinkMode(false);
        } else if (phase === 'playing') {
          setActiveDrawer('settings');
        }
      }
      if (e.key.toLowerCase() === 't' && phase === 'playing' && (playerRef.current?.items.blinkTether ?? 0) > 0) {
        const next = !blinkMode;
        setBlinkMode(next);
        engineRef.current?.setBlinkMode(next);
        showToast(next ? 'Blink active — tap any tile within 5.5 tiles.' : 'Blink canceled.');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, activeDrawer, activeNpc, blinkMode, handleStart, showToast]);

  const handleToggleGps = () => {
    if (gpsActive) {
      if (gpsWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      setGpsActive(false);
      setGpsStatus('Switched back to click-to-move / keyboard emulation.');
      return;
    }

    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable in this browser. Emulation remains active.');
      return;
    }

    setGpsStatus('Requesting device GPS permission…');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsActive(true);
        setGpsStatus(`Live GPS lock (±${Math.round(pos.coords.accuracy)}m).`);
        const mapped = gpsToTile(scene, pos.coords.latitude, pos.coords.longitude);
        engineRef.current?.walkToTile(Math.round(mapped.x), Math.round(mapped.y));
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
      if (res.reward) {
        soundEngine.signalPulse();
        engineRef.current?.spawnBurst(current.x, current.y, '#1D4ED8', 18);
      }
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
    engineRef.current?.setBlinkMode(false);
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
    } finally {
      setBusy(false);
    }
  };

  const toggleBlink = () => {
    const next = !blinkMode;
    setBlinkMode(next);
    engineRef.current?.setBlinkMode(next);
    showToast(next ? 'Blink active — tap any walkable tile within 5.5 tiles.' : 'Blink canceled.');
  };

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden bg-slate-200 ${
        isPortraitFrame ? 'flex items-center justify-center' : ''
      }`}
    >
      {/* Isolated viewport container (full screen or desktop portrait preview) */}
      <div
        className={`relative overflow-hidden bg-[#E5ECE8] ${
          isPortraitFrame
            ? 'h-[min(812px,96vh)] w-[min(390px,96vw)] rounded-3xl border-4 border-slate-800 shadow-2xl'
            : 'h-full w-full'
        }`}
      >
        <canvas
          ref={canvasRef}
          className={`block h-full w-full ${blinkMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
        />

        {phase === 'title' && <TitleScreen loading={loading} onStart={handleStart} />}

        {phase === 'playing' && player && density && (
          <HudOverlay
            scene={scene}
            player={player}
            density={density}
            peers={peers}
            localPos={localPos}
            serverNow={serverNow}
            activeDrawer={activeDrawer}
            blinkMode={blinkMode}
            gpsActive={gpsActive}
            isPortraitFrame={isPortraitFrame}
            toast={toast}
            onSelectDrawer={setActiveDrawer}
            onToggleBlink={toggleBlink}
            onQuickGather={async (node) => {
              const current = playerRef.current;
              if (!current) return;
              setBusy(true);
              try {
                const res = await apiClient.gather(playerIdRef.current, node.id, current.revision);
                if (res.reward) {
                  soundEngine.gather(res.reward.critical);
                  engineRef.current?.spawnBurst(node.x, node.y, '#0F766E', 16);
                }
                applyServerResponse(res, { x: node.x, y: node.y });
              } finally {
                setBusy(false);
              }
            }}
            onQuickLever={async (lever) => {
              const current = playerRef.current;
              if (!current) return;
              setBusy(true);
              try {
                const res = await apiClient.flipLever(playerIdRef.current, lever.id, current.revision);
                if (res.reward) {
                  soundEngine.lever();
                  engineRef.current?.spawnBurst(lever.x, lever.y, '#047857', 22);
                }
                applyServerResponse(res, { x: lever.x, y: lever.y });
              } finally {
                setBusy(false);
              }
            }}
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
            peers={peers}
            chat={chat}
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
            muted={muted}
            isPortraitFrame={isPortraitFrame}
            onToggleMute={() => setMuted(soundEngine.toggleMute())}
            onTogglePortraitFrame={() => setIsPortraitFrame((v) => !v)}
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
