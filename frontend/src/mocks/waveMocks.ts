import type {
  CaseRecord,
  DocketUploadResponse,
  WaveLabel,
  WaveScheduleResponse,
  WaveSlot,
} from "../types/contracts";

const WAVE_LABELS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];
const CASE_TYPES = ["CR_BAIL", "CR_TRIAL", "CIV_SUIT", "MACT_CLAIM", "EXECUTION"];
const STAGES: CaseRecord["stage"][] = ["BAIL", "EVIDENCE", "CHARGE", "APPEARANCE", "FINAL_ARGS"];

function resolveReadinessForIndex(i: number): {
  readinessStatus: CaseRecord["readinessStatus"];
  summonsSource: string;
  passoverReason: string | null;
} {
  if (i % 19 === 0) {
    return {
      readinessStatus: "BLOCKED_BNSS_SEC35",
      summonsSource: "BNSS_SEC35_POLICE_NOTICE_INVALID",
      passoverReason: "Electronic police notice barred under BNSS Sec 35 (requires physical service)",
    };
  }
  if (i % 13 === 0) {
    return {
      readinessStatus: "UNREADY_SUMMONS",
      summonsSource: "NSTEP_PENDING",
      passoverReason: "NSTEP summons service unconfirmed by process server",
    };
  }
  if (i % 29 === 0) {
    return {
      readinessStatus: "DEFECTIVE_FILING",
      summonsSource: "ORISSA_EFILING_2024",
      passoverReason: "Uncured Orissa e-Filing Rules 2024 PDF defect (legacy font / pagination)",
    };
  }
  return {
    readinessStatus: "READY",
    summonsSource: "HRMS_E_SUMMONS",
    passoverReason: null,
  };
}

function buildKhordhaCases(): CaseRecord[] {
  return Array.from({ length: 300 }, (_, idx) => {
    const i = idx + 1;
    const urgencyTier = (i % 7 === 0 ? 1 : i % 3 === 0 ? 2 : 3) as 1 | 2 | 3;
    const { readinessStatus, summonsSource, passoverReason } = resolveReadinessForIndex(i);
    return {
      cnr: `ODKH01${String(i).padStart(4, "0")}2026`,
      courtId: `COURT_${String(((i - 1) % 10) + 1).padStart(2, "0")}`,
      caseType: CASE_TYPES[i % CASE_TYPES.length],
      stage: STAGES[i % STAGES.length],
      advocateId: `ADV_${String(((i - 1) % 36) + 1).padStart(2, "0")}`,
      urgencyTier,
      estMins: urgencyTier === 1 ? 15 : urgencyTier === 2 ? 20 : 12,
      needsJailVc: i % 15 === 0,
      readinessStatus,
      summonsSource,
      passoverReason,
      adjournmentsUsed: i % 9 === 0 ? 3 : i % 4 === 0 ? 2 : 0,
    };
  });
}

const KHORDHA_CASES = buildKhordhaCases();
const READY_CASES = KHORDHA_CASES.filter((c) => c.readinessStatus === "READY");

export function generateKhordha300CsvFile(): File {
  const header =
    "cnr,court_id,case_type,stage,advocate_id,urgency_tier,est_mins,needs_jail_vc,readiness_status,summons_source,passover_reason,adjournments_used";
  const rows = KHORDHA_CASES.map((c) =>
    [
      c.cnr,
      c.courtId,
      c.caseType,
      c.stage,
      c.advocateId,
      c.urgencyTier,
      c.estMins,
      c.needsJailVc,
      c.readinessStatus,
      c.summonsSource,
      c.passoverReason ? `"${c.passoverReason.replaceAll('"', '""')}"` : "",
      c.adjournmentsUsed,
    ].join(",")
  );
  return new File([[header, ...rows].join("\n")], "khordha_300_complex.csv", {
    type: "text/csv",
  });
}

export const MOCK_DOCKET_UPLOAD: DocketUploadResponse = {
  docketId: "dkt-khordha-300",
  scheduleDate: "2026-12-03",
  districtName: "Khordha (Bhubaneswar)",
  sourceFilename: "khordha_300_complex.csv",
  totalCases: KHORDHA_CASES.length,
  readyCount: READY_CASES.length,
  passoverCount: KHORDHA_CASES.length - READY_CASES.length,
  sourceMode: "SANDBOX_ADAPTER_v2026.12",
  cases: KHORDHA_CASES,
};

function buildMockWaveSlots(): WaveSlot[] {
  const slots: WaveSlot[] = [];
  const courtWaveLoad: Record<string, number[]> = {};
  for (let i = 0; i < READY_CASES.length && slots.length < 180; i++) {
    const c = READY_CASES[i];
    if (!courtWaveLoad[c.courtId]) {
      courtWaveLoad[c.courtId] = [0, 0, 0, 0, 0, 0];
    }
    const waveIndex = i % 6;
    if (courtWaveLoad[c.courtId][waveIndex] + c.estMins > 66) {
      continue;
    }
    courtWaveLoad[c.courtId][waveIndex] += c.estMins;
    const prompt =
      c.adjournmentsUsed >= 3
        ? "CPC Order XVII Rule 1 cap reached (3/3 adjournments) — impose costs or proceed."
        : c.adjournmentsUsed === 2
          ? "BNSS Sec 346(2) limit reached (2/2 adjournments) — day-to-day trial mandate."
          : null;

    slots.push({
      slotId: `slot-${i + 1}`,
      cnr: c.cnr,
      courtId: c.courtId,
      waveIndex,
      waveLabel: WAVE_LABELS[waveIndex],
      advocateId: c.advocateId,
      urgencyTier: c.urgencyTier,
      estMins: c.estMins,
      needsJailVc: c.needsJailVc,
      notifiedLocked: waveIndex < 3 && i % 2 === 0,
      status: waveIndex >= 4 && i % 11 === 0 ? "STANDBY" : "SCHEDULED",
      adjournmentsUsed: c.adjournmentsUsed,
      judgePrivateAdjournmentPrompt: prompt,
    });
  }
  return slots;
}

export const MOCK_WAVE_SCHEDULE: WaveScheduleResponse = {
  docketId: "dkt-khordha-300",
  scheduleDate: "2026-12-03",
  solveTimeMs: 1140,
  clashesBefore: 42.1,
  clashesAfter: 0.0,
  blocksBefore: 181,
  blocksAfter: 95,
  waitBeforeMin: 115.5,
  waitAfterMin: 22.6,
  effectiveHearingsBefore: 145.7,
  effectiveHearingsAfter: 182.4,
  vcBoothCap: 3,
  pulledStandbyCnr: null,
  sourceMode: "LIVE_ENGINE",
  pdfUrl: "/api/dockets/dkt-khordha-300/pdf",
  waves: buildMockWaveSlots(),
  overflowCases: [],
};
