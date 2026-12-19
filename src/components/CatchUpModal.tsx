import { RESOURCE_META } from '../shared/gameMath';
import type { OfflineCatchUp, ResourceId } from '../shared/types';

interface CatchUpModalProps {
  catchUp: OfflineCatchUp;
  onDismiss: () => void;
}

export function CatchUpModal({ catchUp, onDismiss }: CatchUpModalProps) {
  const mins = Math.max(1, Math.round(catchUp.elapsedSec / 60));
  const resources = (Object.entries(catchUp.resources) as Array<[ResourceId, number]>).filter(([, qty]) => qty > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 animate-fade-fast">
      <div className="w-full max-w-sm rounded-2xl border border-slate-300 bg-white p-6 shadow-xl">
        <h2 className="font-display text-xl font-bold text-slate-900">While You Were Away</h2>
        <p className="mt-1 text-xs text-slate-600 font-mono-num">
          {mins} min idle patrol · {catchUp.distanceMeters}m logged
        </p>

        <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-mono-num">
          <div className="flex justify-between">
            <span className="text-slate-600 font-sans">Character XP</span>
            <span className="font-semibold text-teal-700">+{catchUp.xpGained}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600 font-sans">Gold Collected</span>
            <span className="font-semibold text-amber-700">+{catchUp.goldGained}g</span>
          </div>
          {resources.map(([rid, qty]) => (
            <div key={rid} className="flex justify-between">
              <span className="text-slate-600 font-sans">{RESOURCE_META[rid].label}</span>
              <span className="font-semibold" style={{ color: RESOURCE_META[rid].color }}>
                +{qty}
              </span>
            </div>
          ))}
          {catchUp.levelsGained > 0 && (
            <div className="border-t border-slate-200 pt-2 text-center font-sans text-xs font-semibold text-emerald-700">
              Gained +{catchUp.levelsGained} character level{catchUp.levelsGained > 1 ? 's' : ''}!
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="mt-5 min-h-[44px] w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
        >
          Collect &amp; Resume
        </button>
      </div>
    </div>
  );
}
