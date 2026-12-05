import type {
  CaseRecord,
  DocketEnrichItem,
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

function resolveStageForCaseType(caseType: string, rawStage: CaseRecord["stage"]): CaseRecord["stage"] {
  if (caseType === "CIV_SUIT" && rawStage === "CHARGE") return "APPEARANCE";
  if (caseType === "EXECUTION" && rawStage === "FINAL_ARGS") return "EVIDENCE";
  return rawStage;
}

function buildKhordhaCases(): CaseRecord[] {
  return Array.from({ length: 300 }, (_, idx) => {
    const i = idx + 1;
    const caseType = CASE_TYPES[i % CASE_TYPES.length];
    const stage = resolveStageForCaseType(caseType, STAGES[i % STAGES.length]);
    const urgencyTier = (i % 7 === 0 ? 1 : i % 3 === 0 ? 2 : 3) as 1 | 2 | 3;
    const { readinessStatus, summonsSource, passoverReason } = resolveReadinessForIndex(i);
    return {
      cnr: `ODKH01${String(i).padStart(4, "0")}2026`,
      courtId: `COURT_${String(((i - 1) % 10) + 1).padStart(2, "0")}`,
      caseType,
      stage,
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
    "cnr,court_id,case_type,filing_year,stage,petitioner_adv,respondent_adv,party_flags,adjournments_used";
  const rows = KHORDHA_CASES.map((c, idx) => {
    const filingYear = idx % 5 === 0 ? 2019 : idx % 3 === 0 ? 2021 : 2026;
    const isCriminal = c.caseType.startsWith("CR") || c.caseType === "BAIL";
    const respAdv = isCriminal
      ? "APP"
      : `ADV_${String(((idx + 7) % 36) + 1).padStart(2, "0")}`;
    const partyFlags =
      c.urgencyTier === 2
        ? idx % 2 === 0
          ? "SENIOR_CITIZEN"
          : "WOMAN_DV"
        : "";
    return [
      c.cnr,
      c.courtId,
      c.caseType,
      filingYear,
      c.stage,
      c.advocateId,
      respAdv,
      partyFlags,
      c.adjournmentsUsed,
    ].join(",");
  });
  return new File([[header, ...rows].join("\n")], "khordha_cis_cause_list.csv", {
    type: "text/csv",
  });
}

export function generateKhordhaReadinessFeed(): DocketEnrichItem[] {
  return KHORDHA_CASES.map((c, idx) => {
    const notifiedLocked = c.readinessStatus === "READY" && idx % 8 === 0;
    return {
      cnr: c.cnr,
      readinessStatus: c.readinessStatus,
      summonsSource: c.summonsSource,
      passoverReason: c.passoverReason,
      needsJailVc: c.needsJailVc,
      notifiedLocked,
      notifiedWave: notifiedLocked ? idx % 6 : null,
      inCustody: c.needsJailVc,
    };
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

function buildMockWaveSlots(): { slots: WaveSlot[]; overflow: string[]; blocksAfter: number } {
  const slots: WaveSlot[] = [];
  const overflow: string[] = [];
  const courtWaveLoad: Record<string, number[]> = {};
  const waveVcUsed = [0, 0, 0, 0, 0, 0];
  const advocateWaveCourt: Record<string, string> = {};
  const advocatePreferredWave: Record<string, number> = {};

  // Prioritize Tier-1 Criminal Bail first, then cluster same-court advocate cases
  const prioritized = [...READY_CASES].sort((a, b) => {
    if (a.urgencyTier !== b.urgencyTier) return a.urgencyTier - b.urgencyTier;
    const aBail = a.caseType === "CR_BAIL" ? 0 : 1;
    const bBail = b.caseType === "CR_BAIL" ? 0 : 1;
    if (aBail !== bBail) return aBail - bBail;
    if (a.courtId !== b.courtId) return a.courtId.localeCompare(b.courtId);
    return a.advocateId.localeCompare(b.advocateId);
  });

  for (let i = 0; i < prioritized.length; i++) {
    const c = prioritized[i];
    if (slots.length >= 180) {
      overflow.push(c.cnr);
      continue;
    }
    if (!courtWaveLoad[c.courtId]) {
      courtWaveLoad[c.courtId] = [0, 0, 0, 0, 0, 0];
    }

    const prefKey = `${c.courtId}::${c.advocateId}`;
    const preferred = advocatePreferredWave[prefKey];
    const candidateWaves =
      preferred !== undefined
        ? [preferred, ...[0, 1, 2, 3, 4, 5].filter((w) => w !== preferred)]
        : c.urgencyTier === 1
          ? [0, 1, 2, 3, 4, 5]
          : [1, 2, 3, 4, 5, 0];

    let chosenWave = -1;
    for (const w of candidateWaves) {
      if (courtWaveLoad[c.courtId][w] + c.estMins > 66) continue;
      if (c.needsJailVc && waveVcUsed[w] >= 3) continue;
      const advKey = `${w}::${c.advocateId}`;
      const existingCourt = advocateWaveCourt[advKey];
      if (existingCourt && existingCourt !== c.courtId) continue;
      chosenWave = w;
      break;
    }

    if (chosenWave === -1) {
      overflow.push(c.cnr);
      continue;
    }

    courtWaveLoad[c.courtId][chosenWave] += c.estMins;
    if (c.needsJailVc) waveVcUsed[chosenWave]++;
    advocateWaveCourt[`${chosenWave}::${c.advocateId}`] = c.courtId;
    if (advocatePreferredWave[prefKey] === undefined) {
      advocatePreferredWave[prefKey] = chosenWave;
    }

    const prompt =
      c.adjournmentsUsed >= 3
        ? "CPC Order XVII Rule 1 cap reached (3/3 adjournments) — impose costs or proceed."
        : c.adjournmentsUsed === 2
          ? "BNSS Sec 346(2) limit reached (2/2 adjournments) — day-to-day trial mandate."
          : null;

    slots.push({
      slotId: `slot-${slots.length + 1}`,
      cnr: c.cnr,
      courtId: c.courtId,
      waveIndex: chosenWave,
      waveLabel: WAVE_LABELS[chosenWave],
      advocateId: c.advocateId,
      urgencyTier: c.urgencyTier,
      estMins: c.estMins,
      needsJailVc: c.needsJailVc,
      notifiedLocked: chosenWave < 3 && slots.length % 2 === 0,
      status: chosenWave >= 4 && slots.length % 11 === 0 ? "STANDBY" : "SCHEDULED",
      adjournmentsUsed: c.adjournmentsUsed,
      judgePrivateAdjournmentPrompt: prompt,
    });
  }

  // Count distinct (advocate, wave) blocks
  const advBlocks = new Set(slots.map((s) => `${s.advocateId}::${s.waveIndex}`)).size;
  return { slots, overflow, blocksAfter: advBlocks };
}

const SOLVED_MOCK = buildMockWaveSlots();

export const MOCK_WAVE_SCHEDULE: WaveScheduleResponse = {
  docketId: "dkt-khordha-300",
  scheduleDate: "2026-12-03",
  solveTimeMs: 1140,
  clashesBefore: 42.1,
  clashesAfter: 0,
  blocksBefore: 181,
  blocksAfter: SOLVED_MOCK.blocksAfter,
  waitBeforeMin: 115.5,
  waitAfterMin: 22.6,
  effectiveHearingsBefore: 145.7,
  effectiveHearingsAfter: SOLVED_MOCK.slots.length,
  vcBoothCap: 3,
  pulledStandbyCnr: null,
  sourceMode: "SANDBOX_ADAPTER_v2026.12",
  pdfUrl: "/api/dockets/dkt-khordha-300/pdf",
  waves: SOLVED_MOCK.slots,
  overflowCases: SOLVED_MOCK.overflow,
};
