import { ArrowRight, LogIn } from 'lucide-react';

interface TitleScreenProps {
  loading: boolean;
  authReady: boolean;
  googleUser: { displayName: string | null; photoURL: string | null; email: string | null } | null;
  authError: string | null;
  onGoogleSignIn: () => void;
  onEnterAsGuest: () => void;
  onStart: () => void;
}

export function TitleScreen({
  loading,
  authReady,
  googleUser,
  authError,
  onGoogleSignIn,
  onEnterAsGuest,
  onStart,
}: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between px-6 py-12 sm:py-16">
      <div className="flex flex-col items-center text-center">
        <div className="flex flex-col items-center rounded-2xl border border-[#CFC0A3] bg-[#FFFDF8]/95 px-8 py-6 shadow-md">
          <svg
            width="236"
            height="62"
            viewBox="0 0 236 62"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Waypoint"
          >
            <path
              d="M28 6L46 13V28C46 40.5 36.8 50.1 28 54C19.2 50.1 10 40.5 10 28V13L28 6Z"
              fill="#0F766E"
              stroke="#B45309"
              strokeWidth="2.5"
            />
            <path d="M28 16L34.5 29L28 26L21.5 29L28 16Z" fill="#FFFDF8" />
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
            Oakhaven Harbor · Satellite Multiplayer RPG
          </p>
        </div>
      </div>

      <div className="pointer-events-auto flex flex-col items-center gap-3">
        {googleUser ? (
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#CFC0A3] bg-[#FFFDF8]/95 px-4 py-2 text-xs font-medium text-slate-800 shadow-sm">
              {googleUser.photoURL && (
                <img
                  src={googleUser.photoURL}
                  alt=""
                  className="h-6 w-6 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
              <span>Signed in as <strong>{googleUser.displayName ?? googleUser.email}</strong></span>
            </div>
            <button
              type="button"
              onClick={onStart}
              disabled={loading}
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-teal-700 px-8 py-3 text-base font-semibold text-white shadow-md transition-transform hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer border border-teal-900/20"
            >
              <span>{loading ? 'Entering Harbor…' : 'Enter Online World'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={loading || !authReady}
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-teal-700 px-7 py-3 text-base font-semibold text-white shadow-md transition-transform hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer border border-teal-900/20"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>
            <button
              type="button"
              onClick={onEnterAsGuest}
              disabled={loading}
              className="rounded-lg bg-[#FFFDF8]/92 px-4 py-1.5 text-xs font-medium text-[#4A3F32] border border-[#D4C8B2] hover:bg-white cursor-pointer"
            >
              Continue as Guest
            </button>
          </div>
        )}

        {authError && (
          <p className="max-w-xs rounded-lg bg-rose-50/95 border border-rose-200 px-3 py-1.5 text-center text-xs text-rose-800 shadow-sm">
            {authError}
          </p>
        )}

        <p className="rounded-lg bg-[#FFFDF8]/92 px-3.5 py-1.5 text-xs font-medium text-[#4A3F32] border border-[#D4C8B2]">
          Satellite Map · Live Multiplayer · Click to Move &amp; Gather
        </p>
      </div>
    </div>
  );
}
