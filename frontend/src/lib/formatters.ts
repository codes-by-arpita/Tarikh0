import type { WaveLabel } from "../types/contracts";

export const COURT_IDS = Array.from(
  { length: 10 },
  (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`
);

export const WAVE_LABELS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];

const CASE_TYPE_LABELS: Record<string, string> = {
  CR_BAIL: "Criminal Bail",
  CR_TRIAL: "Criminal Trial",
  CIV_SUIT: "Civil Suit",
  MACT_CLAIM: "MACT Claim",
  EXECUTION: "Execution",
};

const CASE_STAGE_LABELS: Record<string, string> = {
  BAIL: "Bail",
  EVIDENCE: "Evidence",
  CHARGE: "Charge",
  APPEARANCE: "Appearance",
  FINAL_ARGS: "Final Arguments",
  FRAMING_ISSUES: "Framing of Issues",
  OBJECTION_HEARING: "Objection Hearing",
};

const COMPACT_STAGE_LABELS: Record<string, string> = {
  BAIL: "Bail",
  EVIDENCE: "Evidence",
  CHARGE: "Charge",
  APPEARANCE: "Appear",
  FINAL_ARGS: "Args",
  FRAMING_ISSUES: "Issues",
  OBJECTION_HEARING: "Objections",
};

const CASE_PREFIX_MAP: Record<string, string> = {
  CR_BAIL: "BA",
  CR_TRIAL: "CT",
  CIV_SUIT: "CS",
  MACT_CLAIM: "MAC",
  EXECUTION: "EX",
};

const ODISHA_ADVOCATES: string[] = [
  "Adv. S. K. Mohanty",
  "Adv. B. Patnaik",
  "Adv. R. N. Panda",
  "Adv. A. K. Dash",
  "Adv. P. K. Rout",
  "Adv. M. Mishra",
  "Adv. D. K. Sahoo",
  "Adv. N. C. Jena",
  "Adv. S. Behera",
  "Adv. L. K. Nayak",
  "Adv. T. K. Tripathy",
  "Adv. K. C. Swain",
  "Adv. G. S. Parida",
  "Adv. H. K. Biswal",
  "Adv. J. P. Samal",
  "Adv. C. R. Lenka",
  "Adv. U. S. Barik",
  "Adv. R. K. Sethi",
  "Adv. S. P. Mallick",
  "Adv. A. B. Pradhan",
  "Adv. P. R. Mohapatra",
  "Adv. N. K. Senapati",
  "Adv. B. K. Rath",
  "Adv. S. N. Kar",
  "Adv. D. P. Acharya",
  "Adv. K. M. Patra",
  "Adv. M. R. Sahu",
  "Adv. T. N. Padhi",
  "Adv. R. C. Satpathy",
  "Adv. S. K. Das",
  "Adv. P. C. Nanda",
  "Adv. B. B. Pani",
  "Adv. H. S. Khatua",
  "Adv. A. K. Behuria",
  "Adv. G. C. Bhoi",
  "Adv. L. N. Ray",
];

const READINESS_LABELS: Record<string, string> = {
  READY: "Ready",
  IVR_CONFIRMED: "Confirmed (IVR)",
  IVR_UNABLE: "Unable to Attend (IVR)",
  UNREADY_SUMMONS: "Pending Summons",
  BLOCKED_BNSS_SEC35: "Blocked (BNSS Sec 35)",
  DEFECTIVE_FILING: "Defective Filing",
};

const SUMMONS_SOURCE_LABELS: Record<string, string> = {
  HRMS_E_SUMMONS: "HRMS e-Summons Confirmed",
  NSTEP_PENDING: "NSTEP Process Server Pending",
  BNSS_SEC35_POLICE_NOTICE_INVALID: "BNSS Sec 35 Electronic Notice Invalid",
  ORISSA_EFILING_2024: "Orissa e-Filing Rules 2024 Check",
};

const CHANNEL_LABELS: Record<string, string> = {
  FRONT_OFFICE: "Front Office",
  IVR: "Feature-Phone IVR",
  ESEWA: "e-Sewa Kendra",
};

const APP_STATUS_LABELS: Record<string, string> = {
  NEW: "New",
  PENDING_VERIFICATION: "Pending Verification",
  VERIFIED: "Verified",
  REFERRED_TO_COUNSEL: "Referred to Counsel",
};

const GATE_STATUS_LABELS: Record<string, string> = {
  ELIGIBLE_SEC12: "Eligible (Sec 12)",
  ELIGIBLE_CATEGORY: "Eligible Category",
  CONSENT_REQUIRED: "Consent Required",
  NOT_PUBLIC_UTILITY_DISPUTE: "Not Public Utility",
  NO_CUSTODY_TRIGGER: "Not in Custody",
  TIER_1_MONITORED: "Tier 1 Monitored",
  SINGLE_REGIME_CLEAR: "Single Regime (Clear)",
  SINGLE_REGIME_BNS: "Single Regime (BNS)",
  DUAL_REGIME_REVIEW: "Dual Regime Review",
  RULES_FRESH_AND_GROUNDED: "Rules Verified",
  PACKET_READY: "Packet Ready",
};

export function humanizeCode(code: string): string {
  return code
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function formatCaseType(caseType: string): string {
  return CASE_TYPE_LABELS[caseType] ?? humanizeCode(caseType);
}

export function formatCaseStage(stage: string, caseType?: string): string {
  if (caseType === "CIV_SUIT" && stage === "CHARGE") return "Framing of Issues";
  if (caseType === "EXECUTION" && stage === "FINAL_ARGS") return "Objection Hearing";
  return CASE_STAGE_LABELS[stage] ?? humanizeCode(stage);
}

export function formatCompactStage(stage: string, caseType?: string): string {
  if (caseType === "CIV_SUIT" && stage === "CHARGE") return "Issues";
  if (caseType === "EXECUTION" && stage === "FINAL_ARGS") return "Objections";
  return COMPACT_STAGE_LABELS[stage] ?? humanizeCode(stage);
}

export function formatAdvocateName(advocateId: string): string {
  const match = /^ADV_(\d+)$/i.exec(advocateId.trim());
  if (!match) return advocateId;
  const rawIdx = Number(match[1]) - 1;
  const len = ODISHA_ADVOCATES.length;
  const idx = ((rawIdx % len) + len) % len;
  return ODISHA_ADVOCATES[idx];
}

export function formatShortCaseId(cnr: string, caseType?: string): string {
  const prefix = (caseType && CASE_PREFIX_MAP[caseType]) || "CR";
  const match = /^ODKH\d{2}(\d{4})(\d{4})$/.exec(cnr);
  if (!match) return cnr;
  const num = Number(match[1]);
  const yr = match[2].slice(-2);
  return `${prefix} ${num}/${yr}`;
}

export function formatReadinessStatus(status: string): string {
  return READINESS_LABELS[status] ?? humanizeCode(status);
}

export function formatSummonsSource(source: string): string {
  return SUMMONS_SOURCE_LABELS[source] ?? humanizeCode(source);
}

export function formatChannel(channel: string): string {
  return CHANNEL_LABELS[channel] ?? humanizeCode(channel);
}

export function formatApplicationStatus(status: string): string {
  return APP_STATUS_LABELS[status] ?? humanizeCode(status);
}

export function formatGateStatus(status: string): string {
  return GATE_STATUS_LABELS[status] ?? humanizeCode(status);
}

export function formatNextStep(nextStep: string): string {
  return humanizeCode(nextStep);
}
