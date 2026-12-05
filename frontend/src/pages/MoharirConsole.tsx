import { FileCheck2, PhoneCall, PhoneIncoming, RefreshCw, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import {
  CourtyardCheckinCard,
  type CheckinHistoryItem,
} from "../components/moharir/CourtyardCheckinCard";
import { PdfDefectValidatorCard } from "../components/moharir/PdfDefectValidatorCard";
import { formatReadinessStatus } from "../lib/formatters";
import { loadCachedWaveSchedule, loadStandbyEligibleCnrs } from "../lib/indexedDb";
import { MOCK_DEFECT_REPORT, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import {
  getIvrStatus,
  submitMoharirCheckin,
  triggerIvr,
  triggerMissedCall,
  validatePdf,
} from "../services/apiClient";
import type {
  DefectReportResponse,
  IvrStatusResponse,
  IvrTriggerResponse,
  WaveLabel,
  WaveSlot,
} from "../types/contracts";

type MoharirTab = "attendance" | "validator" | "ivr";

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

  const [ivrPhone, setIvrPhone] = useState("+919437012345");
  const [ivrCnr, setIvrCnr] = useState(MOCK_WAVE_SCHEDULE.waves[0]?.cnr ?? "ODKH0100012026");
  const [ivrLanguage, setIvrLanguage] = useState<"or" | "sat">("or");
  const [ivrWave, setIvrWave] = useState<WaveLabel>("10:30");
  const [ivrCall, setIvrCall] = useState<IvrTriggerResponse | null>(null);
  const [ivrStatus, setIvrStatus] = useState<IvrStatusResponse | null>(null);

  useEffect(() => {
    void Promise.all([loadCachedWaveSchedule(), loadStandbyEligibleCnrs()]).then(
      ([cached, standby]) => {
        if (cached) setWaveSlots(cached.waves);
        if (standby.length > 0) setStandbyCnrs(standby);
      }
    );
  }, []);

  useEffect(() => {
    if (!ivrCall?.callSid) return;
    const status = ivrStatus?.readinessStatus?.toUpperCase() ?? "";
    const isTerminal =
      status === "IVR_CONFIRMED" ||
      status === "IVR_UNABLE" ||
      status === "CONFIRMED" ||
      status === "UNABLE";
    if (isTerminal) return;

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 10) {
        window.clearInterval(timer);
        return;
      }
      void getIvrStatus(ivrCall.callSid)
        .then((res) => {
          setIvrStatus(res.data);
          setOfflineFallback(res.offlineFallback);
        })
        .catch(() => {
          // Keep manual Check DTMF Status button available on transient errors
        });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [ivrCall?.callSid, ivrStatus?.readinessStatus]);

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

  async function handleTriggerIvr() {
    setBusy(true);
    setErrorMsg(null);
    setCheckinBanner(null);
    try {
      const res = await triggerIvr({
        phoneNumber: ivrPhone.trim(),
        cnr: ivrCnr.trim(),
        language: ivrLanguage,
        waveLabel: ivrWave,
      });
      setIvrCall(res.data);
      setIvrStatus(null);
      setOfflineFallback(res.offlineFallback);
      setCheckinBanner(
        res.offlineFallback
          ? `Offline: IVR call simulated locally (${res.data.callSid}).`
          : `Automated IVR call queued (${res.data.callSid}) for ${ivrCnr}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to trigger IVR call");
    } finally {
      setBusy(false);
    }
  }

  async function handleMissedCallCallback() {
    setBusy(true);
    setErrorMsg(null);
    setCheckinBanner(null);
    try {
      const res = await triggerMissedCall(ivrPhone.trim(), ivrLanguage);
      setIvrCall(res.data);
      setIvrStatus(null);
      setOfflineFallback(res.offlineFallback);
      setCheckinBanner(
        res.offlineFallback
          ? `Offline: Missed-call callback simulated locally (${res.data.callSid}).`
          : `Missed-call webhook processed — automated callback queued (${res.data.callSid}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to trigger missed-call callback");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckIvrStatus() {
    if (!ivrCall) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await getIvrStatus(ivrCall.callSid);
      setIvrStatus(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to fetch IVR status");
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
          <HonestyLedgerBadge
            mode={offlineFallback ? "SANDBOX_ADAPTER_v2026.12" : "LIVE_ENGINE"}
            label="PDFBox 3"
          />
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

        <button
          type="button"
          onClick={() => setActiveTab("ivr")}
          className={
            activeTab === "ivr"
              ? "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white"
              : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          }
        >
          <PhoneCall className="h-3.5 w-3.5" />
          IVR &amp; Missed Call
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
      ) : activeTab === "validator" ? (
        <PdfDefectValidatorCard
          report={report}
          busy={busy}
          hasValidated={hasValidated}
          onValidate={handleValidatePdf}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-950">
              Automated IVR &amp; Missed-Call Callback
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Send an automated Odia/Santali wave reminder call or process a citizen missed-call
              callback webhook.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1" htmlFor="ivr-phone">
                Citizen Phone Number
              </label>
              <input
                id="ivr-phone"
                type="tel"
                value={ivrPhone}
                onChange={(e) => setIvrPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1" htmlFor="ivr-cnr">
                Case CNR
              </label>
              <input
                id="ivr-cnr"
                type="text"
                value={ivrCnr}
                onChange={(e) => setIvrCnr(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1" htmlFor="ivr-lang">
                Voice Prompt Language
              </label>
              <select
                id="ivr-lang"
                value={ivrLanguage}
                onChange={(e) => setIvrLanguage(e.target.value as "or" | "sat")}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="or">Odia (or)</option>
                <option value="sat">Santali (sat)</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1" htmlFor="ivr-wave">
                Arrival Wave
              </label>
              <select
                id="ivr-wave"
                value={ivrWave}
                onChange={(e) => setIvrWave(e.target.value as WaveLabel)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"] as WaveLabel[]).map(
                  (w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTriggerIvr()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Send Automated Call
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleMissedCallCallback()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <PhoneIncoming className="h-3.5 w-3.5 text-[#0f4c5c]" />
              Process Missed-Call Callback
            </button>

            {ivrCall && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckIvrStatus()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c] hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Check DTMF Status
              </button>
            )}
          </div>

          {ivrCall && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">
                  Call SID: {ivrCall.callSid}
                </span>
                <span className="rounded bg-teal-50 px-2 py-0.5 font-semibold text-[#0f4c5c]">
                  {ivrCall.status}
                </span>
              </div>
              {ivrStatus && (
                <div className="text-slate-700">
                  DTMF Input:{" "}
                  <span className="font-mono font-semibold">
                    {ivrStatus.dtmfDigit || "Awaiting keypress"}
                  </span>{" "}
                  · Status:{" "}
                  <span className="font-semibold">
                    {formatReadinessStatus(ivrStatus.readinessStatus)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
