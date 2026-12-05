import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Download,
  Lock,
  Play,
  Search,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CaseDetailDrawer } from "../components/causelist/CaseDetailDrawer";
import { StatusBanners } from "../components/layout/StatusBanners";
import { ImpactMetricStrip } from "../components/waves/ImpactMetricStrip";
import { PassoverDrawer } from "../components/waves/PassoverDrawer";
import { UnscheduledReadyDrawer } from "../components/waves/UnscheduledReadyDrawer";
import { WaveMatrixGrid } from "../components/waves/WaveMatrixGrid";
import { WaveSlotDetailDrawer } from "../components/waves/WaveSlotDetailDrawer";
import { recordCourtActivity } from "../lib/courtActivity";
import { COURT_IDS, formatAdvocateName } from "../lib/formatters";
import { useGatewayStatus } from "../lib/gatewayStatus";
import {
  cacheWaveSchedule,
  loadCachedDocketUpload,
  loadCachedWaveSchedule,
  subscribeCorridorSync,
} from "../lib/indexedDb";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { ensureLiveDocket, optimizeWaves, resolveApiUrl } from "../services/apiClient";
import type {
  CaseRecord,
  DocketUploadResponse,
  SourceMode,
  WaveScheduleResponse,
  WaveSlot,
} from "../types/contracts";

type ScheduleLifecycle = "IMPORTED" | "OPTIMIZED_DRAFT" | "UNDER_REVIEW" | "APPROVED_LOCAL";

function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function WaveSchedulerPage() {
  const gateway = useGatewayStatus();
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [hasCachedSchedule, setHasCachedSchedule] = useState(false);
  const [hasOptimizedInSession, setHasOptimizedInSession] = useState(false);
  const [courtFilter, setCourtFilter] = useState("FOCUSED_2");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [onlyLocked, setOnlyLocked] = useState(false);
  const [onlyJailVc, setOnlyJailVc] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<WaveSlot | null>(null);
  const [selectedCase, setSelectedCase] = useState<CaseRecord | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [copiedCis, setCopiedCis] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      void Promise.all([loadCachedDocketUpload(), loadCachedWaveSchedule()])
        .then(([cachedDocket, cachedSchedule]) => {
          if (cachedDocket && cachedDocket.docketId !== MOCK_DOCKET_UPLOAD.docketId) {
            setDocket(cachedDocket);
          }
          if (
            cachedSchedule &&
            cachedSchedule.sourceMode === "LIVE_ENGINE" &&
            (!cachedDocket || cachedSchedule.docketId === cachedDocket.docketId)
          ) {
            setSchedule(cachedSchedule);
            setHasCachedSchedule(true);
          }
        })
        .finally(() => setLoadingInitial(false));
    };
    load();
    return subscribeCorridorSync(load);
  }, []);

  const caseByCnr = useMemo(() => {
    return new Map(docket.cases.map((c) => [c.cnr, c]));
  }, [docket.cases]);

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
      const lockMatch = !onlyLocked || slot.notifiedLocked;
      const vcMatch = !onlyJailVc || slot.needsJailVc;
      const advName = formatAdvocateName(slot.advocateId).toLowerCase();
      const queryMatch =
        !q ||
        slot.cnr.toLowerCase().includes(q) ||
        slot.advocateId.toLowerCase().includes(q) ||
        advName.includes(q);
      return courtMatch && tierMatch && lockMatch && vcMatch && queryMatch;
    });
  }, [schedule.waves, courtFilter, tierFilter, onlyLocked, onlyJailVc, searchQuery]);

  // Complete docket accounting: scheduled + unscheduled ready + pass-over = total imported
  const accounting = useMemo(() => {
    const scheduledCnrs = new Set(schedule.waves.map((w) => w.cnr));
    const readyCases = docket.cases.filter(
      (c) => c.readinessStatus === "READY" || c.readinessStatus === "IVR_CONFIRMED"
    );
    const passoverCases = docket.cases.filter(
      (c) => c.readinessStatus !== "READY" && c.readinessStatus !== "IVR_CONFIRMED"
    );
    const unscheduledReadyCases = readyCases.filter((c) => !scheduledCnrs.has(c.cnr));
    return {
      totalImported: docket.cases.length,
      scheduledCount: schedule.waves.length,
      readyCount: readyCases.length,
      unscheduledReadyCases,
      passoverCases,
    };
  }, [docket.cases, schedule.waves]);

  // Full-schedule constraint verification across all 10 courts
  const diagnostics = useMemo(() => {
    const cellMins = new Map<string, number>();
    const waveVc = new Map<string, number>();
    const waveAdvocateCourts = new Map<string, Set<string>>();
    const advocateWaveBlocks = new Set<string>();
    let lockedCount = 0;

    for (const s of schedule.waves) {
      const cellKey = `${s.courtId}::${s.waveLabel}`;
      cellMins.set(cellKey, (cellMins.get(cellKey) ?? 0) + s.estMins);
      if (s.needsJailVc) {
        waveVc.set(s.waveLabel, (waveVc.get(s.waveLabel) ?? 0) + 1);
      }
      if (s.notifiedLocked) {
        lockedCount++;
      }
      const advKey = `${s.waveLabel}::${s.advocateId}`;
      const courtsSet = waveAdvocateCourts.get(advKey) ?? new Set<string>();
      courtsSet.add(s.courtId);
      waveAdvocateCourts.set(advKey, courtsSet);
      advocateWaveBlocks.add(`${s.advocateId}::${s.waveLabel}`);
    }

    const overloadedCells = Array.from(cellMins.values()).filter((m) => m > 66).length;
    const overloadedVcWaves = Array.from(waveVc.values()).filter(
      (v) => v > schedule.vcBoothCap
    ).length;
    const advocateClashCount = Array.from(waveAdvocateCourts.values()).filter(
      (set) => set.size > 1
    ).length;

    return {
      overloadedCells,
      overloadedVcWaves,
      advocateClashCount,
      advocateCourtShifts: advocateWaveBlocks.size,
      lockedCount,
      hasConflicts:
        (schedule.sourceMode === "LIVE_ENGINE" && schedule.clashesAfter > 0) ||
        advocateClashCount > 0,
      unscheduledReadyCount: accounting.unscheduledReadyCases.length,
    };
  }, [
    schedule.waves,
    schedule.vcBoothCap,
    schedule.sourceMode,
    schedule.clashesAfter,
    accounting.unscheduledReadyCases.length,
  ]);

  const isOfflineOrSandbox =
    offlineFallback || !gateway.browserOnline || !gateway.gatewayReachable;
  const effectiveScheduleMode: SourceMode = isOfflineOrSandbox
    ? "SANDBOX_ADAPTER_v2026.12"
    : schedule.sourceMode;

  const lifecycle: ScheduleLifecycle = useMemo(() => {
    if (approvedAt) return "APPROVED_LOCAL";
    if (reviewOpen) return "UNDER_REVIEW";
    if (hasOptimizedInSession || hasCachedSchedule) return "OPTIMIZED_DRAFT";
    return "IMPORTED";
  }, [approvedAt, reviewOpen, hasOptimizedInSession, hasCachedSchedule]);

  async function handleOptimize() {
    setBusy(true);
    setErrorMsg(null);
    setApprovedAt(null);
    try {
      const synced = await ensureLiveDocket(docket);
      setDocket(synced.data);
      const res = await optimizeWaves(synced.data.docketId);
      setSchedule(res.data);
      setHasCachedSchedule(true);
      setHasOptimizedInSession(true);
      setOfflineFallback(synced.offlineFallback || res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to optimize waves");
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveSchedule() {
    const ts = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" });
    setApprovedAt(ts);
    setReviewOpen(false);
    await cacheWaveSchedule(schedule);
    recordCourtActivity({
      type: "OPTIMIZE",
      title: `Schedule Approved Locally (${docket.docketId})`,
      detail: `${schedule.waves.length} slots signed off at ${ts} IST · ${accounting.unscheduledReadyCases.length} unplaced`,
      sourceMode: effectiveScheduleMode,
    });
  }

  async function handleCopyCisHelper() {
    const lines = [
      `TARIKH'0' CIS 4.0 BENCH CLERK COPY-PASTE (${districtTitle} · ${schedule.scheduleDate})`,
      "COURT | WAVE | CNR | STAGE | ADVOCATE | LOCKED",
      ...[...filteredWaves]
        .sort(
          (a, b) =>
            a.courtId.localeCompare(b.courtId) ||
            a.waveLabel.localeCompare(b.waveLabel) ||
            a.cnr.localeCompare(b.cnr)
        )
        .map(
          (s) =>
            `${s.courtId} | ${s.waveLabel} | ${s.cnr} | ${caseByCnr.get(s.cnr)?.stage ?? "HEARING"} | ${formatAdvocateName(s.advocateId)} | ${s.notifiedLocked ? "LOCKED" : "FLEX"}`
        ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedCis(true);
      window.setTimeout(() => setCopiedCis(false), 2500);
    } catch {
      setErrorMsg("Clipboard write blocked by browser permissions.");
    }
  }

  const hasSolverWarnings =
    diagnostics.overloadedCells > 0 ||
    diagnostics.overloadedVcWaves > 0 ||
    diagnostics.hasConflicts;

  const districtTitle = docket.districtName.includes("Complex")
    ? docket.districtName
    : `${docket.districtName.split(" ")[0]} District Complex`;

  const lifecycleMeta = useMemo(() => {
    if (lifecycle === "APPROVED_LOCAL") {
      return {
        badge: `Approved (${approvedAt} IST)`,
        badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
        guidance:
          "This schedule is signed off locally and synced to the Corridor Display. Re-optimize anytime if new filings arrive.",
      };
    }
    if (lifecycle === "UNDER_REVIEW") {
      return {
        badge: "Reviewing Schedule",
        badgeClass: "border-teal-200 bg-teal-50 text-teal-800",
        guidance:
          "Check the verification summary below, then click Approve Locally & Sync Board to publish.",
      };
    }
    if (lifecycle === "OPTIMIZED_DRAFT") {
      return {
        badge: hasCachedSchedule && !hasOptimizedInSession ? "Cached Draft" : "Optimized Draft",
        badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
        guidance:
          "Hearings are grouped by court and wave. Inspect unplaced cases below, or click Review & Approve to sign off.",
      };
    }
    return {
      badge: "Draft Ready",
      badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
      guidance:
        "Showing today's local wave plan. Click Optimize Waves to re-solve constraints, or Review & Approve to publish.",
    };
  }, [lifecycle, approvedAt, hasCachedSchedule, hasOptimizedInSession]);

  const hasActiveFilters =
    courtFilter !== "FOCUSED_2" ||
    tierFilter !== "ALL" ||
    onlyLocked ||
    onlyJailVc ||
    searchQuery.trim().length > 0;

  return (
    <section className="space-y-3.5">
      {/* Clean Header: Title + Guidance on Left, Actions + Provenance on Right */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">Wave Scheduler</h2>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${lifecycleMeta.badgeClass}`}
            >
              {lifecycleMeta.badge}
            </span>
            {isOfflineOrSandbox && (
              <span
                title="Live gateway (:8080) is offline. Working from local cache and sandbox schema."
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Offline Mode
              </span>
            )}
          </div>
          <p className="text-xs font-medium text-slate-700 tabular-nums">
            {districtTitle} · {formatDisplayDate(schedule.scheduleDate)} · {accounting.totalImported}{" "}
            Cases · {diagnostics.lockedCount} Morning Locks
          </p>
          <p className="text-xs text-slate-500">{lifecycleMeta.guidance}</p>
        </div>

        <div className="flex flex-col items-start gap-1.5 lg:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleOptimize()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {busy ? "Optimizing..." : "Optimize Waves"}
            </button>

            <button
              type="button"
              onClick={() => setReviewOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                reviewOpen
                  ? "border-[#0f4c5c] bg-teal-50 text-[#0f4c5c]"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-[#0f4c5c]" />
              Review &amp; Approve
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCisHelper()}
              title="Copy filtered wave slots as CIS 4.0 bench clerk text"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedCis ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedCis ? "Copied CIS Text" : "Copy CIS Text"}
            </button>

            {!isOfflineOrSandbox && schedule.sourceMode === "LIVE_ENGINE" ? (
              <a
                href={resolveApiUrl(schedule.pdfUrl || `/api/dockets/${encodeURIComponent(docket.docketId)}/pdf`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </a>
            ) : (
              <button
                type="button"
                disabled
                title="Connect live gateway (:8080) to export server-generated PDF"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-400 cursor-not-allowed"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-400">
            Solver:{" "}
            <span className="font-medium text-slate-500">
              {effectiveScheduleMode === "LIVE_ENGINE" ? "HiGHS MILP (Live)" : "HiGHS MILP (Local)"}
            </span>{" "}
            · Data:{" "}
            <span className="font-medium text-slate-500">
              {docket.sourceMode === "LIVE_ENGINE"
                ? "HRMS / NSTEP Live"
                : "Sandbox Schema v2026.12"}
            </span>
          </p>
        </div>
      </div>

      {/* Success / Error Feedback Only (Offline state is in calm header pill) */}
      <StatusBanners
        offlineFallback={offlineFallback}
        successMessage={
          approvedAt
            ? `Schedule signed off locally at ${approvedAt} IST and synced to Corridor Display.`
            : null
        }
        errorMessage={errorMsg}
      />

      {reviewOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50/50 px-4 py-2.5 text-xs text-slate-800">
          <div>
            <strong>Pre-Approval Verification:</strong> {accounting.scheduledCount} scheduled ·{" "}
            {accounting.unscheduledReadyCases.length} unplaced ·{" "}
            {diagnostics.advocateClashCount} advocate clashes · {diagnostics.overloadedVcWaves}{" "}
            VC-cap warnings · {diagnostics.lockedCount} morning rural locks preserved.
          </div>
          <button
            type="button"
            onClick={() => void handleApproveSchedule()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 font-semibold text-white hover:bg-[#0a3642]"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approve Locally &amp; Sync Board
          </button>
        </div>
      )}

      {/* Single Compact Collapsible Constraint Strip (Only if warnings exist) */}
      {hasSolverWarnings && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-1.5 text-xs text-amber-950">
          <button
            type="button"
            onClick={() => setWarningsExpanded((p) => !p)}
            className="flex w-full items-center justify-between gap-2 text-left font-medium"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                Constraint Advisory:{" "}
                {[
                  diagnostics.overloadedCells > 0 && `${diagnostics.overloadedCells} cell(s) > 66m`,
                  diagnostics.overloadedVcWaves > 0 &&
                    `${diagnostics.overloadedVcWaves} wave(s) > ${schedule.vcBoothCap} VC`,
                  diagnostics.hasConflicts &&
                    `${diagnostics.advocateClashCount} advocate clash(es)`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {warningsExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-amber-800" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-amber-800" />
            )}
          </button>
          {warningsExpanded && (
            <p className="mt-1 pl-5 text-xs text-amber-900">
              Review overloaded waves or click <strong>Optimize Waves</strong> to re-solve with
              current courtroom and Jail-VC constraints.
            </p>
          )}
        </div>
      )}

      <ImpactMetricStrip
        schedule={schedule}
        totalImported={accounting.totalImported}
        unscheduledReadyCount={accounting.unscheduledReadyCases.length}
        passoverCount={accounting.passoverCases.length}
        advocateClashCount={diagnostics.advocateClashCount}
        advocateCourtShifts={diagnostics.advocateCourtShifts}
        isOffline={isOfflineOrSandbox}
      />

      {/* Clean Filter & Quick-View Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Filter
          </span>
          <select
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
            aria-label="Courtroom Filter"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
          >
            <option value="FOCUSED_2">Courts 1–2 (Fast View)</option>
            <option value="ALL">All Courts (10)</option>
            {COURT_IDS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            aria-label="Priority Tier Filter"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All Tiers</option>
            <option value="1">Tier 1 (Custody / Bail)</option>
            <option value="2">Tier 2 (Evidence / Senior)</option>
            <option value="3">Tier 3 (Routine)</option>
          </select>

          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search CNR or Advocate..."
              className="w-full rounded-md border border-slate-300 bg-white py-1 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
            />
          </div>
        </div>

        {/* Clickable Quick-Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5">
            Quick
          </span>
          <button
            type="button"
            onClick={() => setOnlyLocked((prev) => !prev)}
            className={
              onlyLocked
                ? "inline-flex items-center gap-1 rounded-md border border-[#0f4c5c] bg-teal-50 px-2.5 py-1 font-semibold text-[#0f4c5c]"
                : "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50"
            }
          >
            <Lock className="h-3 w-3" />
            Locked
          </button>

          <button
            type="button"
            onClick={() => setOnlyJailVc((prev) => !prev)}
            className={
              onlyJailVc
                ? "inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800"
                : "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50"
            }
          >
            <Video className="h-3 w-3 text-indigo-700" />
            Jail VC
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setCourtFilter("FOCUSED_2");
                setTierFilter("ALL");
                setOnlyLocked(false);
                setOnlyJailVc(false);
                setSearchQuery("");
              }}
              className="ml-1 text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {loadingInitial ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading wave schedule...
        </div>
      ) : filteredWaves.length === 0 && schedule.waves.length > 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center space-y-2">
          <p className="text-xs text-slate-600">
            No scheduled wave slots match the current courtroom, priority, or search filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setCourtFilter("ALL");
              setTierFilter("ALL");
              setOnlyLocked(false);
              setOnlyJailVc(false);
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
          allWaves={schedule.waves}
          caseByCnr={caseByCnr}
          vcBoothCap={schedule.vcBoothCap}
          pulledStandbyCnr={schedule.pulledStandbyCnr}
          selectedSlotId={selectedSlot?.slotId ?? null}
          onSelectSlot={setSelectedSlot}
        />
      )}

      <UnscheduledReadyDrawer
        unscheduledReadyCases={accounting.unscheduledReadyCases}
        waves={schedule.waves}
        vcBoothCap={schedule.vcBoothCap}
        onSelectCase={setSelectedCase}
      />

      <PassoverDrawer cases={docket.cases} onSelectCase={setSelectedCase} />

      <WaveSlotDetailDrawer
        slot={selectedSlot}
        caseRecord={selectedSlot ? caseByCnr.get(selectedSlot.cnr) : undefined}
        onClose={() => setSelectedSlot(null)}
      />

      <CaseDetailDrawer record={selectedCase} onClose={() => setSelectedCase(null)} />
    </section>
  );
}
