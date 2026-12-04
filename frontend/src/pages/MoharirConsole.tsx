import { FileCheck2, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import {
  CourtyardCheckinCard,
  type CheckinHistoryItem,
} from "../components/moharir/CourtyardCheckinCard";
import { PdfDefectValidatorCard } from "../components/moharir/PdfDefectValidatorCard";
import { loadCachedWaveSchedule, loadStandbyEligibleCnrs } from "../lib/indexedDb";
import { MOCK_DEFECT_REPORT, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { submitMoharirCheckin, validatePdf } from "../services/apiClient";
import type { DefectReportResponse, WaveSlot } from "../types/contracts";

type MoharirTab = "attendance" | "validator";

export function MoharirConsole() {
  const [activeTab, setActiveTab] = useState<MoharirTab>("attendance");
  const [welfareId, setWelfareId] = useState("OD-CLK-2026-0419");
  const [waveSlots, setWaveSlots] = useState<WaveSlot[]>(MOCK_WAVE_SCHEDULE.waves);
  const [standbyCnrs, setStandbyCnrs] = useState<string[]>([]);
  const [history, setHistory] = useState<CheckinHistoryItem[]>([]);
  const [checkinBanner, setCheckinBanner] = useState<string | null>(null);

  const [report, setReport] = useState<DefectReportResponse>(MOCK_DEFECT_REPORT);
  const [hasValidated, setHasValidated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([loadCachedWaveSchedule(), loadStandbyEligibleCnrs()]).then(
      ([cached, standby]) => {
        if (cached) setWaveSlots(cached.waves);
        if (standby.length > 0) setStandbyCnrs(standby);
      }
    );
  }, []);

  async function handleCheckin(params: {
    cnrList: string[];
    partyPresent: boolean;
    witnessPresent: boolean;
  }) {
    setBusy(true);
    setErrorMsg(null);
    setCheckinBanner(null);
    try {
      const res = await submitMoharirCheckin({
        clerkWelfareId: welfareId.trim() || "OD-CLK-2026-0419",
        cnrList: params.cnrList,
        partyPresent: params.partyPresent,
        witnessPresent: params.witnessPresent,
        clientRequestId: crypto.randomUUID(),
      });
      setStandbyCnrs(res.data.standbyEligibleCnrs);
      setOfflineFallback(res.offlineFallback);
      setHistory((prev) => [
        {
          id: crypto.randomUUID(),
          cnrs: params.cnrList,
          partyPresent: params.partyPresent,
          witnessPresent: params.witnessPresent,
          standbyCount: res.data.standbyEligibleCnrs.length,
          queuedOffline: Boolean(res.queuedOffline),
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      setCheckinBanner(
        res.queuedOffline
          ? `Offline: ${res.data.checkedInCount} check-in(s) queued in IndexedDB and synced locally.`
          : `Checked in ${res.data.checkedInCount} case(s) — synchronized with Live Court Operations.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Courtyard check-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleValidatePdf(target: File | string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await validatePdf(target);
      setReport(res.data);
      setHasValidated(true);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "PDF validation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-950">Moharir Rapid-Assist Console</h2>
          <p className="text-xs text-slate-600">
            Courtyard Attendance Check-Ins &amp; Orissa District Court e-Filing Rules 2024 Validator
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
            <span className="font-medium text-slate-500">Welfare Fund ID:</span>
            <input
              value={welfareId}
              onChange={(e) => setWelfareId(e.target.value)}
              className="w-36 bg-transparent font-mono font-semibold text-slate-900 focus:outline-none"
              aria-label="Odisha Advocates Clerks Welfare Fund ID"
            />
          </div>
          <HonestyLedgerBadge mode="LIVE_ENGINE" label="PDFBox 3" />
        </div>
      </div>

      {/* Primary Two-Tab Bar */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("attendance")}
          className={
            activeTab === "attendance"
              ? "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white"
              : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          }
        >
          <UserCheck className="h-3.5 w-3.5" />
          Attendance &amp; Check-in
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("validator")}
          className={
            activeTab === "validator"
              ? "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white"
              : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          }
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          PDF Defect Validator
        </button>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        offlineMessage="Offline Mode — Check-ins queue to IndexedDB and auto-sync when gateway reconnects."
        successMessage={checkinBanner}
        errorMessage={errorMsg}
      />

      {activeTab === "attendance" ? (
        <CourtyardCheckinCard
          waveSlots={waveSlots}
          standbyCnrs={standbyCnrs}
          busy={busy}
          history={history}
          onSubmitCheckin={handleCheckin}
        />
      ) : (
        <PdfDefectValidatorCard
          report={report}
          busy={busy}
          hasValidated={hasValidated}
          onValidate={handleValidatePdf}
        />
      )}
    </section>
  );
}
