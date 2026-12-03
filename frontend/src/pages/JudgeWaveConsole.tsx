import { useEffect, useMemo, useState } from "react";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { ChaosControlPanel } from "../components/waves/ChaosControlPanel";
import { CisUploadBar } from "../components/waves/CisUploadBar";
import { ImpactMetricStrip } from "../components/waves/ImpactMetricStrip";
import { PassoverDrawer } from "../components/waves/PassoverDrawer";
import { WaveGrid } from "../components/waves/WaveGrid";
import {
  loadCachedDocketUpload,
  loadCachedWaveSchedule,
  loadStandbyEligibleCnrs,
} from "../lib/indexedDb";
import {
  generateKhordha300CsvFile,
  MOCK_DOCKET_UPLOAD,
  MOCK_WAVE_SCHEDULE,
} from "../mocks/contractMocks";
import { disruptWaves, optimizeWaves, uploadDocket } from "../services/apiClient";
import type {
  DisruptionRequest,
  DocketUploadResponse,
  WaveScheduleResponse,
} from "../types/contracts";

export function JudgeWaveConsole() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [standbyCnrs, setStandbyCnrs] = useState<string[]>([]);
  const [courtFilter, setCourtFilter] = useState("FOCUSED_2");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      loadCachedDocketUpload(),
      loadCachedWaveSchedule(),
      loadStandbyEligibleCnrs(),
    ]).then(([cachedDocket, cachedSchedule, standby]) => {
      if (cachedDocket) setDocket(cachedDocket);
      if (cachedSchedule) setSchedule(cachedSchedule);
      if (standby.length > 0) setStandbyCnrs(standby);
    });
  }, []);

  const filteredWaves = useMemo(() => {
    return schedule.waves.filter((slot) => {
      const courtMatch =
        courtFilter === "ALL"
          ? true
          : courtFilter === "FOCUSED_2"
            ? slot.courtId === "COURT_01" || slot.courtId === "COURT_02"
            : slot.courtId === courtFilter;
      const tierMatch = tierFilter === "ALL" || String(slot.urgencyTier) === tierFilter;
      return courtMatch && tierMatch;
    });
  }, [schedule.waves, courtFilter, tierFilter]);

  async function handleUploadFile(file: File) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await uploadDocket(file, "Khordha");
      setDocket(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload CIS docket");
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

  async function handleDisrupt(request: DisruptionRequest) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await disruptWaves(docket.docketId, request);
      setSchedule(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to apply mid-day disruption");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Judge &amp; Bench Clerk 6-Wave Control Room
          </h2>
          <p className="text-xs text-slate-600 tabular-nums">
            Docket <span className="font-mono font-semibold">{docket.docketId}</span> ·{" "}
            {docket.districtName} · {docket.readyCount}/{docket.totalCases} Ready (
            {docket.passoverCount} Pass-Over)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HonestyLedgerBadge mode={docket.sourceMode} label="CIS/HRMS" />
          <HonestyLedgerBadge mode={schedule.sourceMode} label="HiGHS MILP" />
        </div>
      </div>

      <StatusBanners offlineFallback={offlineFallback} errorMessage={errorMsg} />

      <CisUploadBar
        busy={busy}
        docketId={docket.docketId}
        courtFilter={courtFilter}
        tierFilter={tierFilter}
        pdfUrl={schedule.pdfUrl}
        onCourtFilterChange={setCourtFilter}
        onTierFilterChange={setTierFilter}
        onUploadFile={handleUploadFile}
        onLoadKhordha300={() => handleUploadFile(generateKhordha300CsvFile())}
        onOptimize={handleOptimize}
      />

      <ImpactMetricStrip schedule={schedule} />

      <ChaosControlPanel
        busy={busy}
        standbyEligibleCnrs={standbyCnrs}
        pulledStandbyCnr={schedule.pulledStandbyCnr}
        solveTimeMs={schedule.solveTimeMs}
        onDisrupt={handleDisrupt}
      />

      <WaveGrid
        waves={filteredWaves}
        vcBoothCap={schedule.vcBoothCap}
        pulledStandbyCnr={schedule.pulledStandbyCnr}
      />

      <PassoverDrawer cases={docket.cases} />
    </section>
  );
}
