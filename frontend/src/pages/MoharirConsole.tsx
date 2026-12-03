import { useEffect, useState } from "react";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { CourtyardCheckinCard } from "../components/moharir/CourtyardCheckinCard";
import { PdfDefectValidatorCard } from "../components/moharir/PdfDefectValidatorCard";
import { loadCachedWaveSchedule, loadStandbyEligibleCnrs } from "../lib/indexedDb";
import { MOCK_DEFECT_REPORT, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { submitMoharirCheckin, validatePdf } from "../services/apiClient";
import type { DefectReportResponse, WaveSlot } from "../types/contracts";

export function MoharirConsole() {
  const [welfareId, setWelfareId] = useState("OD-CLK-2026-0419");
  const [waveSlots, setWaveSlots] = useState<WaveSlot[]>(MOCK_WAVE_SCHEDULE.waves);
  const [standbyCnrs, setStandbyCnrs] = useState<string[]>([]);
  const [checkinBanner, setCheckinBanner] = useState<string | null>(null);
  const [report, setReport] = useState<DefectReportResponse>(MOCK_DEFECT_REPORT);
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
      setCheckinBanner(
        res.queuedOffline
          ? `Offline: ${res.data.checkedInCount} check-in(s) queued in IndexedDB and marked standby-eligible locally.`
          : `Checked in ${res.data.checkedInCount} case(s) — now live in Wave Console's Standby Pull list.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Courtyard check-in failed");
    }
  }

  async function handleValidatePdf(target: File | string) {
    setErrorMsg(null);
    try {
      const res = await validatePdf(target);
      setReport(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "PDF validation failed");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">Moharir Rapid-Assist Console</h2>
          <p className="text-xs text-slate-600">
            Courtyard Standby Check-Ins &amp; Orissa District Court e-Filing Rules 2024 Validator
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

      <StatusBanners
        offlineFallback={offlineFallback}
        offlineMessage="Offline Mode — Check-ins queue to IndexedDB and auto-sync when gateway reconnects."
        successMessage={checkinBanner}
        errorMessage={errorMsg}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <CourtyardCheckinCard
          waveSlots={waveSlots}
          standbyCnrs={standbyCnrs}
          onSubmitCheckin={handleCheckin}
        />
        <PdfDefectValidatorCard report={report} onValidate={handleValidatePdf} />
      </div>
    </section>
  );
}
