import { useEffect, useState } from "react";
import { HonestyLedgerBadge } from "../components/HonestyLedgerBadge";
import { loadCachedWaveSchedule } from "../lib/indexedDb";
import { MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import type { WaveScheduleResponse } from "../types/contracts";

export function CorridorDisplayBoard() {
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);

  useEffect(() => {
    void loadCachedWaveSchedule().then((cached) => {
      if (cached) setSchedule(cached);
    });
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Corridor Display Board &amp; Feature-Phone IVR</h2>
          <p className="text-sm text-slate-600">
            Public arrival wave board (POCSO &amp; private judge adjournment prompts excluded)
          </p>
        </div>
        <HonestyLedgerBadge mode="LIVE_ENGINE" label="Odia/Santali IVR" />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {schedule.waves.map((slot) => (
          <div key={slot.slotId} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">{slot.courtId} · Wave {slot.waveLabel}</span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                {slot.status}
              </span>
            </div>
            <div className="mt-2 font-mono text-xs text-slate-700">CNR: {slot.cnr}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
