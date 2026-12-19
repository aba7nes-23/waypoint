import { useEffect, useState } from 'react';
import { Monitor, Smartphone, Volume2, VolumeX, X } from 'lucide-react';
import { apiClient } from '../game/apiClient';
import type { DeviceClass } from '../game/orientation';
import { BIOME_PALETTES } from '../shared/gameMath';
import { DATABASE_SCHEMA, SCHEMA_VERSION } from '../shared/schema';
import type { PlayerState } from '../shared/types';

interface SettingsModalProps {
  player: PlayerState;
  googleUser: { displayName: string | null; email: string | null; photoURL: string | null } | null;
  muted: boolean;
  isPortraitFrame: boolean;
  deviceClass: DeviceClass;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  onLogout: () => void;
  onToggleMute: () => void;
  onTogglePortraitFrame: () => void;
  onRename: (name: string) => void;
  onReset: () => void;
  onClose: () => void;
}

export function SettingsModal({
  player,
  googleUser,
  muted,
  isPortraitFrame,
  deviceClass,
  onGoogleSignIn,
  onSignOut,
  onLogout,
  onToggleMute,
  onTogglePortraitFrame,
  onRename,
  onReset,
  onClose,
}: SettingsModalProps) {
  const [nameInput, setNameInput] = useState(player.displayName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [serverStatus, setServerStatus] = useState<{
    uptimeSec: number;
    tickCount: number;
    totalPlayers: number;
    connectedClients: number;
    worldEvent: { label: string; bonusText: string } | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .fetchServerStatus()
      .then((s) => {
        if (active) setServerStatus(s);
      })
      .catch(() => {
        // leave null on error
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 animate-fade-fast">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-slate-300 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-lg font-bold text-slate-900">District Settings &amp; Sync</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Google Account */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            {googleUser ? (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  {googleUser.photoURL && (
                    <img
                      src={googleUser.photoURL}
                      alt=""
                      className="h-7 w-7 rounded-full object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {googleUser.displayName ?? 'Google Account'}
                    </div>
                    <div className="text-[11px] text-teal-800 truncate">
                      Online multiplayer &amp; cloud sync active
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">Playing as Guest</div>
                  <div className="text-[11px] text-slate-500">Sign in with Google for live multiplayer &amp; sync.</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onLogout}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Log Out
                  </button>
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Check-in Anchor Info */}
          {player.homeAnchor && (
            <section className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Check-in Anchor</span>
                <span className="font-mono-num text-[11px] text-amber-900">
                  Tile ({player.homeAnchor.x}, {player.homeAnchor.y}) ·{' '}
                  {player.homeAnchor.source === 'gps' ? 'GPS' : player.homeAnchor.source === 'manual' ? 'Pinned' : 'Harbor Plaza'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Walk freely while logged in. Logging out moves your character to where you log on next.
              </p>
            </section>
          )}

          {/* Explorer Name */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRename(nameInput);
            }}
            className="flex items-end gap-2"
          >
            <label className="flex-1">
              <span className="block text-xs font-semibold text-slate-600 mb-1">Explorer Name</span>
              <input
                type="text"
                maxLength={22}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Save
            </button>
          </form>

          {/* Orientation Preview & Audio */}
          <div className="grid grid-cols-2 gap-2.5">
            {deviceClass === 'mobile' ? (
              <div
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-900"
                title="Mobile rotation is locked to portrait"
              >
                <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                Locked: Portrait
              </div>
            ) : (
              <button
                type="button"
                onClick={onTogglePortraitFrame}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                {isPortraitFrame ? (
                  <>
                    <Monitor className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    Default Landscape
                  </>
                ) : (
                  <>
                    <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    Preview Portrait
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              {muted ? (
                <>
                  <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  Sound Off
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  Sound On
                </>
              )}
            </button>
          </div>

          {/* Registered Biome Palettes (future scene readiness) */}
          <section className="border-t border-slate-200 pt-4">
            <h3 className="text-xs font-semibold text-slate-500 mb-2">Registered Biomes (Scene Expansion Ready)</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {Object.values(BIOME_PALETTES).map((b) => (
                <div key={b.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2">
                  <span className="h-3.5 w-3.5 rounded-sm border border-slate-300 shrink-0" style={{ backgroundColor: b.ground }} />
                  <span className="text-slate-700 truncate">{b.name}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Authoritative Schema Inspector */}
          <section className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-slate-700">Server Sync &amp; Database Schema</h3>
                <p className="text-[11px] font-mono-num text-slate-500">
                  Schema v{SCHEMA_VERSION} · Revision {player.revision} · Optimistic Lock + Idempotency
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSchema((v) => !v)}
                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                {showSchema ? 'Hide' : 'Inspect'}
              </button>
            </div>
            {serverStatus && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono-num text-[11px] text-slate-700">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">Mode</span>
                    <span className="font-semibold text-teal-800">Dedicated</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">Uptime</span>
                    <span className="font-semibold text-slate-900">
                      {Math.floor(serverStatus.uptimeSec / 60)}m {serverStatus.uptimeSec % 60}s
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">Server ticks</span>
                    <span className="font-semibold text-slate-900">{serverStatus.tickCount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-500">Connected</span>
                    <span className="font-semibold text-slate-900">
                      {serverStatus.connectedClients} live · {serverStatus.totalPlayers} saved
                    </span>
                  </div>
                </div>
                {serverStatus.worldEvent && (
                  <div className="mt-2 border-t border-slate-200 pt-2 text-[11px] text-slate-700">
                    <span className="font-semibold text-amber-800">{serverStatus.worldEvent.label}</span>
                    <span className="text-slate-500"> · {serverStatus.worldEvent.bonusText}</span>
                  </div>
                )}
              </div>
            )}
            {showSchema && (
              <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                {DATABASE_SCHEMA.map((tbl) => (
                  <div key={tbl.table} className="border-b border-slate-200 pb-2 last:border-b-0 last:pb-0">
                    <div className="font-mono-num font-semibold text-slate-900">
                      {tbl.table} <span className="font-normal text-slate-500">PK({tbl.primaryKey})</span>
                    </div>
                    <p className="text-[11px] text-slate-600">{tbl.concurrencyControl}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Reset character */}
          <section className="border-t border-slate-200 pt-4 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-600">Reset character progression for balance testing.</span>
            {confirmReset ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onReset();
                    setConfirmReset(false);
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 shrink-0 cursor-pointer"
              >
                Reset Save
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
