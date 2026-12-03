import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  Play,
  Search,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { ImpactMetricStrip } from "../components/waves/ImpactMetricStrip";
import { PassoverDrawer } from "../components/waves/PassoverDrawer";
import { WaveMatrixGrid } from "../components/waves/WaveMatrixGrid";
import { WaveSlotDetailDrawer } from "../components/waves/WaveSlotDetailDrawer";
import { recordCourtActivity } from "../lib/courtActivity";
import { loadCachedDocketUpload, loadCachedWaveSchedule } from "../lib/indexedDb";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { ensureLiveDocket, optimizeWaves } from "../services/apiClient";
import type { DocketUploadResponse, WaveScheduleResponse, WaveSlot } from "../types/contracts";

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);

export function WaveSchedulerPage() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [courtFilter, setCourtFilter] = useState("FOCUSED_2");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<WaveSlot | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([loadCachedDocketUpload(), loadCachedWaveSchedule()])
      .then(([cachedDocket, cachedSchedule]) => {
        if (cachedDocket) setDocket(cachedDocket);
        if (cachedSchedule) setSchedule(cachedSchedule);
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  const filteredWaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedule.waves.filter((slot) => {
      const courtMatch =
        courtFilter === "ALL"
          ? true
          : courtFilter === "FOCUSED_2"
            ? slot.courtId === "COURT_01" || slot.courtId === "COURT_02"
            : slot.courtId === courtFilter;
      const tierMatch = tierFilter === "ALL" || String(slot.urgencyTier) === tierFilter;
      const queryMatch =
        !q || slot.cnr.toLowerCase().includes(q) || slot.advocateId.toLowerCase().includes(q);
      return courtMatch && tierMatch && queryMatch;
    });
  }, [schedule.waves, courtFilter, tierFilter, searchQuery]);

  const caseByCnr = useMemo(() => {
    const map = new Map(docket.cases.map((c) => [c.cnr, c]));
    return map;
  }, [docket.cases]);

  const diagnostics = useMemo(() => {
    const cellMins = new Map<string, number>();
    const waveVc = new Map<string, number>();
    for (const s of filteredWaves) {
      const cellKey = `${s.courtId}::${s.waveLabel}`;
      cellMins.set(cellKey, (cellMins.get(cellKey) ?? 0) + s.estMins);
      if (s.needsJailVc) {
        waveVc.set(s.waveLabel, (waveVc.get(s.waveLabel) ?? 0) + 1);
      }
    }
    const overloadedCells = Array.from(cellMins.values()).filter((m) => m > 66).length;
    const overloadedVcWaves = Array.from(waveVc.values()).filter(
      (v) => v > schedule.vcBoothCap
    ).length;
    return {
      overloadedCells,
      overloadedVcWaves,
      hasConflicts: schedule.clashesAfter > 0,
      overflowCount: schedule.overflowCases.length,
    };
  }, [filteredWaves, schedule.vcBoothCap, schedule.clashesAfter, schedule.overflowCases.length]);

  async function handleOptimize() {
    setBusy(true);
    setErrorMsg(null);
    setApprovedAt(null);
    try {
      const synced = await ensureLiveDocket(docket);
      setDocket(synced.data);
      const res = await optimizeWaves(synced.data.docketId);
      setSchedule(res.data);
      setOfflineFallback(synced.offlineFallback || res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to optimize waves");
    } finally {
      setBusy(false);
    }
  }

  function handleApproveSchedule() {
    const ts = new Date().toLocaleTimeString();
    setApprovedAt(ts);
    setReviewOpen(false);
    recordCourtActivity({
      type: "OPTIMIZE",
      title: `Wave Schedule Approved (${docket.docketId})`,
      detail: `${schedule.waves.length} slots approved at ${ts} · Clashes ${schedule.clashesAfter}`,
      sourceMode: schedule.sourceMode,
    });
  }

  const hasAnyWarning =
    diagnostics.overloadedCells > 0 ||
    diagnostics.overloadedVcWaves > 0 ||
    diagnostics.hasConflicts ||
    diagnostics.overflowCount > 0;

  return (
    <section className="space-y-4">
      {/* Header & Primary Scheduler Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-950">
              Bailey-Welch 6-Wave Scheduler
            </h2>
            <HonestyLedgerBadge mode={docket.sourceMode} label="CIS" />
            <HonestyLedgerBadge mode={schedule.sourceMode} label="HiGHS MILP" />
          </div>
          <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
            Docket <span className="font-mono font-semibold">{docket.docketId}</span> ·{" "}
            {schedule.waves.length} scheduled slots · {docket.passoverCount} pass-overs ·{" "}
            <Link to="/court/cause-list" className="font-semibold text-[#0f4c5c] hover:underline">
              Edit / Import Cause List →
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleOptimize()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#0a3642] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {busy ? "Optimizing..." : "Optimize Waves"}
          </button>

          <button
            type="button"
            onClick={() => setReviewOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-[#0f4c5c]" />
            Review Schedule
          </button>

          <button
            type="button"
            onClick={handleApproveSchedule}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
            {approvedAt ? `Approved (${approvedAt})` : "Approve Schedule"}
          </button>

          <a
            href={schedule.pdfUrl || `/api/dockets/${encodeURIComponent(docket.docketId)}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Cause-List PDF
          </a>
        </div>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        successMessage={
          approvedAt
            ? `Schedule approved for ${docket.docketId} at ${approvedAt}. Notified morning rural locks remain preserved.`
            : null
        }
        errorMessage={errorMsg}
      />

      {reviewOpen && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>Pre-Approval Schedule Review:</strong> {schedule.waves.length} scheduled slots
            across 6 waves · {schedule.overflowCases.length} overflow/unscheduled ·{" "}
            {schedule.clashesAfter.toFixed(1)} advocate clashes · Solve latency{" "}
            <span className="font-mono font-semibold">{schedule.solveTimeMs} ms</span>.
          </div>
          <button
            type="button"
            onClick={handleApproveSchedule}
            className="rounded-lg bg-[#0f4c5c] px-3 py-1.5 font-semibold text-white hover:bg-[#0a3642]"
          >
            Confirm &amp; Approve
          </button>
        </div>
      )}

      {hasAnyWarning && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {diagnostics.overloadedCells > 0 && (
              <span>
                <strong>{diagnostics.overloadedCells}</strong> courtroom wave cell(s) exceed 66-min
                capacity
              </span>
            )}
            {diagnostics.overloadedVcWaves > 0 && (
              <span>
                <strong>{diagnostics.overloadedVcWaves}</strong> wave(s) exceed{" "}
                {schedule.vcBoothCap} Jail-VC booths
              </span>
            )}
            {diagnostics.hasConflicts && (
              <span>
                <strong>{schedule.clashesAfter}</strong> advocate scheduling conflict(s) remain
              </span>
            )}
            {diagnostics.overflowCount > 0 && (
              <span>
                <strong>{diagnostics.overflowCount}</strong> unscheduled overflow case(s) (partial
                schedule)
              </span>
            )}
          </div>
        </div>
      )}

      <ImpactMetricStrip schedule={schedule} />

      {/* Filters, Case Search & Priority Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
            aria-label="Courtroom Filter"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="FOCUSED_2">Courts 1–2 (Fast View)</option>
            <option value="ALL">All 10 Courts</option>
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            aria-label="Priority Tier Filter"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All Priority Tiers</option>
            <option value="1">Tier 1 (Custody / Bail)</option>
            <option value="2">Tier 2 (Evidence / Senior)</option>
            <option value="3">Tier 3 (Routine)</option>
          </select>

          <div className="relative min-w-48">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search CNR or Advocate..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-bold text-rose-800">
            T1 Urgent
          </span>
          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800">
            T2 High
          </span>
          <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">
            T3 Routine
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
            <Lock className="h-3 w-3" /> Rural Lock
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
            <Video className="h-3 w-3" /> Jail VC
          </span>
        </div>
      </div>

      {loadingInitial ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading wave schedule...
        </div>
      ) : filteredWaves.length === 0 && schedule.waves.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
          <p className="text-xs text-slate-600">
            No scheduled wave slots match the current courtroom, priority, or search filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setCourtFilter("ALL");
              setTierFilter("ALL");
              setSearchQuery("");
            }}
            className="rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
          >
            Reset Filters (Show All {schedule.waves.length} Slots)
          </button>
        </div>
      ) : (
        <WaveMatrixGrid
          waves={filteredWaves}
          vcBoothCap={schedule.vcBoothCap}
          pulledStandbyCnr={schedule.pulledStandbyCnr}
          selectedSlotId={selectedSlot?.slotId ?? null}
          onSelectSlot={setSelectedSlot}
        />
      )}

      {schedule.overflowCases.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
          <div className="font-semibold">
            Unscheduled / Overflow Cases ({schedule.overflowCases.length})
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px]">
            {schedule.overflowCases.map((cnr) => (
              <span key={cnr} className="rounded border border-amber-300 bg-white px-2 py-0.5">
                {cnr}
              </span>
            ))}
          </div>
        </div>
      )}

      <PassoverDrawer cases={docket.cases} />

      <WaveSlotDetailDrawer
        slot={selectedSlot}
        caseRecord={selectedSlot ? caseByCnr.get(selectedSlot.cnr) : undefined}
        onClose={() => setSelectedSlot(null)}
      />
    </section>
  );
}
