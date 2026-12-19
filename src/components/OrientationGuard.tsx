import { useState } from 'react';
import { RotateCcw, RotateCw, Smartphone, Tablet, X } from 'lucide-react';

interface OrientationGuardProps {
  mustRotateToPortrait: boolean;
  shouldSuggestLandscape: boolean;
}

export function OrientationGuard({
  mustRotateToPortrait,
  shouldSuggestLandscape,
}: OrientationGuardProps) {
  const [dismissedLandscapeHint, setDismissedLandscapeHint] = useState(false);

  // Strict portrait lock on mobile phones when rotated to landscape (handles iOS Safari & unlocked browsers).
  if (mustRotateToPortrait) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="portrait-lock-title"
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#181511] px-6 text-center text-[#FFFDF8]"
      >
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-teal-500/60 bg-teal-950/60 shadow-lg">
          <div className="relative flex items-center justify-center">
            <Smartphone className="h-10 w-10 text-amber-300" aria-hidden="true" />
            <RotateCcw
              className="absolute -right-2 -top-2 h-5 w-5 text-teal-300"
              aria-hidden="true"
            />
          </div>
        </div>
        <h2
          id="portrait-lock-title"
          className="font-display text-2xl font-bold tracking-tight text-[#FFFDF8]"
        >
          Portrait Mode Locked
        </h2>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#D8CEBC]">
          Mobile gameplay is locked to portrait orientation. Rotate your phone upright to continue exploring.
        </p>
      </div>
    );
  }

  // Gentle default-landscape nudge for tablets currently held in portrait.
  if (shouldSuggestLandscape && !dismissedLandscapeHint) {
    return (
      <div
        role="status"
        className="fixed inset-x-4 top-4 z-[90] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-amber-300/80 bg-[#FFFDF8]/95 px-3.5 py-2.5 text-slate-900 shadow-lg animate-fade-fast"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
          <div className="relative">
            <Tablet className="h-5 w-5" aria-hidden="true" />
            <RotateCw className="absolute -right-1.5 -top-1.5 h-3 w-3 text-teal-700" aria-hidden="true" />
          </div>
        </div>
        <div className="min-w-0 flex-1 text-left">
          <div className="text-xs font-bold text-slate-900">Landscape Default</div>
          <p className="text-[11px] leading-snug text-slate-600">
            Tablets default to landscape. Rotate your screen sideways for the full map view.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissedLandscapeHint(true)}
          aria-label="Dismiss landscape tip"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return null;
}
