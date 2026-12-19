import { ArrowRight } from 'lucide-react';

interface TitleScreenProps {
  loading: boolean;
  onStart: () => void;
}

export function TitleScreen({ loading, onStart }: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between px-6 py-12 sm:py-16">
      <div className="flex flex-col items-center text-center">
        <div
          className="flex flex-col items-center rounded-2xl border border-[#CFC0A3] bg-[#FFFDF8]/94 px-8 py-6 shadow-sm"
        >
          <svg
            width="236"
            height="62"
            viewBox="0 0 236 62"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Waypoint"
          >
            {/* Medieval heraldic shield pin */}
            <path
              d="M28 6L46 13V28C46 40.5 36.8 50.1 28 54C19.2 50.1 10 40.5 10 28V13L28 6Z"
              fill="#0F766E"
              stroke="#B45309"
              strokeWidth="2.5"
            />
            <path
              d="M28 16L34.5 29L28 26L21.5 29L28 16Z"
              fill="#FFFDF8"
            />
            <circle cx="28" cy="34" r="3" fill="#F59E0B" />
            <text
              x="60"
              y="40"
              fill="#2B241C"
              fontFamily="'Fraunces', Georgia, serif"
              fontWeight="700"
              fontSize="34"
              letterSpacing="-0.02em"
            >
              Waypoint
            </text>
          </svg>
          <p className="mt-1 text-sm text-[#665B4D]">
            Oakhaven Harbor · Summer Medieval RPG
          </p>
        </div>
      </div>

      <div className="pointer-events-auto flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={onStart}
          disabled={loading}
          className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-teal-700 px-8 py-3 text-base font-semibold text-white shadow-sm transition-transform hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer border border-teal-900/20"
        >
          <span>{loading ? 'Loading Town…' : 'Enter Town'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <p className="rounded-lg bg-[#FFFDF8]/90 px-3.5 py-1.5 text-xs font-medium text-[#4A3F32] border border-[#D4C8B2]">
          Click to Move · Tap Beacons to Gather · Esc Menu
        </p>
      </div>
    </div>
  );
}
