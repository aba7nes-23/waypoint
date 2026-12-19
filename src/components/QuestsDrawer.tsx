import { CheckCircle2, Timer, X } from 'lucide-react';
import { ITEM_META } from '../shared/gameMath';
import type { PlayerState, SceneDef } from '../shared/types';

interface QuestsDrawerProps {
  scene: SceneDef;
  player: PlayerState;
  serverNow: number;
  busy: boolean;
  onClaimQuest: (questId: string) => void;
  onStartSprint: () => void;
  onClose: () => void;
}

export function QuestsDrawer({
  scene,
  player,
  serverNow,
  busy,
  onClaimQuest,
  onStartSprint,
  onClose,
}: QuestsDrawerProps) {
  const revealedPct = Math.round((player.revealedTiles.length / (scene.gridSize * scene.gridSize)) * 100);
  const sprint = player.timedChallenge?.active ? player.timedChallenge : null;
  const sprintRemain = sprint ? Math.max(0, Math.ceil((sprint.endsAt - serverNow) / 1000)) : 0;

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-xl animate-drawer-left">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Objectives &amp; Events</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {revealedPct}% revealed · {player.totalEnemiesCleared} drones tagged
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close objectives panel"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Timed Challenge */}
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                <Timer className="h-4 w-4 text-amber-700" aria-hidden="true" />
                Signal Sprint (60s)
              </div>
              <p className="mt-0.5 text-xs text-amber-900/80">
                Gather from 3 signal nodes within 60 seconds for +90 XP and +50 Gold.
              </p>
            </div>
            {sprint ? (
              <span className="font-mono-num text-xs font-bold text-amber-900 whitespace-nowrap">
                {sprint.progress}/{sprint.target} · {sprintRemain}s
              </span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onStartSprint}
                className="min-h-[38px] rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start
              </button>
            )}
          </div>
        </section>

        {/* Core & Side Objectives */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-500">District Objectives</h3>
          {scene.quests.map((q) => {
            const claimed = player.claimedQuests.includes(q.id);
            let progress = 0;
            if (q.id === 'q_main_gather') progress = player.totalGathers;
            if (q.id === 'q_side_fog') progress = revealedPct;
            if (q.id === 'q_side_secret') progress = player.activatedLevers.includes('lever_pier_valve') ? 1 : 0;
            if (q.id === 'q_side_signal') progress = player.totalSignalsLogged;
            const capped = Math.min(q.target, progress);
            const pct = Math.min(100, Math.round((capped / q.target) * 100));
            const done = progress >= q.target;

            return (
              <div key={q.id} className="border-b border-slate-100 pb-3.5 last:border-b-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{q.title}</span>
                      <span className="text-[11px] text-slate-500">
                        {q.kind === 'primary' ? 'Primary' : 'Side'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{q.description}</p>
                    <p className="mt-1 font-mono-num text-[11px] text-slate-500">
                      +{q.rewardXp} XP · +{q.rewardGold}g
                      {q.rewardItem ? ` · +${q.rewardItem.qty} ${ITEM_META[q.rewardItem.id].label}` : ''}
                    </p>
                  </div>

                  {claimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Claimed
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onClaimQuest(q.id)}
                      className="min-h-[36px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Claim
                    </button>
                  ) : (
                    <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap shrink-0">
                      {capped}/{q.target}
                    </span>
                  )}
                </div>

                {!claimed && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-teal-700" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
