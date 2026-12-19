import { X } from 'lucide-react';
import {
  RESOURCE_META,
  SKILL_META,
  getCooldownMultiplier,
  getCritChance,
  getGatherRadius,
  getRareChance,
  xpForNextSkillLevel,
} from '../shared/gameMath';
import type { DensitySnapshot, PlayerState, ResourceId, SkillId } from '../shared/types';

interface SkillsDrawerProps {
  player: PlayerState;
  density: DensitySnapshot;
  onClose: () => void;
}

const SKILL_ORDER: SkillId[] = ['scouting', 'signalTuning', 'salvaging', 'cartography'];
const RESOURCE_ORDER: ResourceId[] = ['scrapAlloys', 'signalShards', 'opticLenses', 'mapInk'];

export function SkillsDrawer({ player, density, onClose }: SkillsDrawerProps) {
  const reach = getGatherRadius(player);
  const rarePct = Math.round(getRareChance(player.skills.signalTuning.level, density.rareChanceBonus, player.classId) * 100);
  const critPct = Math.round(getCritChance(player.skills.salvaging.level, player.classId) * 100);
  const cdPct = Math.round((1 - getCooldownMultiplier(player.skills.cartography.level)) * 100);

  const bonusReadout: Record<SkillId, string> = {
    scouting: `Reach ${reach.toFixed(1)} tiles`,
    signalTuning: `${rarePct}% rare odds`,
    salvaging: `${critPct}% crit double`,
    cartography: `-${cdPct}% cooldown`,
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-xl animate-drawer-left">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Skills &amp; Materials</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {player.distanceMeters.toFixed(1)}m walked · {player.totalGathers} gathers · Rev {player.revision}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close skills panel"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
        {/* Resources grid */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2.5">Gathered Materials</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {RESOURCE_ORDER.map((rid) => {
              const meta = RESOURCE_META[rid];
              return (
                <div
                  key={rid}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-700 truncate">{meta.label}</div>
                  </div>
                  <span className="font-mono-num text-sm font-semibold" style={{ color: meta.color }}>
                    {player.resources[rid]}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4 Skill tracks */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-500">Gathering Skills</h3>
          {SKILL_ORDER.map((sid) => {
            const meta = SKILL_META[sid];
            const prog = player.skills[sid];
            const needed = xpForNextSkillLevel(prog.level);
            const pct = Math.min(100, Math.round((prog.xp / needed) * 100));
            return (
              <div key={sid} className="border-b border-slate-100 pb-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-slate-900">{meta.label}</span>
                    <span className="ml-2 font-mono-num text-xs text-slate-500">Lv {prog.level}</span>
                  </div>
                  <span className="font-mono-num text-xs font-medium" style={{ color: meta.accent }}>
                    {bonusReadout[sid]}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{meta.description}</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full" style={{ width: `${pct}%`, backgroundColor: meta.accent }} />
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 whitespace-nowrap">
                    {prog.xp}/{needed} XP
                  </span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Recent Journal */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2">Recent Field Log</h3>
          <div className="space-y-2">
            {player.journal.slice(0, 12).map((entry) => (
              <div key={entry.id} className="flex items-baseline justify-between gap-3 text-xs border-b border-slate-100 pb-1.5">
                <span className="text-slate-700">{entry.message}</span>
                <span className="font-mono-num text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
