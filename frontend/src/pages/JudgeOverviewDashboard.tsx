import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  FileUp,
  Gavel,
  History,
  Monitor,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { OverviewKpiStrip } from "../components/overview/OverviewKpiStrip";
import { loadCourtActivity, type CourtActivityItem } from "../lib/courtActivity";
import { loadCachedDocketUpload, loadCachedWaveSchedule } from "../lib/indexedDb";
import {
  generateKhordha300CsvFile,
  MOCK_DOCKET_UPLOAD,
  MOCK_WAVE_SCHEDULE,
} from "../mocks/contractMocks";
import { optimizeWaves, uploadDocket } from "../services/apiClient";
import type { DocketUploadResponse, WaveScheduleResponse } from "../types/contracts";

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);

export function JudgeOverviewDashboard() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [selectedCourt, setSelectedCourt] = useState<string>("ALL");
  const [selectedDate, setSelectedDate] = useState<string>(MOCK_DOCKET_UPLOAD.scheduleDate);
  const [activities, setActivities] = useState<CourtActivityItem[]>(() => loadCourtActivity());
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void Promise.all([loadCachedDocketUpload(), loadCachedWaveSchedule()])
      .then(([cachedDocket, cachedSchedule]) => {
        if (cachedDocket) {
          setDocket(cachedDocket);
          setSelectedDate(cachedDocket.scheduleDate);
        }
        if (cachedSchedule) setSchedule(cachedSchedule);
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  const dateMismatch = selectedDate !== docket.scheduleDate;

  const courtCases = useMemo(() => {
    if (dateMismatch) return [];
    return selectedCourt === "ALL"
      ? docket.cases
      : docket.cases.filter((c) => c.courtId === selectedCourt);
  }, [docket.cases, selectedCourt, dateMismatch]);

  const courtWaves = useMemo(() => {
    if (dateMismatch) return [];
    return selectedCourt === "ALL"
      ? schedule.waves
      : schedule.waves.filter((w) => w.courtId === selectedCourt);
  }, [schedule.waves, selectedCourt, dateMismatch]);

  const readinessCounts = useMemo(() => {
    const counts = {
      READY: 0,
      UNREADY_SUMMONS: 0,
      BLOCKED_BNSS_SEC35: 0,
      DEFECTIVE_FILING: 0,
      OTHER: 0,
    };
    for (const c of courtCases) {
      if (c.readinessStatus === "READY" || c.readinessStatus === "IVR_CONFIRMED") {
        counts.READY++;
      } else if (c.readinessStatus === "UNREADY_SUMMONS" || c.readinessStatus === "IVR_UNABLE") {
        counts.UNREADY_SUMMONS++;
      } else if (c.readinessStatus === "BLOCKED_BNSS_SEC35") {
        counts.BLOCKED_BNSS_SEC35++;
      } else if (c.readinessStatus === "DEFECTIVE_FILING") {
        counts.DEFECTIVE_FILING++;
      } else {
        counts.OTHER++;
      }
    }
    return counts;
  }, [courtCases]);

  const hearingSummary = useMemo(() => {
    let scheduled = 0;
    let completed = 0;
    let pending = 0;
    let adjourned = 0;
    for (const w of courtWaves) {
      if (w.status === "SCHEDULED") scheduled++;
      else if (w.status === "HEARD") completed++;
      else if (w.status === "ADJOURNED") adjourned++;
      else pending++;
    }
    return { scheduled, completed, pending, adjourned };
  }, [courtWaves]);

  const priorityCases = useMemo(() => {
    return courtCases
      .filter((c) => c.urgencyTier === 1 || c.stage === "BAIL" || c.adjournmentsUsed >= 2)
      .slice(0, 8);
  }, [courtCases]);

  const urgentCount = useMemo(
    () => courtCases.filter((c) => c.urgencyTier === 1).length,
    [courtCases]
  );
  const vcCount = useMemo(
    () => courtCases.filter((c) => c.needsJailVc).length,
    [courtCases]
  );

  async function handleUploadAndRefresh(file: File) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadDocket(file, "Khordha");
      setDocket(uploaded.data);
      setSelectedDate(uploaded.data.scheduleDate);
      const opt = await optimizeWaves(uploaded.data.docketId);
      setSchedule(opt.data);
      setOfflineFallback(uploaded.offlineFallback || opt.offlineFallback);
      setActivities(loadCourtActivity());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import cause list");
    } finally {
      setBusy(false);
    }
  }

  const totalForBar = Math.max(1, courtCases.length);
  const unreadyTotal =
    readinessCounts.UNREADY_SUMMONS +
    readinessCounts.BLOCKED_BNSS_SEC35 +
    readinessCounts.DEFECTIVE_FILING +
    readinessCounts.OTHER;

  return (
    <section className="space-y-4">
      {/* Shared Court & Date Context Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-950">
                Judge &amp; Bench Clerk Daily Overview
              </h2>
              <HonestyLedgerBadge mode={docket.sourceMode} label="CIS/HRMS" />
              <HonestyLedgerBadge mode={schedule.sourceMode} label="MILP" />
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {docket.districtName} · Docket{" "}
              <span className="font-mono font-semibold">{docket.docketId}</span> ({docket.sourceFilename})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCourt}
              onChange={(e) => setSelectedCourt(e.target.value)}
              aria-label="Court Selector"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0f4c5c] focus:outline-none"
            >
              <option value="ALL">All 10 Courts</option>
              {COURTS.map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-[#0f4c5c]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Schedule Date Selector"
                className="bg-transparent font-mono text-xs focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Quick Actions Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadAndRefresh(f);
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5 text-[#0f4c5c]" />
              Upload Cause List
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUploadAndRefresh(generateKhordha300CsvFile())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] hover:bg-teal-100 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? "Importing..." : "Load Khordha 300-Case Complex"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/court/cause-list"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cause List Register
            </Link>
            <Link
              to="/court/live-operations"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Live Court Ops
            </Link>
            <Link
              to="/display"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Monitor className="h-3.5 w-3.5" />
              Corridor Board
            </Link>
            <Link
              to="/court/scheduler"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
            >
              <Gavel className="h-3.5 w-3.5 text-amber-300" />
              Open Wave Scheduler
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      <StatusBanners offlineFallback={offlineFallback} errorMessage={errorMsg} />

      {loadingInitial ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading courtroom snapshot...
        </div>
      ) : dateMismatch ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center space-y-2">
          <div className="text-sm font-semibold text-amber-950">
            No docket loaded for {selectedDate}
          </div>
          <p className="text-xs text-amber-900">
            The active docket is for <span className="font-mono font-semibold">{docket.scheduleDate}</span>.
            Upload a cause list for {selectedDate} or reset the date selector.
          </p>
          <button
            type="button"
            onClick={() => setSelectedDate(docket.scheduleDate)}
            className="rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
          >
            Return to {docket.scheduleDate}
          </button>
        </div>
      ) : (
        <>
          <OverviewKpiStrip
            totalCases={courtCases.length}
            readyCount={readinessCounts.READY}
            unreadyCount={unreadyTotal}
            urgentCount={urgentCount}
            vcCount={vcCount}
            clashesAfter={schedule.clashesAfter}
            clashesBefore={schedule.clashesBefore}
          />

          {/* Readiness Breakdown + Today's Hearing Summary */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Case Readiness Breakdown</h3>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {courtCases.length} total
                </span>
              </div>

              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  style={{ width: `${(readinessCounts.READY / totalForBar) * 100}%` }}
                  className="bg-emerald-600"
                  title="Ready"
                />
                <div
                  style={{ width: `${(readinessCounts.UNREADY_SUMMONS / totalForBar) * 100}%` }}
                  className="bg-amber-500"
                  title="Pending Summons"
                />
                <div
                  style={{ width: `${(readinessCounts.BLOCKED_BNSS_SEC35 / totalForBar) * 100}%` }}
                  className="bg-rose-600"
                  title="BNSS Sec 35 Blocked"
                />
                <div
                  style={{ width: `${(readinessCounts.DEFECTIVE_FILING / totalForBar) * 100}%` }}
                  className="bg-slate-500"
                  title="Defective Filing"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                  <div className="text-[11px] text-slate-500">Ready</div>
                  <div className="font-bold text-emerald-700 tabular-nums">
                    {readinessCounts.READY}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                  <div className="text-[11px] text-slate-500">Pending Summons</div>
                  <div className="font-bold text-amber-700 tabular-nums">
                    {readinessCounts.UNREADY_SUMMONS}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                  <div className="text-[11px] text-slate-500">BNSS Sec 35 Bar</div>
                  <div className="font-bold text-rose-700 tabular-nums">
                    {readinessCounts.BLOCKED_BNSS_SEC35}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50/70 p-2">
                  <div className="text-[11px] text-slate-500">e-Filing Defects</div>
                  <div className="font-bold text-slate-800 tabular-nums">
                    {readinessCounts.DEFECTIVE_FILING}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Hearing Summary</h3>
                <span className="font-mono text-[11px] text-[#0f4c5c] font-semibold tabular-nums">
                  {courtWaves.length} wave slots
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Scheduled Waves</div>
                  <div className="mt-0.5 text-lg font-bold text-[#0f4c5c]">
                    {hearingSummary.scheduled}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Completed (Heard)</div>
                  <div className="mt-0.5 text-lg font-bold text-emerald-700">
                    {hearingSummary.completed}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Standby / Pending</div>
                  <div className="mt-0.5 text-lg font-bold text-amber-700">
                    {hearingSummary.pending}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Adjourned</div>
                  <div className="mt-0.5 text-lg font-bold text-slate-700">
                    {hearingSummary.adjourned}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Priority Cases */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Priority Cases (Urgent Bail, Tier 1 &amp; Adjournment-Capped)
              </h3>
              <Link
                to="/court/scheduler"
                className="text-xs font-semibold text-[#0f4c5c] hover:underline"
              >
                Manage in Wave Scheduler →
              </Link>
            </div>

            {priorityCases.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No priority or adjournment-capped cases in this filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-2 pr-3">CNR</th>
                      <th className="py-2 pr-3">Court</th>
                      <th className="py-2 pr-3">Type / Stage</th>
                      <th className="py-2 pr-3">Priority</th>
                      <th className="py-2 pr-3">Adjournments</th>
                      <th className="py-2">Readiness</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {priorityCases.map((c) => (
                      <tr key={c.cnr}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">
                          {c.cnr}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{c.courtId.replace("_", " ")}</td>
                        <td className="py-2 pr-3 text-slate-700">
                          {c.caseType} · {c.stage}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={
                              c.urgencyTier === 1
                                ? "rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-200"
                                : "rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200"
                            }
                          >
                            Tier {c.urgencyTier}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-slate-700">
                          {c.adjournmentsUsed} / 3
                        </td>
                        <td className="py-2 text-[11px] font-medium text-slate-700">
                          {c.readinessStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Alerts Panel + Recent Activity Feed */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h3 className="text-sm font-semibold text-slate-900">Operational Alerts</h3>
              </div>

              <div className="space-y-2 text-xs">
                {readinessCounts.BLOCKED_BNSS_SEC35 > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                    <strong>{readinessCounts.BLOCKED_BNSS_SEC35} case(s)</strong> blocked under{" "}
                    <strong>BNSS Sec 35</strong> (electronic police notice requires physical service).
                  </div>
                )}
                {readinessCounts.UNREADY_SUMMONS > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                    <strong>{readinessCounts.UNREADY_SUMMONS} case(s)</strong> awaiting NSTEP summons
                    service confirmation.
                  </div>
                )}
                {readinessCounts.DEFECTIVE_FILING > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800">
                    <strong>{readinessCounts.DEFECTIVE_FILING} filing(s)</strong> flagged for Orissa
                    e-Filing Rules 2024 defects (review in Moharir Console).
                  </div>
                )}
                {schedule.clashesAfter > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                    <strong>{schedule.clashesAfter} advocate conflict(s)</strong> remain — run Wave
                    Optimization.
                  </div>
                )}
                {unreadyTotal === 0 && schedule.clashesAfter === 0 && (
                  <p className="py-3 text-slate-500">
                    No active statutory blocks, filing defects, or scheduling conflicts.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#0f4c5c]" />
                <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
              </div>

              {activities.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">
                  No docket imports or wave optimizations recorded in this browser session yet.
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {activities.slice(0, 6).map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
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
        </>
      )}
    </section>
  );
}
