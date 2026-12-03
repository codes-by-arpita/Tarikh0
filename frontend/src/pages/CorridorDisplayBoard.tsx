import { Maximize2, Minimize2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { IvrTriggerPanel } from "../components/display/IvrTriggerPanel";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { loadCachedWaveSchedule } from "../lib/indexedDb";
import { MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import type { WaveScheduleResponse } from "../types/contracts";

interface CorridorDisplayBoardProps {
  fullscreen: boolean;
  onToggleFullscreen: () => void;
}

const COURTS = Array.from({ length: 10 }, (_, i) => `COURT_${String(i + 1).padStart(2, "0")}`);

export function CorridorDisplayBoard({
  fullscreen,
  onToggleFullscreen,
}: CorridorDisplayBoardProps) {
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [selectedCourt, setSelectedCourt] = useState("COURT_01");
  const [lastRefreshed, setLastRefreshed] = useState(() => new Date().toLocaleTimeString());

  useEffect(() => {
    const refresh = () => {
      void loadCachedWaveSchedule().then((cached) => {
        if (cached) setSchedule(cached);
        setLastRefreshed(new Date().toLocaleTimeString());
      });
    };
    refresh();
    const id = window.setInterval(refresh, 5000);
    return () => window.clearInterval(id);
  }, []);

  const courtWaves = schedule.waves.filter((w) => w.courtId === selectedCourt);
  const onBoard = courtWaves[0];
  const standbyList = courtWaves.slice(1, 4);

  return (
    <section className={fullscreen ? "min-h-screen bg-slate-950 p-6 text-white space-y-5" : "space-y-4"}>
      <div
        className={
          fullscreen
            ? "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4"
            : "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
        }
      >
        <div>
          <h2 className={fullscreen ? "text-xl font-bold text-white" : "text-base font-bold text-slate-900"}>
            କୋର୍ଟ କରିଡର ପ୍ରଦର୍ଶନ ବୋର୍ଡ · Corridor Live Display Board
          </h2>
          <p className={fullscreen ? "text-xs text-slate-400" : "text-xs text-slate-600"}>
            Public Arrival Wave Board (POCSO sealed-cover &amp; private judge prompts excluded) ·
            Polled {lastRefreshed}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCourt}
            onChange={(e) => setSelectedCourt(e.target.value)}
            className={
              fullscreen
                ? "rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                : "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            }
          >
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <HonestyLedgerBadge mode="SANDBOX_ADAPTER_v2026.12" label="Odia/Santali IVR" />

          <button
            type="button"
            onClick={onToggleFullscreen}
            className={
              fullscreen
                ? "inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                : "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
            }
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {fullscreen ? "Exit Fullscreen" : "Fullscreen Board"}
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div
          className={
            fullscreen
              ? "lg:col-span-5 rounded-xl border-2 border-emerald-500/60 bg-slate-900 p-5"
              : "lg:col-span-5 rounded-xl border-2 border-emerald-500/50 bg-white p-5 shadow-sm"
          }
        >
          <div className="flex items-center justify-between">
            <span className="rounded bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
              ଚାଲିଥିବା ମାମଲା · ON BOARD NOW
            </span>
            <span className="font-mono text-sm font-bold text-emerald-500">
              {selectedCourt.replace("_", " ")}
            </span>
          </div>

          {onBoard ? (
            <div className="mt-4 space-y-2">
              <div className="font-mono text-2xl font-bold tracking-tight tabular-nums">
                {onBoard.cnr}
              </div>
              <div className={fullscreen ? "text-sm text-slate-300" : "text-sm text-slate-600"}>
                Wave <strong>{onBoard.waveLabel}</strong> · Advocate {onBoard.advocateId} · Est.{" "}
                {onBoard.estMins} min
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-400">No active item on board for this courtroom.</p>
          )}
        </div>

        <div
          className={
            fullscreen
              ? "lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900 p-5"
              : "lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          }
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider">
              ଆଗାମୀ ୩ଟି ମାମଲା · Next 3 Standby Items
            </h3>
            <RefreshCw className="h-3.5 w-3.5 text-slate-400" />
          </div>

          <div className="mt-3 space-y-2">
            {standbyList.map((item, idx) => (
              <div
                key={item.slotId}
                className={
                  fullscreen
                    ? "flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5"
                    : "flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5"
                }
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-amber-500">#{idx + 1}</span>
                  <span className="font-mono text-sm font-semibold">{item.cnr}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono font-semibold">Wave {item.waveLabel}</span>
                  <span className="rounded bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-500">
                    {item.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {!fullscreen && <IvrTriggerPanel />}
    </section>
  );
}
