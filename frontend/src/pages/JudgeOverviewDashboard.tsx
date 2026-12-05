import {
  AlertCircle,
  ArrowRight,
  ChevronRight,
  FileUp,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { OverviewKpiStrip } from "../components/overview/OverviewKpiStrip";
import { loadCourtActivity, type CourtActivityItem } from "../lib/courtActivity";
import { formatReadinessStatus } from "../lib/formatters";
import { loadCachedDocketUpload, loadCachedWaveSchedule } from "../lib/indexedDb";
import {
  generateKhordha300CsvFile,
  MOCK_DOCKET_UPLOAD,
  MOCK_WAVE_SCHEDULE,
} from "../mocks/contractMocks";
import { generateKhordhaReadinessFeed } from "../mocks/waveMocks";
import { enrichDocket, optimizeWaves, uploadDocket } from "../services/apiClient";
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
        if (cachedSchedule && (!cachedDocket || cachedSchedule.docketId === cachedDocket.docketId)) {
          setSchedule(cachedSchedule);
        }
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
      .slice(0, 6);
  }, [courtCases]);

  const urgentCount = useMemo(
    () => courtCases.filter((c) => c.urgencyTier === 1).length,
    [courtCases]
  );

  async function handleUploadAndRefresh(file: File, applyKhordhaReadiness = false) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadDocket(file, "Khordha");
      let activeDocket = uploaded.data;
      let fallbackUsed = uploaded.offlineFallback;
      if (applyKhordhaReadiness) {
        const enriched = await enrichDocket(
          uploaded.data.docketId,
          generateKhordhaReadinessFeed(),
          uploaded.data
        );
        activeDocket = enriched.data;
        fallbackUsed = fallbackUsed || enriched.offlineFallback;
      }
      setDocket(activeDocket);
      setSelectedDate(activeDocket.scheduleDate);
      const opt = await optimizeWaves(activeDocket.docketId);
      setSchedule(opt.data);
      setOfflineFallback(fallbackUsed || opt.offlineFallback);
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
    <section className="space-y-8 pb-8">
      {/* Header & Controls */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Court overview</h1>
            <p className="mt-1 text-sm text-slate-600">
              {docket.districtName} · {docket.scheduleDate} ·{" "}
              <span className="font-mono text-xs">{docket.docketId}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <HonestyLedgerBadge mode={docket.sourceMode} label="CIS/HRMS" />
            <HonestyLedgerBadge mode={schedule.sourceMode} label="MILP" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedCourt}
              onChange={(e) => setSelectedCourt(e.target.value)}
              aria-label="Court Selector"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#104B55] focus:outline-none"
            >
              <option value="ALL">All 10 courts</option>
              {COURTS.map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Schedule Date Selector"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-[#104B55] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleUploadAndRefresh(f);
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5 text-[#104B55]" />
              Upload cause list
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUploadAndRefresh(generateKhordha300CsvFile(), true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#104B55] hover:bg-slate-50 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? "Importing..." : "Load 300-case sample"}
            </button>

            <Link
              to="/court/scheduler"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#104B55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B3942]"
            >
              Open scheduler
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      <StatusBanners offlineFallback={offlineFallback} errorMessage={errorMsg} />

      {loadingInitial ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading courtroom snapshot...</div>
      ) : dateMismatch ? (
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-6 text-center space-y-2">
          <div className="text-sm font-semibold text-amber-950">
            No docket loaded for {selectedDate}
          </div>
          <p className="text-xs text-amber-900">
            Active docket date is <span className="font-mono font-semibold">{docket.scheduleDate}</span>.
          </p>
          <button
            type="button"
            onClick={() => setSelectedDate(docket.scheduleDate)}
            className="rounded-md bg-[#104B55] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0B3942]"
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
            clashesAfter={schedule.clashesAfter}
          />

          {/* Case Readiness */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-950">Case readiness</h2>

            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                style={{ width: `${(readinessCounts.READY / totalForBar) * 100}%` }}
                className="bg-emerald-700"
                title="Ready"
              />
              <div
                style={{ width: `${(readinessCounts.UNREADY_SUMMONS / totalForBar) * 100}%` }}
                className="bg-amber-500"
                title="Pending summons"
              />
              <div
                style={{ width: `${(readinessCounts.BLOCKED_BNSS_SEC35 / totalForBar) * 100}%` }}
                className="bg-rose-600"
                title="Section 35 bar"
              />
              <div
                style={{ width: `${(readinessCounts.DEFECTIVE_FILING / totalForBar) * 100}%` }}
                className="bg-slate-500"
                title="Filing defects"
              />
            </div>

            <div className="grid grid-cols-1 gap-x-10 gap-y-2.5 text-sm sm:grid-cols-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-700" />
                  Ready
                </span>
                <span className="font-semibold text-slate-950 tabular-nums">
                  {readinessCounts.READY}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Pending summons
                </span>
                <span className="font-semibold text-slate-950 tabular-nums">
                  {readinessCounts.UNREADY_SUMMONS}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  Section 35 bar
                </span>
                <span className="font-semibold text-slate-950 tabular-nums">
                  {readinessCounts.BLOCKED_BNSS_SEC35}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Filing defects
                </span>
                <span className="font-semibold text-slate-950 tabular-nums">
                  {readinessCounts.DEFECTIVE_FILING}
                </span>
              </div>
            </div>
          </div>

          {/* Priority Cases */}
          <div className="space-y-3 border-t border-slate-200 pt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950">Priority cases</h2>
              <Link
                to="/court/cause-list"
                className="text-xs font-semibold text-[#104B55] hover:underline"
              >
                View all →
              </Link>
            </div>

            {priorityCases.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">
                No priority or adjournment-capped cases in this scope.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pr-4">Case</th>
                      <th className="py-2.5 pr-4">Court</th>
                      <th className="py-2.5 pr-4">Priority</th>
                      <th className="py-2.5 pr-4">Adjournments</th>
                      <th className="py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {priorityCases.map((c) => (
                      <tr key={c.cnr} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-mono text-xs font-medium text-slate-900">
                          {c.cnr}
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {c.courtId.replace("COURT_", "")}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={
                              c.urgencyTier === 1
                                ? "font-semibold text-rose-700"
                                : "text-slate-700"
                            }
                          >
                            Tier {c.urgencyTier}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                          {c.adjournmentsUsed} / 3
                        </td>
                        <td className="py-3">
                          <span
                            className={
                              c.readinessStatus === "READY"
                                ? "font-medium text-emerald-700"
                                : "font-medium text-amber-700"
                            }
                          >
                            {formatReadinessStatus(c.readinessStatus)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Needs Attention */}
          <div className="space-y-3 border-t border-slate-200 pt-6">
            <h2 className="text-base font-bold text-slate-950">Needs attention</h2>

            {unreadyTotal === 0 && schedule.clashesAfter === 0 ? (
              <p className="py-2 text-sm text-slate-500">
                No pending summons, statutory blocks, or filing defects.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {readinessCounts.BLOCKED_BNSS_SEC35 > 0 && (
                  <Link
                    to="/court/cause-list"
                    className="flex items-center justify-between py-3 text-sm hover:bg-slate-50/70"
                  >
                    <span className="inline-flex items-center gap-3 text-slate-800">
                      <AlertCircle className="h-4 w-4 text-rose-600" />
                      <span>
                        {readinessCounts.BLOCKED_BNSS_SEC35} cases blocked under BNSS Sec 35
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                )}
                {readinessCounts.UNREADY_SUMMONS > 0 && (
                  <Link
                    to="/court/cause-list"
                    className="flex items-center justify-between py-3 text-sm hover:bg-slate-50/70"
                  >
                    <span className="inline-flex items-center gap-3 text-slate-800">
                      <AlertCircle className="h-4 w-4 text-amber-600" />
                      <span>
                        {readinessCounts.UNREADY_SUMMONS} cases awaiting summons confirmation
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                )}
                {readinessCounts.DEFECTIVE_FILING > 0 && (
                  <Link
                    to="/moharir"
                    className="flex items-center justify-between py-3 text-sm hover:bg-slate-50/70"
                  >
                    <span className="inline-flex items-center gap-3 text-slate-800">
                      <AlertCircle className="h-4 w-4 text-slate-500" />
                      <span>{readinessCounts.DEFECTIVE_FILING} filings require defect review</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                )}
                {schedule.clashesAfter > 0 && (
                  <Link
                    to="/court/scheduler"
                    className="flex items-center justify-between py-3 text-sm hover:bg-slate-50/70"
                  >
                    <span className="inline-flex items-center gap-3 text-slate-800">
                      <AlertCircle className="h-4 w-4 text-rose-600" />
                      <span>
                        {schedule.clashesAfter} advocate scheduling conflicts remain
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Today's Hearing Summary & Recent Activity */}
          <div className="grid gap-10 border-t border-slate-200 pt-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">Today&apos;s hearings</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {courtWaves.length} slots
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm tabular-nums">
                <div className="border-l-2 border-[#104B55] pl-3">
                  <div className="text-xl font-semibold text-slate-950">
                    {hearingSummary.scheduled}
                  </div>
                  <div className="text-xs text-slate-600">Scheduled</div>
                </div>
                <div className="border-l-2 border-emerald-600 pl-3">
                  <div className="text-xl font-semibold text-emerald-700">
                    {hearingSummary.completed}
                  </div>
                  <div className="text-xs text-slate-600">Completed</div>
                </div>
                <div className="border-l-2 border-amber-500 pl-3">
                  <div className="text-xl font-semibold text-amber-700">
                    {hearingSummary.pending}
                  </div>
                  <div className="text-xs text-slate-600">Standby / Pending</div>
                </div>
                <div className="border-l-2 border-slate-300 pl-3">
                  <div className="text-xl font-semibold text-slate-700">
                    {hearingSummary.adjourned}
                  </div>
                  <div className="text-xs text-slate-600">Adjourned</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-base font-bold text-slate-950">Recent activity</h2>
              {activities.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No docket imports or wave optimizations recorded in this browser session yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activities.slice(0, 4).map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start justify-between gap-3 py-2.5 text-sm"
                    >
                      <div>
                        <div className="font-medium text-slate-900">{act.title}</div>
                        <div className="text-xs text-slate-500">{act.detail}</div>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">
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
