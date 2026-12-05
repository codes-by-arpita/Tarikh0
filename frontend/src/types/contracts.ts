export type SourceMode = "LIVE_ENGINE" | "SANDBOX_ADAPTER_v2026.12";

export type WaveLabel = "10:30" | "11:30" | "12:30" | "14:00" | "15:00" | "16:00";

export interface CaseRecord {
  cnr: string;
  courtId: string;
  caseType: string;
  stage: "APPEARANCE" | "BAIL" | "CHARGE" | "EVIDENCE" | "FINAL_ARGS";
  advocateId: string;
  urgencyTier: 1 | 2 | 3 | 4;
  estMins: number;
  needsJailVc: boolean;
  readinessStatus:
    | "READY"
    | "UNREADY_SUMMONS"
    | "BLOCKED_BNSS_SEC35"
    | "DEFECTIVE_FILING"
    | "IVR_CONFIRMED"
    | "IVR_UNABLE";
  summonsSource: string;
  passoverReason: string | null;
  adjournmentsUsed: number;
  advocateIds?: string[];
  filingYear?: number;
  partyFlags?: string[];
  notifiedLocked?: boolean;
  notifiedWave?: number | null;
}

export interface DocketEnrichItem {
  cnr: string;
  readinessStatus?: string;
  summonsSource?: string;
  passoverReason?: string | null;
  needsJailVc?: boolean;
  notifiedLocked?: boolean;
  notifiedWave?: number | null;
  inCustody?: boolean;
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

export interface OptimizeRequest {
  tierWeights?: Record<string, number>;
  vcBoothCap?: number;
  waveBuffer?: number;
}

export interface DisruptionRequest {
  disruptionType: "OVERRUN" | "HRMS_RESCHEDULE" | "EARLY_FINISH";
  courtId: string;
  deltaMin: number;
  affectedCnr?: string | null;
}

export interface WaveSlot {
  slotId: string;
  cnr: string;
  courtId: string;
  waveIndex: number;
  waveLabel: WaveLabel;
  advocateId: string;
  urgencyTier: 1 | 2 | 3 | 4;
  estMins: number;
  needsJailVc: boolean;
  notifiedLocked: boolean;
  status: "SCHEDULED" | "STANDBY" | "HEARD" | "ADJOURNED" | "OVERFLOW";
  adjournmentsUsed: number;
  judgePrivateAdjournmentPrompt: string | null;
  scheduleReason?: string | null;
  advocateIds?: string[];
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

export interface IntakeEvaluationRequest {
  channel: "IVR" | "FRONT_OFFICE" | "ESEWA";
  language: "or" | "sat" | "en";
  text: string;
  age?: number;
  annualIncome?: number;
  inCustody?: boolean;
  firDate?: string;
  offenceStart?: string;
  offenceEnd?: string;
  pendingCasesCount?: number;
  deathOrLifePenalty?: boolean;
  maxPunishmentYears?: number;
  claimAmount?: number;
  disputeType?: string;
  plaConsentLogged?: boolean;
  offenceFlags?: string[];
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

export interface RuleReloadResponse {
  validSignature: boolean;
  bundleHash: string;
  lastVerified: string;
  ttlExpired: boolean;
  daysSinceVerification: number;
}

export interface CheckinRequest {
  clerkWelfareId: string;
  cnrList: string[];
  partyPresent: boolean;
  witnessPresent: boolean;
  clientRequestId: string;
}

export interface CheckinResponse {
  checkedInCount: number;
  standbyEligibleCnrs: string[];
}

export interface DefectReportResponse {
  filename: string;
  passed: boolean;
  pageCount: number;
  checkedAt: string;
  sourceMode: SourceMode;
  defects: Array<{
    code: string;
    severity: "ERROR" | "WARNING";
    pageNumber: number | null;
    message: string;
    ruleRef: string;
  }>;
}

export interface IvrTriggerRequest {
  phoneNumber: string;
  cnr: string;
  language: "or" | "sat";
  waveLabel: WaveLabel;
}

export interface IvrTriggerResponse {
  callSid: string;
  status: string;
  audioClipUrl: string;
}

export interface IvrStatusResponse {
  callSid: string;
  dtmfDigit: string | null;
  readinessStatus: string;
  updatedAt: string;
}
