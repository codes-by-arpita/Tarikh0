import { useState } from "react";
import { HonestyLedgerBadge } from "../components/HonestyLedgerBadge";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { optimizeWaves, uploadDocket } from "../services/apiClient";
import type { DocketUploadResponse, WaveScheduleResponse } from "../types/contracts";

export function JudgeWaveConsole() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleUpload() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await uploadDocket("Ganjam");
      setDocket(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload docket");
    } finally {
      setBusy(false);
    }
  }

  async function handleOptimize() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await optimizeWaves(docket.docketId);
      setSchedule(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to optimize waves");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Judge / Bench Clerk 6-Wave Console</h2>
          <p className="text-sm text-slate-600">
            Docket {docket.docketId} · {docket.districtName} · {docket.readyCount}/{docket.totalCases} Ready ({docket.passoverCount} Passover)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HonestyLedgerBadge mode={docket.sourceMode} label="HRMS/NSTEP" />
          <HonestyLedgerBadge mode={schedule.sourceMode} label="MILP" />
        </div>
      </div>

      {offlineFallback && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          Gateway (:8080) unreachable — displaying offline IndexedDB / contract mock snapshot.
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Advocate Clashes / Day</div>
          <div className="text-xl font-bold text-emerald-700">
            {schedule.clashesBefore} -&gt; {schedule.clashesAfter}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Courtroom-Hopping Blocks</div>
          <div className="text-xl font-bold text-slate-900">
            {schedule.blocksBefore} -&gt; {schedule.blocksAfter}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Avg Litigant Wait</div>
          <div className="text-xl font-bold text-emerald-700">
            {schedule.waitBeforeMin}m -&gt; {schedule.waitAfterMin}m
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">CPU Solve Latency</div>
          <div className="text-xl font-bold text-slate-900">{schedule.solveTimeMs} ms</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleUpload}
          className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          1. Ingest CIS 300-Case Export
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleOptimize}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
        >
          2. Optimize 6 Waves (HiGHS)
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Wave</th>
              <th className="px-4 py-2.5">Court</th>
              <th className="px-4 py-2.5">CNR</th>
              <th className="px-4 py-2.5">Advocate</th>
              <th className="px-4 py-2.5">Tier</th>
              <th className="px-4 py-2.5">Lock / Private Judge Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.waves.map((slot) => (
              <tr key={slot.slotId}>
                <td className="px-4 py-2.5 font-medium">{slot.waveLabel}</td>
                <td className="px-4 py-2.5">{slot.courtId}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{slot.cnr}</td>
                <td className="px-4 py-2.5">{slot.advocateId}</td>
                <td className="px-4 py-2.5">Tier {slot.urgencyTier}</td>
                <td className="px-4 py-2.5 text-xs">
                  {slot.notifiedLocked ? "Locked (Rural Notified)" : "Flexible"}
                  {slot.judgePrivateAdjournmentPrompt ? ` · ${slot.judgePrivateAdjournmentPrompt}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
