import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  FileUp,
  Search,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CaseDetailDrawer } from "../components/causelist/CaseDetailDrawer";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { loadCachedDocketUpload } from "../lib/indexedDb";
import {
  formatAdvocateName,
  formatCaseStage,
  formatCaseType,
  formatReadinessStatus,
  formatSummonsSource,
} from "../lib/formatters";
import { generateKhordha300CsvFile, MOCK_DOCKET_UPLOAD } from "../mocks/contractMocks";
import { generateKhordhaReadinessFeed } from "../mocks/waveMocks";
import { enrichDocket, uploadDocket } from "../services/apiClient";
import type { CaseRecord, DocketEnrichItem, DocketUploadResponse } from "../types/contracts";

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);
const SUPPORTED_EXTENSIONS = [".csv", ".pdf"];

export function CauseListManagementPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const readinessInputRef = useRef<HTMLInputElement | null>(null);

  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [selectedCourt, setSelectedCourt] = useState<string>("ALL");
  const [selectedDate, setSelectedDate] = useState<string>(MOCK_DOCKET_UPLOAD.scheduleDate);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [readinessFilter, setReadinessFilter] = useState<string>("ALL");
  const [tierFilter, setTierFilter] = useState<string>("ALL");
  const [selectedCase, setSelectedCase] = useState<CaseRecord | null>(null);

  const [dragging, setDragging] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void loadCachedDocketUpload()
      .then((cached) => {
        if (cached) {
          setDocket(cached);
          setSelectedDate(cached.scheduleDate);
        }
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  const { uniqueCases, duplicateCount } = useMemo(() => {
    const seen = new Set<string>();
    const deduped: CaseRecord[] = [];
    let dupes = 0;
    for (const item of docket.cases) {
      if (seen.has(item.cnr)) {
        dupes++;
        continue;
      }
      seen.add(item.cnr);
      deduped.push(item);
    }
    return { uniqueCases: deduped, duplicateCount: dupes };
  }, [docket.cases]);

  const dateMismatch = selectedDate !== docket.scheduleDate;

  const scopedCases = useMemo(() => {
    if (dateMismatch) return [];
    return selectedCourt === "ALL"
      ? uniqueCases
      : uniqueCases.filter((c) => c.courtId === selectedCourt);
  }, [uniqueCases, selectedCourt, dateMismatch]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedCases.filter((c) => {
      const matchesQuery =
        !q ||
        c.cnr.toLowerCase().includes(q) ||
        c.advocateId.toLowerCase().includes(q) ||
        c.caseType.toLowerCase().includes(q) ||
        c.courtId.toLowerCase().includes(q);
      const matchesReadiness =
        readinessFilter === "ALL"
          ? true
          : readinessFilter === "UNREADY_ONLY"
            ? c.readinessStatus !== "READY" && c.readinessStatus !== "IVR_CONFIRMED"
            : c.readinessStatus === readinessFilter;
      const matchesTier = tierFilter === "ALL" || String(c.urgencyTier) === tierFilter;
      return matchesQuery && matchesReadiness && matchesTier;
    });
  }, [scopedCases, searchQuery, readinessFilter, tierFilter]);

  const passoverCases = useMemo(
    () => scopedCases.filter((c) => c.readinessStatus !== "READY" && c.readinessStatus !== "IVR_CONFIRMED"),
    [scopedCases]
  );

  const summary = useMemo(() => {
    const ready = scopedCases.length - passoverCases.length;
    const urgent = scopedCases.filter((c) => c.urgencyTier === 1).length;
    return {
      total: scopedCases.length,
      ready,
      unready: passoverCases.length,
      urgent,
    };
  }, [scopedCases, passoverCases.length]);

  async function handleFileUpload(file: File) {
    setErrorMsg(null);
    const lowerName = file.name.toLowerCase();
    const isSupported = SUPPORTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

    if (!isSupported) {
      setErrorMsg(
        `Unsupported file "${file.name}". Backend CIS ingestion currently accepts CSV or PDF exports (.csv, .pdf).`
      );
      return;
    }
    if (file.size === 0) {
      setErrorMsg(`File "${file.name}" is empty (0 bytes). Please upload a valid CIS 4.0 export.`);
      return;
    }

    setBusy(true);
    try {
      const res = await uploadDocket(file, "Khordha");
      setDocket(res.data);
      setSelectedDate(res.data.scheduleDate);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import CIS cause list");
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadKhordhaComplex() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const uploaded = await uploadDocket(generateKhordha300CsvFile(), "Khordha");
      const enriched = await enrichDocket(
        uploaded.data.docketId,
        generateKhordhaReadinessFeed(),
        uploaded.data
      );
      setDocket(enriched.data);
      setSelectedDate(enriched.data.scheduleDate);
      setOfflineFallback(uploaded.offlineFallback || enriched.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load Khordha 300-case complex");
    } finally {
      setBusy(false);
    }
  }

  async function handleReadinessFeedUpload(file: File) {
    setErrorMsg(null);
    setBusy(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) {
        setErrorMsg("Readiness JSON must be an array of case enrichment objects.");
        return;
      }
      const raw = parsed as Array<Record<string, unknown>>;
      const items: DocketEnrichItem[] = raw
        .filter((row) => row && typeof row === "object" && typeof row.cnr === "string" && row.cnr.trim().length > 0)
        .map((row) => ({
          cnr: String(row.cnr).trim(),
          readinessStatus: (row.readinessStatus ?? row.readiness_status) as string | undefined,
          summonsSource: (row.summonsSource ?? row.summons_source) as string | undefined,
          passoverReason: (row.passoverReason ?? row.passover_reason ?? null) as string | null,
          needsJailVc: (row.needsJailVc ?? row.needs_jail_vc) as boolean | undefined,
          notifiedLocked: (row.notifiedLocked ?? row.notified_locked) as boolean | undefined,
          notifiedWave: (row.notifiedWave ?? row.notified_wave ?? null) as number | null,
          inCustody: (row.inCustody ?? row.in_custody) as boolean | undefined,
        }));
      if (items.length === 0) {
        setErrorMsg("Readiness JSON contained no valid records with a non-blank 'cnr'.");
        return;
      }
      const enriched = await enrichDocket(docket.docketId, items, docket);
      setDocket(enriched.data);
      setOfflineFallback(enriched.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to apply readiness JSON feed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      {/* Header & Proceed CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-950">CIS 4.0 Cause List Management</h2>
            <HonestyLedgerBadge mode={docket.sourceMode} label="CIS/HRMS" />
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Active Docket <span className="font-mono font-semibold">{docket.docketId}</span> ·{" "}
            {docket.districtName} · {docket.sourceFilename}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/court/scheduler")}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#0a3642]"
        >
          Proceed to Wave Scheduler
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <StatusBanners offlineFallback={offlineFallback} errorMessage={errorMsg} />

      {duplicateCount > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          Notice: {duplicateCount} duplicate CNR row(s) collapsed during docket inspection.
        </div>
      )}

      {/* Drag-and-Drop Upload + Scope Selectors */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFileUpload(f);
          }}
          className={
            dragging
              ? "flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-dashed border-[#0f4c5c] bg-teal-50 px-4 py-3"
              : "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/80 px-4 py-3"
          }
        >
          <div className="flex items-center gap-3">
            <FileUp className="h-5 w-5 text-[#0f4c5c]" />
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Drop CIS 4.0 Cause-List File Here (CSV or PDF)
              </div>
              <div className="text-[13px] text-slate-500">
                Zero-write ingestion checks NSTEP summons, BNSS Sec 35 notices, and filing defects.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleFileUpload(f);
              }}
            />
            <input
              ref={readinessInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleReadinessFeedUpload(f);
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy ? "Uploading..." : "Browse File"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => readinessInputRef.current?.click()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Apply Readiness JSON
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLoadKhordhaComplex()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] hover:bg-teal-100 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Khordha 300-Case Complex
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCourt}
            onChange={(e) => setSelectedCourt(e.target.value)}
            aria-label="Court Selector"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All 10 Courts</option>
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs">
            <Calendar className="h-3.5 w-3.5 text-[#0f4c5c]" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Scheduling Date"
              className="bg-transparent font-mono text-xs focus:outline-none"
            />
          </div>

          <div className="relative flex-1 min-w-52">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search CNR, Advocate ID, Case Type..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
            />
          </div>

          <select
            value={readinessFilter}
            onChange={(e) => setReadinessFilter(e.target.value)}
            aria-label="Readiness Filter"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All Readiness States</option>
            <option value="READY">Ready Only</option>
            <option value="UNREADY_ONLY">Unready / Pass-Over Only</option>
            <option value="BLOCKED_BNSS_SEC35">BNSS Sec 35 Blocked</option>
            <option value="UNREADY_SUMMONS">Pending Summons</option>
            <option value="DEFECTIVE_FILING">Defective Filing</option>
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            aria-label="Priority Tier Filter"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All Priority Tiers</option>
            <option value="1">Tier 1 (Urgent)</option>
            <option value="2">Tier 2 (High)</option>
            <option value="3">Tier 3 (Routine)</option>
          </select>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[13px] font-medium text-slate-500">Total Cases</div>
          <div className="mt-0.5 text-xl font-bold text-slate-950 tabular-nums">{summary.total}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[13px] font-medium text-slate-500">Ready Cases</div>
          <div className="mt-0.5 text-xl font-bold text-emerald-700 tabular-nums">{summary.ready}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[13px] font-medium text-slate-500">Unready / Pass-Over</div>
          <div className="mt-0.5 text-xl font-bold text-amber-700 tabular-nums">{summary.unready}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[13px] font-medium text-slate-500">Urgent Matters (Tier 1)</div>
          <div className="mt-0.5 text-xl font-bold text-rose-700 tabular-nums">{summary.urgent}</div>
        </div>
      </div>

      {loadingInitial ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading cause list...
        </div>
      ) : dateMismatch ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
          No cause list loaded for <strong>{selectedDate}</strong>. Active docket date is{" "}
          <span className="font-mono font-semibold">{docket.scheduleDate}</span>.
        </div>
      ) : (
        <>
          {/* Case Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-xs">
              <span className="font-semibold text-slate-900">
                Cause-List Register ({filteredCases.length} matching cases)
              </span>
              <span className="text-[13px] text-slate-500">
                Click any row to inspect full case details
              </span>
            </div>

            {filteredCases.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                No cases match the current search or filter criteria.
              </p>
            ) : (
              <div className="max-h-[380px] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[13px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2">CNR Number</th>
                      <th className="px-3 py-2">Courtroom</th>
                      <th className="px-3 py-2">Case Type</th>
                      <th className="px-3 py-2">Advocate</th>
                      <th className="px-3 py-2">Stage</th>
                      <th className="px-3 py-2">Est.</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-4 py-2">Readiness</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCases.slice(0, 120).map((c) => {
                      const isReady = c.readinessStatus === "READY" || c.readinessStatus === "IVR_CONFIRMED";
                      return (
                        <tr
                          key={c.cnr}
                          onClick={() => setSelectedCase(c)}
                          className="cursor-pointer hover:bg-teal-50/40"
                        >
                          <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                            {c.cnr}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {c.courtId.replace("_", " ")}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatCaseType(c.caseType)}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatAdvocateName(c.advocateId)}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatCaseStage(c.stage, c.caseType)}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            {c.estMins}m
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={
                                c.urgencyTier === 1
                                  ? "rounded bg-rose-50 px-1.5 py-0.5 text-xs font-bold text-rose-800 border border-rose-200"
                                  : c.urgencyTier === 2
                                    ? "rounded bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200"
                                    : "rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700"
                              }
                            >
                              T{c.urgencyTier}
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className={
                                isReady
                                  ? "rounded bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200"
                                  : "rounded bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900 border border-amber-200"
                              }
                            >
                              {formatReadinessStatus(c.readinessStatus)}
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

          {/* Separate Administrative Pass-Over Section */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Administrative Pass-Over Review ({passoverCases.length} unready cases)
              </h3>
            </div>

            {passoverCases.length === 0 ? (
              <p className="text-xs text-slate-500">
                All cases in this scope are ready for wave scheduling.
              </p>
            ) : (
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                {passoverCases.slice(0, 18).map((c) => (
                  <button
                    key={c.cnr}
                    type="button"
                    onClick={() => setSelectedCase(c)}
                    className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-left text-xs hover:border-amber-400"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{c.cnr}</span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                        {formatReadinessStatus(c.readinessStatus)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-slate-700">
                      {c.passoverReason ?? formatSummonsSource(c.summonsSource)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <CaseDetailDrawer record={selectedCase} onClose={() => setSelectedCase(null)} />
    </section>
  );
}
