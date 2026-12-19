import { useState } from 'react';
import { Bluetooth, MapPin, Radio, Wifi, X } from 'lucide-react';
import type { DensitySnapshot, PlayerState, SignalSource } from '../shared/types';

interface SignalsDrawerProps {
  player: PlayerState;
  density: DensitySnapshot;
  gpsActive: boolean;
  gpsStatus: string;
  busy: boolean;
  onToggleGps: () => void;
  onLogSignal: (source: SignalSource, btCount: number, wifiCount: number) => void;
  onClose: () => void;
}

export function SignalsDrawer({
  player,
  density,
  gpsActive,
  gpsStatus,
  busy,
  onToggleGps,
  onLogSignal,
  onClose,
}: SignalsDrawerProps) {
  const [btCount, setBtCount] = useState(6);
  const [wifiCount, setWifiCount] = useState(9);
  const [btNotice, setBtNotice] = useState<string | null>(null);

  const handleWebBluetooth = async () => {
    const nav = navigator as Navigator & {
      bluetooth?: { requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<unknown> };
    };
    if (!nav.bluetooth) {
      setBtNotice('Web Bluetooth is unavailable in this browser. Use the emulated pulse below for fair desktop density.');
      return;
    }
    try {
      setBtNotice('Opening Bluetooth device picker…');
      await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      setBtNotice('Live Bluetooth device verified! Logging signal reading.');
      onLogSignal('web-bluetooth', Math.max(4, btCount), wifiCount);
    } catch {
      setBtNotice('Bluetooth scan canceled or unavailable. You can still log an emulated pulse.');
    }
  };

  // Build SVG polyline path for 24-hour diurnal curve
  const chartW = 320;
  const chartH = 74;
  const currentHour = new Date().getHours();
  const points = density.hourlyCurve.map((pt, i) => {
    const x = (i / 23) * (chartW - 12) + 6;
    const normY = (pt.value - 0.35) / 1.3;
    const y = chartH - 8 - Math.max(0, Math.min(1, normY)) * (chartH - 18);
    return { x, y, hour: pt.hour, val: pt.value };
  });
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const activePt = points[currentHour] ?? points[12];

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-xl animate-drawer-left">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Signals &amp; GPS</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {player.lat.toFixed(5)}, {player.lng.toFixed(5)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close signals panel"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* GPS mode */}
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <MapPin className="h-4 w-4 text-teal-700" aria-hidden="true" />
                Real GPS Watch Mode
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{gpsStatus}</p>
            </div>
            <button
              type="button"
              onClick={onToggleGps}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                gpsActive
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              {gpsActive ? 'Stop GPS' : 'Enable GPS'}
            </button>
          </div>
        </section>

        {/* Live Area Density Model */}
        <section className="space-y-2.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-slate-500">District Activity Model</h3>
            <span className="font-mono-num text-xs font-semibold text-teal-800">
              {density.band} · {density.activityIndex.toFixed(2)}×
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center font-mono-num">
            <div className="rounded-lg border border-slate-200 px-2 py-2">
              <div className="text-[10px] text-slate-500">Yield Bonus</div>
              <div className="text-sm font-semibold text-slate-900">{density.yieldMultiplier.toFixed(2)}×</div>
            </div>
            <div className="rounded-lg border border-slate-200 px-2 py-2">
              <div className="text-[10px] text-slate-500">Rare Bonus</div>
              <div className="text-sm font-semibold text-blue-700">+{Math.round(density.rareChanceBonus * 100)}%</div>
            </div>
            <div className="rounded-lg border border-slate-200 px-2 py-2">
              <div className="text-[10px] text-slate-500">{density.dayWindow}</div>
              <div className="text-sm font-semibold text-amber-700">{density.windowMultiplier.toFixed(2)}×</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-[78px]" aria-label="24-hour activity curve">
              <path d={linePath} fill="none" stroke="#0F766E" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx={activePt.x} cy={activePt.y} r="4.2" fill="#D97706" stroke="#FFFFFF" strokeWidth="1.5" />
            </svg>
            <div className="mt-1 flex justify-between text-[10px] font-mono-num text-slate-500">
              <span>00:00</span>
              <span>Now ({currentHour}:00) · {density.sampleCount} logs</span>
              <span>23:00</span>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Desktop and off-phone players share this Bayesian-smoothed curve (EWMA 2h half-life + diurnal city prior), so drop odds stay fair everywhere.
          </p>
        </section>

        {/* Bluetooth & Wi-Fi Scanner */}
        <section className="space-y-3 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-500">Log Signal Environment</h3>
            <button
              type="button"
              onClick={handleWebBluetooth}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              <Bluetooth className="h-3.5 w-3.5" aria-hidden="true" />
              Real BT Scan
            </button>
          </div>
          {btNotice && <p className="text-xs text-slate-600 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">{btNotice}</p>}

          <div className="space-y-2.5">
            <label className="block">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Bluetooth className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  Bluetooth Devices
                </span>
                <span className="font-mono-num font-semibold text-slate-900">{btCount}</span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                value={btCount}
                onChange={(e) => setBtCount(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>

            <label className="block">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Wifi className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  Wi-Fi Networks
                </span>
                <span className="font-mono-num font-semibold text-slate-900">{wifiCount}</span>
              </div>
              <input
                type="range"
                min={0}
                max={35}
                value={wifiCount}
                onChange={(e) => setWifiCount(Number(e.target.value))}
                className="w-full accent-teal-700"
              />
            </label>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: 'Quiet', bt: 1, wifi: 3 },
              { label: 'Mod', bt: 5, wifi: 8 },
              { label: 'Busy', bt: 11, wifi: 16 },
              { label: 'Peak', bt: 18, wifi: 26 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setBtCount(p.bt);
                  setWifiCount(p.wifi);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onLogSignal('desktop-sim', btCount, wifiCount)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            <Radio className="h-4 w-4" aria-hidden="true" />
            Log Signal Pulse &amp; Reveal Nearby Fog
          </button>
        </section>
      </div>
    </div>
  );
}
