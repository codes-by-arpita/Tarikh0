import type {
  DefectReportResponse,
  IntakeEvaluationRequest,
  IntakeEvaluationResponse,
} from "../types/contracts";

export interface IntakePresetFixture {
  id: string;
  label: string;
  badge: string;
  description: string;
  request: IntakeEvaluationRequest;
}

export const INTAKE_PRESET_FIXTURES: IntakePresetFixture[] = [
  {
    id: "pocso_sealed",
    label: "POCSO Sealed-Cover",
    badge: "0-Byte Egress",
    description: "Masks survivor identity, Mouza land record, and school kinship locally before rule evaluation.",
    request: {
      channel: "FRONT_OFFICE",
      language: "or",
      text: "POCSO survivor Minor X daughter of Ramesh Nayak from Mouza Gopalpur near Kendrapara High School seeks immediate duty counsel.",
      age: 15,
      annualIncome: 120000,
      inCustody: false,
      offenceFlags: ["POCSO"],
    },
  },
  {
    id: "sec12_scrutiny",
    label: "Sample 1: Sec 12 + Rule 16(2)",
    badge: "Scrutiny Route",
    description: "Senior citizen above general Rs 3L cap — routed to Odisha Reg 7 Scrutiny Committee, never auto-rejected.",
    request: {
      channel: "FRONT_OFFICE",
      language: "or",
      text: "Senior citizen aged 64 with Rs 4,50,000 annual income seeking maintenance & shelter assistance.",
      age: 64,
      annualIncome: 450000,
      inCustody: false,
      offenceFlags: [],
    },
  },
  {
    id: "pla_22e",
    label: "Sample 2: PLA Sec 22E Consent",
    badge: "Non-Appealable",
    description: "Public Utility electricity dispute Rs 4,20,000 requires explicit Odia/English non-appealability consent.",
    request: {
      channel: "FRONT_OFFICE",
      language: "or",
      text: "ଆଜ୍ଞା, ମୋ ବୟସ ୬୪ ବର୍ଷ, ବିଜୁଳି ବିଲ୍ ₹୪,୨୦,୦୦୦ ବିବାଦ (TPCODL disconnect notice)।",
      age: 64,
      annualIncome: 240000,
      claimAmount: 420000,
      disputeType: "ELECTRICITY_PUBLIC_UTILITY",
      plaConsentLogged: false,
      offenceFlags: [],
    },
  },
  {
    id: "custody_vicky",
    label: "Sample 3: Vicky Kumar vs BNSS 479(2)",
    badge: "Custody Radar",
    description: "In-custody undertrial with pending cases — compares 90/60-day clock against BNSS Sec 479(2) multi-case bar.",
    request: {
      channel: "IVR",
      language: "sat",
      text: "Undertrial accused in judicial custody since 2026-08-01 with 2 pending cases seeking bail & trial priority.",
      age: 29,
      annualIncome: 95000,
      inCustody: true,
      firDate: "2026-08-01",
      pendingCasesCount: 2,
      maxPunishmentYears: 7,
      deathOrLifePenalty: false,
      offenceFlags: [],
    },
  },
  {
    id: "ipc_bns_cutoff",
    label: "Sample 4: IPC / BNS Continuing Offence",
    badge: "Dual-Regime",
    description: "Offence spanning 2024-05-15 to 2024-09-10 triggers dual IPC/BNS regime review & NCRB Sankalan mapping.",
    request: {
      channel: "ESEWA",
      language: "or",
      text: "Continuing domestic harassment spanning May 2024 to September 2024 across Cuttack & Khordha.",
      age: 34,
      annualIncome: 180000,
      offenceStart: "2024-05-15",
      offenceEnd: "2024-09-10",
      offenceFlags: ["DV"],
    },
  },
  {
    id: "citation_lsms",
    label: "Sample 5: Citation & NALSA LSMS",
    badge: "LSMS Packet",
    description: "Grounded statutory citations and instant NALSA Legal Services Management System handoff packet.",
    request: {
      channel: "FRONT_OFFICE",
      language: "en",
      text: "Scheduled Tribe land dispossession applicant requesting NALSA LSMS legal aid registration.",
      age: 41,
      annualIncome: 110000,
      offenceFlags: ["SC_ST"],
    },
  },
];

export const MOCK_INTAKE_EVAL: IntakeEvaluationResponse = {
  ticketId: "tkt-odisha-001",
  channel: "FRONT_OFFICE",
  sealedCover: true,
  egressBytes: 0,
  egressBlocked: true,
  entitiesMaskedCount: 3,
  maskedEntities: [
    { entityType: "SURVIVOR_IDENTITY", replacementToken: "[SURVIVOR_1]" },
    { entityType: "ODISHA_LAND_RECORD", replacementToken: "[MOUZA_REDACTED]" },
    { entityType: "ODISHA_SCHOOL_KINSHIP", replacementToken: "[SCHOOL_REDACTED]" },
  ],
  redactedSummary:
    "[SEALED_COVER_MODE] [SURVIVOR_1] from [MOUZA_REDACTED] studying at [SCHOOL_REDACTED] seeks immediate duty counsel.",
  audioAnchors: [
    {
      startSec: 0,
      endSec: 5,
      speaker: "APPLICANT_1",
      transcriptText: "[SEALED_COVER] [SURVIVOR_1] — ବୟସ ୧୫ ବର୍ଷ, ତୁରନ୍ତ ଆଇନ ସହାୟତା ଆବଶ୍ୟକ।",
      audioUrl: "#anchor-0-5",
    },
    {
      startSec: 12,
      endSec: 17,
      speaker: "PLV_INTERVIEWER",
      transcriptText: "[MOUZA_REDACTED], [SCHOOL_REDACTED] — ପାରିବାରିକ ଆୟ ₹୧,୨୦,୦୦୦।",
      audioUrl: "#anchor-12-17",
    },
  ],
  glyphWarnings: [
    {
      token: "ଥ/ୁ ଥ}",
      reason: "Potential Odia ra-phala / matra OCR ambiguity in noisy 35% WER transcript",
      disclaimer: "Working Triage Aid Only — Not a Certified Translation.",
    },
  ],
  gateResults: [
    {
      ruleId: "GATE_1_SEC12_ELIGIBILITY",
      gateName: "Legal Services Eligibility (Sec 12 + Odisha Rule 16(2))",
      status: "ELIGIBLE_CATEGORY",
      message: "Minor / Female / SC-ST / Senior Citizen scrutiny path verified under LSA Sec 12.",
      nextStep: "Route to DLSA Front Office Duty Counsel & Scrutiny Committee (Reg 7).",
      citations: ["Legal Services Authorities Act 1987 Sec 12", "Odisha LSA Rules 1996 Rule 16(2)"],
    },
    {
      ruleId: "GATE_2_PLA_22E_CONSENT",
      gateName: "Permanent Lok Adalat Forum & Sec 22E Consent",
      status: "CONSENT_REQUIRED",
      message: "Public utility dispute ≤ ₹1 Crore eligible for PLA; award is final & non-appealable under Sec 22E.",
      nextStep: "Obtain signed Odia/English informed consent before PLA filing.",
      citations: ["LSA Act Sec 22C", "LSA Act Sec 22E"],
    },
    {
      ruleId: "GATE_3_CUSTODY_RADAR",
      gateName: "Undertrial Custody Radar (Vicky Kumar vs BNSS 479(2))",
      status: "TIER_1_MONITORED",
      message: "No multi-case BNSS 479(2) bar triggered; standard bail/remand clock active.",
      nextStep: "Track 60/90-day default bail window in Wave 1.",
      citations: ["BNSS Sec 187(3)", "BNSS Sec 479(2)", "Vicky Kumar v. State"],
    },
    {
      ruleId: "GATE_4_IPC_BNS_CUTOFF",
      gateName: "IPC / BNS Temporal Regime (2024-07-01 Cutoff)",
      status: "SINGLE_REGIME_BNS",
      message: "Post-cutoff matter governed by BNS 2023 / BNSS 2023.",
      nextStep: "Attach NCRB Sankalan concordance sheet if legacy FIR references exist.",
      citations: ["BNSS Sec 531", "BNS 2023"],
    },
    {
      ruleId: "GATE_5_LSMS_GROUNDING",
      gateName: "Citation Grounding & NALSA LSMS Packet",
      status: "PACKET_READY",
      message: "All statutory citations grounded in signed YAML bundle; LSMS JSON ready.",
      nextStep: "Download NALSA LSMS handoff packet for DLSA register.",
      citations: ["NALSA LSMS Schema v2026"],
    },
  ],
  ttlExpired: false,
  ruleBundleHash: "6f8a21d9c4b0e3f28a7d6c5b4a3e2f1098d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3",
  lsmsPacketUrl: "/api/intake/tkt-odisha-001/lsms",
  sourceMode: "SANDBOX_ADAPTER_v2026.12",
};

export interface LegalAidApplication {
  id: string;
  applicantName: string;
  district: string;
  channel: IntakeEvaluationRequest["channel"];
  language: IntakeEvaluationRequest["language"];
  priority: "URGENT_CUSTODY" | "HIGH" | "STANDARD";
  status: "NEW" | "PENDING_VERIFICATION" | "VERIFIED" | "REFERRED_TO_COUNSEL";
  submittedAt: string;
  hasAudioRecording: boolean;
  supportingDocuments: string[];
  sealedCover: boolean;
  humanVerified: boolean;
  request: IntakeEvaluationRequest;
}

export const LEGAL_AID_APPLICATIONS: LegalAidApplication[] = [
  {
    id: "LA-2026-0101",
    applicantName: "Protected Identity (Minor X)",
    district: "Kendrapara",
    channel: "FRONT_OFFICE",
    language: "or",
    priority: "URGENT_CUSTODY",
    status: "NEW",
    submittedAt: "2026-12-04 09:15",
    hasAudioRecording: true,
    supportingDocuments: ["FIR_Copy_Redacted.pdf", "Age_Verification_Memo.pdf"],
    sealedCover: true,
    humanVerified: false,
    request: INTAKE_PRESET_FIXTURES[0].request,
  },
  {
    id: "LA-2026-0102",
    applicantName: "Smt. Kamala Devi (Age 64)",
    district: "Khordha",
    channel: "FRONT_OFFICE",
    language: "or",
    priority: "HIGH",
    status: "PENDING_VERIFICATION",
    submittedAt: "2026-12-04 09:32",
    hasAudioRecording: true,
    supportingDocuments: ["TPCODL_Disconnection_Notice.pdf"],
    sealedCover: false,
    humanVerified: false,
    request: INTAKE_PRESET_FIXTURES[2].request,
  },
  {
    id: "LA-2026-0103",
    applicantName: "Budhiram Murmu",
    district: "Mayurbhanj",
    channel: "IVR",
    language: "sat",
    priority: "URGENT_CUSTODY",
    status: "PENDING_VERIFICATION",
    submittedAt: "2026-12-04 09:48",
    hasAudioRecording: true,
    supportingDocuments: ["Custody_Warrant_Scan.pdf"],
    sealedCover: false,
    humanVerified: false,
    request: INTAKE_PRESET_FIXTURES[3].request,
  },
  {
    id: "LA-2026-0104",
    applicantName: "Subhadra Behera",
    district: "Cuttack",
    channel: "ESEWA",
    language: "or",
    priority: "HIGH",
    status: "NEW",
    submittedAt: "2026-12-04 10:05",
    hasAudioRecording: false,
    supportingDocuments: [],
    sealedCover: false,
    humanVerified: false,
    request: INTAKE_PRESET_FIXTURES[4].request,
  },
  {
    id: "LA-2026-0105",
    applicantName: "Suresh Majhi",
    district: "Koraput",
    channel: "FRONT_OFFICE",
    language: "en",
    priority: "STANDARD",
    status: "VERIFIED",
    submittedAt: "2026-12-04 10:18",
    hasAudioRecording: false,
    supportingDocuments: ["Patta_Record_Copy.pdf", "ST_Certificate.pdf"],
    sealedCover: false,
    humanVerified: true,
    request: INTAKE_PRESET_FIXTURES[5].request,
  },
];

export const MOCK_DEFECT_REPORT: DefectReportResponse = {
  filename: "Case#42_very_long_filename_kruti_dev.pdf",
  passed: false,
  pageCount: 6,
  checkedAt: "2026-12-03T10:15:00Z",
  sourceMode: "LIVE_ENGINE",
  defects: [
    {
      code: "FILENAME_TOO_LONG",
      severity: "ERROR",
      pageNumber: null,
      message: "Filename exceeds 45 characters (Orissa District Court e-Filing Rules 2024).",
      ruleRef: "ORISSA_EFILING_2024_RULE_4_1",
    },
    {
      code: "FORBIDDEN_FILENAME_SYMBOL",
      severity: "ERROR",
      pageNumber: null,
      message: "Forbidden symbol '#' detected in filename (only A-Z, 0-9, _ and - allowed).",
      ruleRef: "ORISSA_EFILING_2024_RULE_4_2",
    },
    {
      code: "LEGACY_NON_UNICODE_FONT",
      severity: "ERROR",
      pageNumber: 2,
      message: "Legacy Kruti Dev / Devlys encoding detected; must use Unicode Odia (Noto Sans Oriya).",
      ruleRef: "ORISSA_EFILING_2024_RULE_6_3",
    },
  ],
};
