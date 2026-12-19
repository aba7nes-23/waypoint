import {
  Backpack,
  Compass,
  Heart,
  MapPin,
  Radio,
  ScrollText,
  Settings,
  Shield,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { getGatherRadius, tileKey, xpForNextLevel } from '../shared/gameMath';
import type {
  ActiveBuff,
  DensitySnapshot,
  LeverDef,
  NpcDef,
  PeerMarker,
  PlayerState,
  SceneDef,
  SignalNodeDef,
} from '../shared/types';

export type ActiveDrawer = 'skills' | 'gear' | 'signals' | 'quests' | 'social' | 'settings' | null;

interface HudOverlayProps {
  scene: SceneDef;
  player: PlayerState;
  density: DensitySnapshot;
  peers: PeerMarker[];
  localPos: { x: number; y: number };
  serverNow: number;
  activeDrawer: ActiveDrawer;
  blinkMode: boolean;
  gpsActive: boolean;
  isPortraitFrame: boolean;
  toast: string | null;
  onSelectDrawer: (drawer: ActiveDrawer) => void;
  onToggleBlink: () => void;
  onQuickGather: (node: SignalNodeDef) => void;
  onQuickLever: (lever: LeverDef) => void;
  onQuickNpc: (npc: NpcDef) => void;
}

export function HudOverlay({
  scene,
  player,
  density,
  peers,
  localPos,
  serverNow,
  activeDrawer,
  blinkMode,
  gpsActive,
  isPortraitFrame,
  toast,
  onSelectDrawer,
  onToggleBlink,
  onQuickGather,
  onQuickLever,
  onQuickNpc,
}: HudOverlayProps) {
  const xpNeeded = xpForNextLevel(player.level);
  const xpPct = Math.min(100, Math.round((player.xp / xpNeeded) * 100));
  const revealedSet = new Set(player.revealedTiles);
  const totalTiles = scene.gridSize * scene.gridSize;
  const revealedPct = Math.round((revealedSet.size / totalTiles) * 100);
  const reach = getGatherRadius(player, serverNow);

  const nearbyNode = scene.nodes.find((n) => {
    if (n.secretOnly && !player.activatedLevers.includes('lever_pier_valve')) return false;
    return Math.hypot(n.x - localPos.x, n.y - localPos.y) <= reach + 0.15;
  });
  const nearbyLever = scene.levers.find(
    (l) => !player.activatedLevers.includes(l.id) && Math.hypot(l.x - localPos.x, l.y - localPos.y) <= 2.3
  );
  const nearbyNpc = scene.npcs.find((n) => Math.hypot(n.x - localPos.x, n.y - localPos.y) <= 1.8);

  const claimableQuests = scene.quests.filter((q) => {
    if (player.claimedQuests.includes(q.id)) return false;
    if (q.id === 'q_main_gather') return player.totalGathers >= q.target;
    if (q.id === 'q_side_fog') return revealedPct >= q.target;
    if (q.id === 'q_side_secret') return player.activatedLevers.includes('lever_pier_valve');
    if (q.id === 'q_side_signal') return player.totalSignalsLogged >= q.target;
    return false;
  }).length;

  const activeBuffs: ActiveBuff[] = player.activeBuffs.filter((b) => b.expiresAt > serverNow);
  const sprint = player.timedChallenge?.active ? player.timedChallenge : null;
  const sprintRemain = sprint ? Math.max(0, Math.ceil((sprint.endsAt - serverNow) / 1000)) : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left Character Status */}
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 px-3 py-2 shadow-sm max-w-[235px] sm:max-w-[260px]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-bold text-slate-900 truncate">
                {player.displayName}
              </span>
              <span className="font-mono-num text-xs font-semibold text-teal-700 whitespace-nowrap shrink-0">
                Lv {player.level}
              </span>
            </div>
            <span className="font-mono-num text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
              {player.gold}g
            </span>
          </div>

          {/* XP bar */}
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-teal-700 transition-transform duration-200 origin-left"
                style={{ width: `${xpPct}%` }}
              />
            </div>
            <span className="font-mono-num text-[10px] text-slate-500 whitespace-nowrap shrink-0">
              {player.xp}/{xpNeeded}
            </span>
          </div>

          {/* Health, Armor, Lives */}
          <div className="flex items-center gap-2.5 text-[11px] font-medium text-slate-700 font-mono-num">
            <span className="inline-flex items-center gap-1" title="Health">
              <Heart className="h-3 w-3 text-rose-600" aria-hidden="true" />
              {player.hp}/{player.maxHp}
            </span>
            <span className="inline-flex items-center gap-1" title="Armor">
              <Shield className="h-3 w-3 text-slate-600" aria-hidden="true" />
              {player.armor}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-slate-600 whitespace-nowrap" title="Lives remaining">
              {player.lives} lives
            </span>
          </div>

          {/* Active buffs & GPS */}
          {(activeBuffs.length > 0 || gpsActive) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono-num text-teal-800 border-t border-slate-100 pt-1">
              {gpsActive && (
                <span className="inline-flex items-center gap-0.5 text-blue-700">
                  <MapPin className="h-2.5 w-2.5" aria-hidden="true" /> GPS Live
                </span>
              )}
              {activeBuffs.map((b) => (
                <span key={b.type} className="whitespace-nowrap">
                  {b.label} {Math.max(1, Math.ceil((b.expiresAt - serverNow) / 1000))}s
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Top-right Mini-map & District Activity */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex flex-col gap-1 rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 p-2 shadow-sm">
            <svg
              width={isPortraitFrame ? 76 : 96}
              height={isPortraitFrame ? 76 : 96}
              viewBox={`0 0 ${scene.gridSize} ${scene.gridSize}`}
              className="rounded-md border border-[#C9BB9E] bg-[#E5DCC6]"
              aria-label="Town mini-map"
            >
              {scene.tiles.map((t) => {
                const seen = revealedSet.has(tileKey(t.x, t.y));
                let fill = '#DDD2BA';
                if (seen) {
                  if (t.surface === 'water') fill = '#5FA6C7';
                  else if (t.surface === 'park') fill = '#8CBE6D';
                  else if (t.surface === 'building') fill = '#B56B50';
                  else if (t.surface === 'road') fill = '#D8C9A6';
                  else if (t.surface === 'secret') fill = '#FBE5A2';
                  else if (t.surface === 'dock') fill = '#C49E72';
                  else fill = '#EAE0C9';
                }
                return <rect key={tileKey(t.x, t.y)} x={t.x} y={t.y} width={1} height={1} fill={fill} />;
              })}
              {scene.nodes.map((n) => {
                if (!revealedSet.has(tileKey(n.x, n.y))) return null;
                if (n.secretOnly && !player.activatedLevers.includes('lever_pier_valve')) return null;
                const ready = (player.nodeCooldowns[n.id] ?? 0) <= serverNow;
                const c = !ready
                  ? '#94A3B8'
                  : n.kind === 'bluetooth'
                    ? '#1D4ED8'
                    : n.kind === 'wifi'
                      ? '#0F766E'
                      : '#D97706';
                return <circle key={n.id} cx={n.x + 0.5} cy={n.y + 0.5} r={0.42} fill={c} />;
              })}
              {peers.map((peer) => {
                if (!revealedSet.has(tileKey(Math.round(peer.x), Math.round(peer.y)))) return null;
                return <circle key={peer.playerId} cx={peer.x + 0.5} cy={peer.y + 0.5} r={0.38} fill="#7C3AED" />;
              })}
              <circle cx={localPos.x + 0.5} cy={localPos.y + 0.5} r={0.55} fill="#0F172A" stroke="#FFFFFF" strokeWidth={0.22} />
            </svg>
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-600">
              <span>{revealedPct}% map</span>
              <span>{density.band}</span>
            </div>
          </div>

          {sprint && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-mono-num font-semibold text-amber-900 shadow-sm whitespace-nowrap">
              Sprint {sprint.progress}/{sprint.target} · {sprintRemain}s
            </div>
          )}
        </div>
      </div>

      {/* Transient toast banner */}
      {toast && (
        <div className="pointer-events-none flex justify-center">
          <div className="animate-fade-fast rounded-lg border border-slate-300 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-slate-800 shadow-sm">
            {toast}
          </div>
        </div>
      )}

      {/* Bottom Contextual Action + Navigation Dock */}
      <div className="flex flex-col items-center gap-2 pb-safe">
        {/* Contextual quick action button */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {nearbyLever && (
            <button
              type="button"
              onClick={() => onQuickLever(nearbyLever)}
              className="pointer-events-auto inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-700 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Flip {nearbyLever.name}
            </button>
          )}
          {nearbyNode && (
            <button
              type="button"
              onClick={() => onQuickGather(nearbyNode)}
              disabled={(player.nodeCooldowns[nearbyNode.id] ?? 0) > serverNow}
              className="pointer-events-auto inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:bg-slate-400 cursor-pointer whitespace-nowrap"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {(player.nodeCooldowns[nearbyNode.id] ?? 0) > serverNow
                ? `${nearbyNode.name} (${Math.ceil(((player.nodeCooldowns[nearbyNode.id] ?? 0) - serverNow) / 1000)}s)`
                : `Gather ${nearbyNode.name}`}
            </button>
          )}
          {!nearbyNode && nearbyNpc && (
            <button
              type="button"
              onClick={() => onQuickNpc(nearbyNpc)}
              className="pointer-events-auto inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-900 cursor-pointer whitespace-nowrap"
            >
              Talk to {nearbyNpc.name}
            </button>
          )}
        </div>

        {/* Bottom Dock */}
        <nav
          aria-label="Game panels"
          className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 p-1 shadow-sm"
        >
          <DockButton
            label="Skills"
            icon={<Compass className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'skills'}
            onClick={() => onSelectDrawer(activeDrawer === 'skills' ? null : 'skills')}
          />
          <DockButton
            label="Gear"
            icon={<Backpack className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'gear'}
            onClick={() => onSelectDrawer(activeDrawer === 'gear' ? null : 'gear')}
          />
          <DockButton
            label="Signals"
            icon={<Radio className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'signals'}
            onClick={() => onSelectDrawer(activeDrawer === 'signals' ? null : 'signals')}
          />
          <DockButton
            label={claimableQuests > 0 ? `Quests (${claimableQuests})` : 'Quests'}
            icon={<ScrollText className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'quests'}
            highlight={claimableQuests > 0}
            onClick={() => onSelectDrawer(activeDrawer === 'quests' ? null : 'quests')}
          />
          <DockButton
            label="Social"
            icon={<Users className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'social'}
            onClick={() => onSelectDrawer(activeDrawer === 'social' ? null : 'social')}
          />
          {player.items.blinkTether > 0 && (
            <DockButton
              label="Blink"
              icon={<Zap className="h-4 w-4" aria-hidden="true" />}
              active={blinkMode}
              onClick={onToggleBlink}
            />
          )}
          <DockButton
            label="Menu"
            icon={<Settings className="h-4 w-4" aria-hidden="true" />}
            active={activeDrawer === 'settings'}
            onClick={() => onSelectDrawer(activeDrawer === 'settings' ? null : 'settings')}
          />
        </nav>
      </div>
    </div>
  );
}

function DockButton({
  label,
  icon,
  active,
  highlight,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-[44px] min-w-[54px] flex-col sm:flex-row sm:min-w-0 sm:px-3 items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-2 py-1 text-[10px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        active
          ? 'bg-teal-700 text-white'
          : highlight
            ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
            : 'text-slate-700 hover:bg-slate-100'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
