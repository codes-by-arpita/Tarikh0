import {
  Activity,
  AlertTriangle,
  Clock,
  EyeOff,
  History,
  Lock,
  Play,
  Radio,
  RefreshCw,
  UserCheck,
  UserX,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { loadCourtActivity, type CourtActivityItem } from "../lib/courtActivity";
import {
  loadCachedDocketUpload,
  loadCachedWaveSchedule,
  loadStandbyEligibleCnrs,
} from "../lib/indexedDb";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { disruptWaves, ensureLiveDocket, optimizeWaves } from "../services/apiClient";
import type {
  DisruptionRequest,
  DocketUploadResponse,
  WaveLabel,
  WaveScheduleResponse,
  WaveSlot,
} from "../types/contracts";

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);
const WAVE_LABELS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];

type DisplayHearingStatus =
  | "In Progress"
  | "Completed"
  | "Delayed"
  | "Adjourned"
  | "Awaiting Participants";

const STATUS_BADGE: Record<DisplayHearingStatus, string> = {
  "In Progress": "bg-teal-50 text-[#0f4c5c] border-teal-200",
  Completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Delayed: "bg-amber-50 text-amber-900 border-amber-200",
  Adjourned: "bg-slate-100 text-slate-700 border-slate-300",
  "Awaiting Participants": "bg-rose-50 text-rose-800 border-rose-200",
};

function resolveHearingStatus(
  slot: WaveSlot,
  idxInWave: number,
  currentWave: WaveLabel,
  delayedCourts: Set<string>,
  standbySet: Set<string>
): DisplayHearingStatus {
  if (slot.status === "HEARD") return "Completed";
  if (slot.status === "ADJOURNED") return "Adjourned";
  if (delayedCourts.has(slot.courtId)) return "Delayed";
  if (slot.status === "STANDBY" && !standbySet.has(slot.cnr)) return "Awaiting Participants";
  if (slot.waveLabel === currentWave && idxInWave === 0) return "In Progress";
  return standbySet.has(slot.cnr) || slot.status === "SCHEDULED"
    ? "In Progress"
    : "Awaiting Participants";
}

export function LiveCourtOperationsPage() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [previousMetrics, setPreviousMetrics] = useState<{
    clashes: number;
    wait: number;
    blocks: number;
  } | null>(null);
  const [standbyCnrs, setStandbyCnrs] = useState<string[]>([]);
  const [selectedCourt, setSelectedCourt] = useState<string>("COURT_01");
  const [currentWave, setCurrentWave] = useState<WaveLabel>("11:30");
  const [delayedCourts, setDelayedCourts] = useState<Set<string>>(() => new Set());
  const [activities, setActivities] = useState<CourtActivityItem[]>(() => loadCourtActivity());

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      loadCachedDocketUpload(),
      loadCachedWaveSchedule(),
      loadStandbyEligibleCnrs(),
    ])
      .then(([cachedDocket, cachedSchedule, standby]) => {
        if (cachedDocket) setDocket(cachedDocket);
        if (cachedSchedule) setSchedule(cachedSchedule);
        if (standby.length > 0) setStandbyCnrs(standby);
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  const standbySet = useMemo(() => new Set(standbyCnrs), [standbyCnrs]);

  const courtWaves = useMemo(
    () =>
      selectedCourt === "ALL"
        ? schedule.waves
        : schedule.waves.filter((w) => w.courtId === selectedCourt),
    [schedule.waves, selectedCourt]
  );

  const summary = useMemo(() => {
    let ongoing = 0;
    let completed = 0;
    let remaining = 0;
    for (const slot of courtWaves) {
      if (slot.status === "HEARD") completed++;
      else if (slot.waveLabel === currentWave) ongoing++;
      else remaining++;
    }
    const lockedCount = courtWaves.filter((w) => w.notifiedLocked).length;
    return { ongoing, completed, remaining, lockedCount };
  }, [courtWaves, currentWave]);

  const standbyQueue = useMemo(() => {
    const slotByCnr = new Map(schedule.waves.map((w) => [w.cnr, w]));
    const queue = new Map<string, WaveSlot>();

    for (const cnr of standbyCnrs) {
      const match = slotByCnr.get(cnr);
      if (match) queue.set(cnr, match);
    }
    for (const slot of schedule.waves) {
      if (slot.status === "STANDBY" && !queue.has(slot.cnr)) {
        queue.set(slot.cnr, slot);
      }
    }
    return Array.from(queue.values());
  }, [schedule.waves, standbyCnrs]);

  const privateAlerts = useMemo(
    () =>
      courtWaves.filter(
        (w) => w.urgencyTier === 1 || w.adjournmentsUsed >= 2 || w.judgePrivateAdjournmentPrompt
      ),
    [courtWaves]
  );

  async function handleDisrupt(request: DisruptionRequest, label: string) {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      setPreviousMetrics({
        clashes: schedule.clashesAfter,
        wait: schedule.waitAfterMin,
        blocks: schedule.blocksAfter,
      });
      let activeDocket = docket;
      if (docket.docketId === MOCK_DOCKET_UPLOAD.docketId) {
        const synced = await ensureLiveDocket(docket);
        activeDocket = synced.data;
        setDocket(activeDocket);
        if (!synced.offlineFallback) {
          await optimizeWaves(activeDocket.docketId);
        }
      }
      const res = await disruptWaves(activeDocket.docketId, request);
      setSchedule(res.data);
      setOfflineFallback(res.offlineFallback);
      if (request.disruptionType === "OVERRUN") {
        setDelayedCourts((prev) => new Set(prev).add(request.courtId));
      }
      setActivities(loadCourtActivity());
      setSuccessMsg(
        res.data.pulledStandbyCnr
          ? `${label}: Pulled standby ${res.data.pulledStandbyCnr} (${res.data.solveTimeMs} ms). Corridor Display updated.`
          : `${label}: Re-optimized in ${res.data.solveTimeMs} ms. Notified morning locks preserved.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Disruption re-optimization failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleReoptimizeRemaining() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      setPreviousMetrics({
        clashes: schedule.clashesAfter,
        wait: schedule.waitAfterMin,
        blocks: schedule.blocksAfter,
      });
      const synced = await ensureLiveDocket(docket);
      setDocket(synced.data);
      const res = await optimizeWaves(synced.data.docketId);
      setSchedule(res.data);
      setOfflineFallback(synced.offlineFallback || res.offlineFallback);
      setDelayedCourts(new Set());
      setActivities(loadCourtActivity());
      setSuccessMsg(
        `Remaining waves re-optimized in ${res.data.solveTimeMs} ms (Clashes: ${res.data.clashesAfter}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Re-optimization failed");
    } finally {
      setBusy(false);
    }
  }

  const targetCourtForAction = selectedCourt === "ALL" ? "COURT_01" : selectedCourt;

  return (
    <section className="space-y-4">
      {/* Header & Court/Wave Context */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-950">Live Court Operations</h2>
            <HonestyLedgerBadge mode={schedule.sourceMode} label="HiGHS Re-Opt" />
            <HonestyLedgerBadge mode="SANDBOX_ADAPTER_v2026.12" label="Demo Sim" />
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Monitor active waves, Moharir standby availability &amp; mid-day disruption handling (
            <span className="font-mono font-semibold">{docket.docketId}</span>)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCourt}
            onChange={(e) => setSelectedCourt(e.target.value)}
            aria-label="Courtroom Selector"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All 10 Courts</option>
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={currentWave}
            onChange={(e) => setCurrentWave(e.target.value as WaveLabel)}
            aria-label="Current Wave Selector"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-[#0f4c5c]"
          >
            {WAVE_LABELS.map((w) => (
              <option key={w} value={w}>
                Current Wave: {w}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleReoptimizeRemaining()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
          >
            <RefreshCw className={busy ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Re-optimize Remaining Waves
          </button>
        </div>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        successMessage={successMsg}
        errorMessage={errorMsg}
      />

      {/* Live Courtroom Overview KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Current Wave</div>
          <div className="mt-0.5 font-mono text-xl font-bold text-[#0f4c5c]">{currentWave}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Ongoing in Wave</div>
          <div className="mt-0.5 text-xl font-bold text-slate-950 tabular-nums">
            {summary.ongoing}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Completed Cases</div>
          <div className="mt-0.5 text-xl font-bold text-emerald-700 tabular-nums">
            {summary.completed}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Remaining Cases</div>
          <div className="mt-0.5 text-xl font-bold text-amber-700 tabular-nums">
            {summary.remaining}
          </div>
        </div>
        <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-3 lg:col-span-1">
          <div className="text-[11px] font-medium text-slate-500">Rural Morning Locks</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xl font-bold text-slate-900 tabular-nums">
            <Lock className="h-4 w-4 text-[#0f4c5c]" />
            {summary.lockedCount}
          </div>
        </div>
      </div>

      {/* Before-and-After Re-optimization Comparison */}
      {previousMetrics && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/40 px-4 py-2.5 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#0f4c5c]">
            Before vs. After Re-Optimization ({schedule.solveTimeMs} ms):
          </span>
          <div className="flex flex-wrap gap-4 font-mono text-[11px] tabular-nums">
            <span>
              Clashes: {previousMetrics.clashes.toFixed(1)} →{" "}
              <strong>{schedule.clashesAfter.toFixed(1)}</strong>
            </span>
            <span>
              Hopping Blocks: {previousMetrics.blocks} → <strong>{schedule.blocksAfter}</strong>
            </span>
            <span>
              Avg Wait: {previousMetrics.wait.toFixed(1)}m →{" "}
              <strong>{schedule.waitAfterMin.toFixed(1)}m</strong>
            </span>
          </div>
        </div>
      )}

      {/* Hackathon Demonstration Disruption Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#0f4c5c]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Disruption Management Controls
            </h3>
          </div>
          <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
            Hackathon Demonstration Simulation Controls
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void handleDisrupt(
                { disruptionType: "OVERRUN", courtId: targetCourtForAction, deltaMin: 25 },
                "Hearing Overrun (+25m)"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Clock className="h-3.5 w-3.5 text-rose-600" />
            Hearing Overrun +25 min ({targetCourtForAction.replace("_", " ")})
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void handleDisrupt(
                {
                  disruptionType: "EARLY_FINISH",
                  courtId: targetCourtForAction,
                  deltaMin: -20,
                  affectedCnr: standbyQueue[0]?.cnr,
                },
                "Early Wave Finish"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Early Finish → Pull Next Standby
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void handleDisrupt(
                { disruptionType: "OVERRUN", courtId: targetCourtForAction, deltaMin: 15 },
                "Participant Absence (+15m)"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <UserX className="h-3.5 w-3.5 text-amber-700" />
            Participant Absence (+15 min)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void handleDisrupt(
                { disruptionType: "HRMS_RESCHEDULE", courtId: targetCourtForAction, deltaMin: 20 },
                "HRMS Police Reschedule"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            <Radio className="h-3.5 w-3.5" />
            Police Reschedule (HRMS SANDBOX)
          </button>
        </div>
      </div>

      {/* Main Two-Column Grid: Active Hearing Monitor & Standby Queue */}
      {loadingInitial ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading live courtroom state...
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Active Hearing Table */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Courtroom Hearing Monitor ({courtWaves.length} slots)
              </h3>
              <span className="text-[11px] text-slate-500">
                Locked morning arrivals stay fixed
              </span>
            </div>

            {courtWaves.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No scheduled wave slots for {selectedCourt}.
              </p>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2">CNR</th>
                      <th className="px-3 py-2">Wave</th>
                      <th className="px-3 py-2">Advocate</th>
                      <th className="px-3 py-2">Est.</th>
                      <th className="px-4 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {courtWaves.slice(0, 30).map((slot, idx) => {
                      const status = resolveHearingStatus(
                        slot,
                        idx,
                        currentWave,
                        delayedCourts,
                        standbySet
                      );
                      return (
                        <tr key={slot.slotId}>
                          <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                            {slot.cnr}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            <span className="inline-flex items-center gap-1">
                              {slot.waveLabel}
                              {slot.notifiedLocked && (
                                <Lock
                                  className="h-3 w-3 text-[#0f4c5c]"
                                  aria-label="Locked Arrival Window"
                                />
                              )}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            {slot.advocateId}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            {slot.estMins}m
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className={`rounded border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[status]}`}
                            >
                              {status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Standby Queue */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#0f4c5c]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Standby Queue ({standbyQueue.length})
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">Moharir attendance synced</span>
            </div>

            {standbyQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No standby cases currently available. Moharirs can check in courtyard parties on the
                Moharir Console.
              </div>
            ) : (
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {standbyQueue.map((slot) => {
                  const checkedIn = standbySet.has(slot.cnr);
                  return (
                    <div
                      key={slot.slotId}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">{slot.cnr}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            T{slot.urgencyTier}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          {slot.courtId.replace("_", " ")} · {slot.advocateId} · {slot.estMins}m ·{" "}
                          <span
                            className={
                              checkedIn
                                ? "font-semibold text-emerald-700"
                                : "font-medium text-amber-700"
                            }
                          >
                            {checkedIn ? "Party/Witness Present" : "Awaiting Check-In"}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDisrupt(
                            {
                              disruptionType: "EARLY_FINISH",
                              courtId: targetCourtForAction,
                              deltaMin: -20,
                              affectedCnr: slot.cnr,
                            },
                            `Pull Standby (${slot.cnr})`
                          )
                        }
                        className="shrink-0 rounded-lg bg-[#0f4c5c] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
                      >
                        Pull Standby Case
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Private Judicial Alerts + Chronological Activity Log */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <EyeOff className="h-4 w-4 text-amber-700" />
              Private Judicial Alerts (Custody &amp; Adjournment Limits)
            </div>
            <span className="text-[10px] font-semibold uppercase text-amber-800">
              Not Shown on Corridor Board
            </span>
          </div>

          {privateAlerts.length === 0 ? (
            <p className="text-xs text-amber-900">
              No custody-deadline or adjournment-cap alerts in this courtroom scope.
            </p>
          ) : (
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {privateAlerts.slice(0, 8).map((slot) => (
                <div
                  key={slot.slotId}
                  className="flex items-start justify-between gap-2 rounded border border-amber-200 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{slot.cnr}</span>
                    <p className="text-[11px] text-slate-700">
                      {slot.judgePrivateAdjournmentPrompt ??
                        (slot.urgencyTier === 1
                          ? "Tier-1 Custody / Bail priority window"
                          : `Adjournments used: ${slot.adjournmentsUsed}`)}
                    </p>
                  </div>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#0f4c5c]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Chronological Operations Log
            </h3>
          </div>

          {activities.length === 0 ? (
            <p className="text-xs text-slate-500">
              No disruptions or standby pulls recorded in this session yet.
            </p>
          ) : (
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {activities.slice(0, 8).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-2 rounded border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{act.title}</div>
                    <div className="text-[11px] text-slate-600">{act.detail}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                    {new Date(act.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
