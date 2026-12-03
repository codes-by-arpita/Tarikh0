export type SourceMode = "LIVE_ENGINE" | "SANDBOX_ADAPTER_v2026.12";

export interface CaseRecord {
  cnr: string;
  courtId: string;
  caseType: string;
  stage: "APPEARANCE" | "BAIL" | "CHARGE" | "EVIDENCE" | "FINAL_ARGS";
  advocateId: string;
  urgencyTier: 1 | 2 | 3;
  estMins: number;
  needsJailVc: boolean;
  readinessStatus: "READY" | "UNREADY_SUMMONS" | "BLOCKED_BNSS_SEC35" | "DEFECTIVE_FILING" | "IVR_CONFIRMED" | "IVR_UNABLE";
  summonsSource: string;
  passoverReason: string | null;
  adjournmentsUsed: number;
}

export interface DocketUploadResponse {
  docketId: string;
  scheduleDate: string;
  districtName: string;
  sourceFilename: string;
  totalCases: number;
  readyCount: number;
  passoverCount: number;
  sourceMode: SourceMode;
  cases: CaseRecord[];
}

export interface WaveSlot {
  slotId: string;
  cnr: string;
  courtId: string;
  waveIndex: number;
  waveLabel: "10:30" | "11:30" | "12:30" | "14:00" | "15:00" | "16:00";
  advocateId: string;
  urgencyTier: 1 | 2 | 3;
  estMins: number;
  needsJailVc: boolean;
  notifiedLocked: boolean;
  status: "SCHEDULED" | "STANDBY" | "HEARD" | "ADJOURNED" | "OVERFLOW";
  adjournmentsUsed: number;
  judgePrivateAdjournmentPrompt: string | null;
}

export interface WaveScheduleResponse {
  docketId: string;
  scheduleDate: string;
  solveTimeMs: number;
  clashesBefore: number;
  clashesAfter: number;
  blocksBefore: number;
  blocksAfter: number;
  waitBeforeMin: number;
  waitAfterMin: number;
  effectiveHearingsBefore: number;
  effectiveHearingsAfter: number;
  vcBoothCap: number;
  pulledStandbyCnr: string | null;
  sourceMode: SourceMode;
  pdfUrl: string;
  waves: WaveSlot[];
  overflowCases: string[];
}

export interface IntakeEvaluationResponse {
  ticketId: string;
  channel: "IVR" | "FRONT_OFFICE" | "ESEWA";
  sealedCover: boolean;
  egressBytes: number;
  egressBlocked: boolean;
  entitiesMaskedCount: number;
  maskedEntities: Array<{ entityType: string; replacementToken: string }>;
  redactedSummary: string;
  audioAnchors: Array<{
    startSec: number;
    endSec: number;
    speaker: string;
    transcriptText: string;
    audioUrl: string;
  }>;
  glyphWarnings: Array<{ token: string; reason: string; disclaimer: string }>;
  gateResults: Array<{
    ruleId: string;
    gateName: string;
    status: string;
    message: string;
    nextStep: string;
    citations: string[];
  }>;
  ttlExpired: boolean;
  ruleBundleHash: string;
  lsmsPacketUrl: string | null;
  sourceMode: SourceMode;
}

export interface DefectReportResponse {
  filename: string;
  passed: boolean;
  pageCount: number;
  checkedAt: string;
  sourceMode: "LIVE_ENGINE";
  defects: Array<{
    code: string;
    severity: "ERROR" | "WARNING";
    pageNumber: number | null;
    message: string;
    ruleRef: string;
  }>;
}
