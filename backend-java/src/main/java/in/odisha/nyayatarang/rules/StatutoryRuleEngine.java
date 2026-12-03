package in.odisha.nyayatarang.rules;

import in.odisha.nyayatarang.domain.dto.ContractsDto.GateResultDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationRequest;
import in.odisha.nyayatarang.rules.RuleBundle.InBnss531518Config;
import in.odisha.nyayatarang.rules.RuleBundle.InLsaSec22ePlaConfig;
import in.odisha.nyayatarang.rules.RuleBundle.OdBnss187479Config;
import in.odisha.nyayatarang.rules.RuleBundle.OdLsaSec12R16Config;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Pure deterministic 5-gate Odisha statutory rule evaluator.
 * Zero LLM involvement: all eligibility, custody clocks, PLA blocks,
 * dual-regime flags, and citation grounding come from signed YAML rules.
 */
@Service
public class StatutoryRuleEngine {

    private final SignedYamlRuleLoader ruleLoader;

    public StatutoryRuleEngine(SignedYamlRuleLoader ruleLoader) {
        this.ruleLoader = ruleLoader;
    }

    public record EvaluationOutcome(
            List<GateResultDto> gateResults,
            boolean ttlExpired,
            List<String> groundedCitations) {}

    public EvaluationOutcome evaluate(
            IntakeEvaluationRequest req,
            LocalDate today,
            List<String> candidateCitations,
            String sourcePdfText) {
        return evaluateWithBundle(req, ruleLoader.getActiveBundle(), today, candidateCitations, sourcePdfText);
    }

    public EvaluationOutcome evaluateWithBundle(
            IntakeEvaluationRequest req,
            RuleBundle bundle,
            LocalDate today,
            List<String> candidateCitations,
            String sourcePdfText) {
        if (bundle == null) {
            throw new IllegalStateException("Active signed RuleBundle is unavailable.");
        }
        LocalDate evalDate = today != null ? today : LocalDate.now();
        RuleBundle effectiveBundle = bundle.withEvaluationAsOf(evalDate);
        Set<String> normalizedFlags = normalizeFlags(req != null ? req.offenceFlags() : null);

        List<GateResultDto> gates = new ArrayList<>(5);
        gates.add(groundGate(evaluateGate1(req, normalizedFlags, effectiveBundle.gates().odLsaSec12R16()), effectiveBundle));
        gates.add(groundGate(evaluateGate2(req, effectiveBundle.gates().inLsaSec22ePla()), effectiveBundle));
        gates.add(groundGate(evaluateGate3(req, normalizedFlags, evalDate, effectiveBundle.gates().odBnss187479()), effectiveBundle));
        gates.add(groundGate(evaluateGate4(req, effectiveBundle.gates().inBnss531518()), effectiveBundle));

        List<String> groundedCandidates = filterGroundedCitations(candidateCitations, effectiveBundle, sourcePdfText);
        gates.add(evaluateGate5(effectiveBundle, candidateCitations, groundedCandidates));

        return new EvaluationOutcome(List.copyOf(gates), effectiveBundle.ttlExpired(), groundedCandidates);
    }

    private GateResultDto evaluateGate1(
            IntakeEvaluationRequest req,
            Set<String> flags,
            OdLsaSec12R16Config cfg) {
        if (req != null && Boolean.TRUE.equals(req.inCustody())) {
            return gate1(
                    "ELIGIBLE_CUSTODY_BYPASS",
                    "Person in custody bypasses merits/income gate; auto-routed to Duty Counsel / LADCS roster. Sec 13(2) income affidavit not required.",
                    cfg.custodyBypassRouting(),
                    List.of("LSA Act 1987 Sec 12", "LSA Act 1987 Sec 13(1)"));
        }

        Integer age = req != null ? req.age() : null;
        Long income = req != null ? req.annualIncome() : null;

        boolean rule162Senior = age != null && age > cfg.rule162Exemptions().seniorCitizenMinAgeExclusive();
        boolean rule162Category = cfg.rule162Exemptions().categories().stream().anyMatch(flags::contains);
        if (rule162Senior || rule162Category) {
            return gate1(
                    "ELIGIBLE_RULE_16_2_EXEMPT",
                    "Eligible under Odisha Rule 16(2) exemption (senior citizen > 60 / Transgender / HIV-AIDS) overriding Rs 3,00,000 income ceiling; Sec 13(2) income affidavit drafted for Reg 7 Scrutiny Committee (no auto-rejection on merits).",
                    cfg.scrutinyNextStep(),
                    List.of(
                            "Odisha SLSA Amendment Rules 2017 Rule 16(2)",
                            "LSA Act 1987 Sec 12",
                            "LSA Act 1987 Sec 13(1)",
                            "LSA Act 1987 Sec 13(2)",
                            "OSLSA Reg 7 Scrutiny Committee"));
        }

        boolean sec12Category = (age != null && age >= 0 && age < 18)
                || cfg.sec12Categories().stream().anyMatch(flags::contains);
        boolean withinIncomeCeiling = income != null && income >= 0 && income <= cfg.incomeCeilingInr();
        if (sec12Category || withinIncomeCeiling) {
            return gate1(
                    "ELIGIBLE_SEC12",
                    "Eligible under LSA Act Sec 12 / income ceiling <= Rs " + cfg.incomeCeilingInr()
                            + "; Sec 13(2) income affidavit generated for OSLSA Reg 7 Scrutiny Committee.",
                    cfg.scrutinyNextStep(),
                    List.of(
                            "LSA Act 1987 Sec 12",
                            "LSA Act 1987 Sec 13(1)",
                            "LSA Act 1987 Sec 13(2)",
                            "OSLSA Reg 7 Scrutiny Committee"));
        }

        return gate1(
                "SCRUTINY_COMMITTEE_REVIEW_REQUIRED",
                "Income/category requires formal verification; routed to OSLSA Reg 7 Scrutiny Committee (never auto-rejected on merits).",
                cfg.scrutinyNextStep(),
                List.of("LSA Act 1987 Sec 13(1)", "OSLSA Reg 7 Scrutiny Committee"));
    }

    private GateResultDto evaluateGate2(IntakeEvaluationRequest req, InLsaSec22ePlaConfig cfg) {
        String disputeType = req != null && req.disputeType() != null
                ? req.disputeType().trim().toUpperCase(Locale.ROOT)
                : "";
        Long claimAmount = req != null ? req.claimAmount() : null;
        boolean isPublicUtility = cfg.publicUtilityServices().contains(disputeType);
        boolean withinLimit = claimAmount == null || claimAmount <= cfg.maxClaimInr();

        if (isPublicUtility && withinLimit) {
            if (!Boolean.TRUE.equals(req.plaConsentLogged())) {
                String alternatives = String.join(", ", cfg.alternatives());
                return gate2(
                        "BLOCKED_PENDING_SEC22E_CONSENT",
                        "NON_APPEALABLE_AWARD_WARNING: ସ୍ଥାୟୀ ଲୋକ ଅଦାଲତ (Permanent Lok Adalat) ର ଆୱାର୍ଡ Sec 22E ଅନୁସାରେ ଅନ୍ତିମ ଓ ଅପିଲ୍‌ଯୋଗ୍ୟ ନୁହେଁ — ପକ୍ଷକାରଙ୍କ ସ୍ପଷ୍ଟ ସମ୍ମତି ବିନା PLA ଦାଖଲ ବନ୍ଦ ଅଛି। Alternatives: "
                                + alternatives,
                        "RECORD_SEC22E_INFORMED_CONSENT",
                        List.of(
                                "LSA Act 1987 Sec 22E",
                                "Dilip Mehta v. Rakesh Gupta (SC, Nov 2025)",
                                "Mediation Act 2023 First Schedule"));
            }
            return gate2(
                    "ELIGIBLE_PLA_CONSENT_LOGGED",
                    "Informed Sec 22E non-appealability consent recorded; eligible for Permanent Lok Adalat conciliation/award.",
                    "PERMANENT_LOK_ADALAT_NON_APPEALABLE",
                    List.of("LSA Act 1987 Sec 22E", "Dilip Mehta v. Rakesh Gupta (SC, Nov 2025)"));
        }

        if (isPublicUtility) {
            return gate2(
                    "EXCEEDS_PLA_PECUNIARY_LIMIT",
                    "Claim amount exceeds Rs " + cfg.maxClaimInr() + " Sec 22E PLA pecuniary cap; route to Civil Court.",
                    "CIVIL_COURT",
                    List.of("LSA Act 1987 Sec 22E"));
        }

        return gate2(
                "NOT_PUBLIC_UTILITY_DISPUTE",
                "Non-PUS dispute; check Mediation Act 2023 First Schedule exclusions and Regular Lok Adalat compromise path.",
                "MEDIATION_ACT_2023_FIRST_SCHEDULE_CHECK",
                List.of("Mediation Act 2023 First Schedule"));
    }

    private GateResultDto evaluateGate3(
            IntakeEvaluationRequest req,
            Set<String> flags,
            LocalDate today,
            OdBnss187479Config cfg) {
        if (req == null) {
            return gate3(
                    "NO_CUSTODY_TRIGGER",
                    "No custody parameters supplied.",
                    "STANDARD_TRIAL_TRACK",
                    List.of("BNSS 2023 Sec 187(3)"));
        }

        boolean inCustody = Boolean.TRUE.equals(req.inCustody());
        int pendingCases = req.pendingCasesCount() != null ? req.pendingCasesCount() : 0;
        boolean deathOrLife = Boolean.TRUE.equals(req.deathOrLifePenalty());
        int maxYears = req.maxPunishmentYears() != null ? req.maxPunishmentYears() : 0;
        LocalDate firDate = parseOptionalDate(req.firDate(), "firDate");
        long custodyDays = (inCustody && firDate != null)
                ? Math.max(0L, ChronoUnit.DAYS.between(firDate, today))
                : 0L;
        String pleaNote = buildPleaBargainingNote(maxYears, flags, cfg);

        // Sub-check (c): BNSS Sec 479(1)/(2) bar & Tier-1 fast-track escalation
        if (inCustody && (deathOrLife || pendingCases > 1)) {
            return gate3(
                    "BARRED_479_2_ESCALATE_TIER1",
                    "Undertrial barred from Sec 479 release (pendingCases=" + pendingCases
                            + ", deathOrLife=" + deathOrLife + "); escalated to Tier-1 Fast-Track Trial Priority." + pleaNote,
                    cfg.sec4792MultiCaseBarPriority(),
                    List.of("BNSS 2023 Sec 479(2)", "BNSS 2023 Sec 479(1)", "BNSS 2023 Sec 289-293"));
        }

        // Sub-check (a): BNSS Sec 478 bailable indigent > 7 days
        if (inCustody && (flags.contains("BAILABLE") || flags.contains("INDIGENT_BAILABLE"))
                && custodyDays > cfg.sec478IndigentBailableDays()) {
            return gate3(
                    "INDIGENT_BAILABLE_RELEASE_DUE_478",
                    "Indigent undertrial in bailable offence detained " + custodyDays
                            + " days (> " + cfg.sec478IndigentBailableDays() + " days) eligible for bond discharge under BNSS Sec 478." + pleaNote,
                    "FILE_BNSS_478_INDIGENT_BAIL",
                    List.of("BNSS 2023 Sec 478", "BNSS 2023 Sec 289-293"));
        }

        // Sub-check (b): BNSS Sec 187(3) Vicky Kumar strict 90/60-day clock + Day-55 alert
        if (inCustody && firDate != null) {
            GateResultDto clockAlert = evaluateSec1873Clock(firDate, custodyDays, deathOrLife, maxYears, pleaNote, cfg);
            if (clockAlert != null) {
                return clockAlert;
            }
        }

        return gate3(
                inCustody ? "CUSTODY_MONITORING_ACTIVE" : "NO_CUSTODY_TRIGGER",
                (inCustody ? "Custody tracked (Day " + custodyDays + ")." : "Applicant not in custody.") + pleaNote,
                inCustody ? "MONITOR_CUSTODY_CLOCK" : "STANDARD_TRIAL_TRACK",
                List.of("BNSS 2023 Sec 187(3)", "BNSS 2023 Sec 289-293"));
    }

    private static String buildPleaBargainingNote(int maxYears, Set<String> flags, OdBnss187479Config cfg) {
        boolean eligible = maxYears > 0 && maxYears <= cfg.pleaBargainingMaxYears()
                && !flags.contains("POCSO") && !flags.contains("WOMAN_CRIME") && !flags.contains("CHILD_UNDER_14");
        return eligible
                ? " Plea Bargaining (BNSS Sec 289-293) screen: potentially eligible (<= "
                        + cfg.pleaBargainingMaxYears() + " yrs)."
                : "";
    }

    private static GateResultDto evaluateSec1873Clock(
            LocalDate firDate,
            long custodyDays,
            boolean deathOrLife,
            int maxYears,
            String pleaNote,
            OdBnss187479Config cfg) {
        if (firDate.isBefore(cfg.bnssEffectiveDate())) {
            return null;
        }
        int bailDays = (deathOrLife || maxYears >= 10)
                ? cfg.sec1873DefaultBailDaysMajor()
                : cfg.sec1873DefaultBailDaysOther();

        if (custodyDays >= bailDays) {
            return gate3(
                    "DEFAULT_BAIL_TRIGGERED_VICKY_KUMAR",
                    "Post-01.07.2024 FIR (" + firDate + "): custody Day " + custodyDays
                            + " meets/exceeds strict BNSS Sec 187(3) " + bailDays + "-day ceiling (Odisha 120-day CrPC proviso repealed per Vicky Kumar)."
                            + pleaNote,
                    "FILE_BNSS_187_3_DEFAULT_BAIL",
                    List.of("BNSS 2023 Sec 187(3)", "Vicky Kumar v. State of Odisha (Orissa HC, Nov 2025)", "BNSS 2023 Sec 289-293"));
        }

        if (custodyDays >= 55 && maxYears <= cfg.sec1873Day55AlertMaxPunishmentYears()) {
            return gate3(
                    "DAY_55_DEFAULT_BAIL_WATCH",
                    "Day-55 pre-60/90 custody alert (Day " + custodyDays + " of " + bailDays
                            + ") under BNSS Sec 187(3) strict clock." + pleaNote,
                    "PREPARE_DEFAULT_BAIL_MOTION",
                    List.of("BNSS 2023 Sec 187(3)", "Vicky Kumar v. State of Odisha (Orissa HC, Nov 2025)"));
        }
        return null;
    }

    private GateResultDto evaluateGate4(IntakeEvaluationRequest req, InBnss531518Config cfg) {
        if (req == null) {
            return gate4(
                    "SINGLE_REGIME_CLEAR",
                    "No date range supplied.",
                    "STANDARD_STATUTORY_MAPPING",
                    List.of("BNSS 2023 Sec 531"));
        }

        LocalDate cutoff = cfg.cutoffDate();
        LocalDate offenceStart = parseOptionalDate(req.offenceStart(), "offenceStart");
        LocalDate offenceEnd = parseOptionalDate(req.offenceEnd(), "offenceEnd");
        LocalDate firDate = parseOptionalDate(req.firDate(), "firDate");

        if (hasSpanAcrossCutoff(offenceStart, offenceEnd, firDate, cutoff)) {
            return gate4(
                    cfg.flagStatus(),
                    "Offence timeline crosses 2024-07-01 BNSS/BNS transition; Art 20(1) penalty protection & BNSS Sec 531 savings check required. Side-by-side mapping: "
                            + buildSideBySideMapping(req.text()),
                    cfg.nextStep(),
                    List.of("BNSS 2023 Sec 531", "BNSS 2023 Sec 518", "Constitution of India Art 20(1)"));
        }

        return gate4(
                "SINGLE_REGIME_CLEAR",
                "Offence dates fall within a single statutory regime.",
                "STANDARD_STATUTORY_MAPPING",
                List.of("BNSS 2023 Sec 531"));
    }

    private static boolean hasSpanAcrossCutoff(
            LocalDate offenceStart,
            LocalDate offenceEnd,
            LocalDate firDate,
            LocalDate cutoff) {
        boolean spansCutoff = offenceStart != null && offenceEnd != null
                && offenceStart.isBefore(cutoff) && !offenceEnd.isBefore(cutoff);
        boolean preCutoffOffencePostCutoffFir = offenceEnd != null && firDate != null
                && offenceEnd.isBefore(cutoff) && !firDate.isBefore(cutoff);
        boolean startBeforePostFir = offenceStart != null && offenceEnd == null && firDate != null
                && offenceStart.isBefore(cutoff) && !firDate.isBefore(cutoff);
        return spansCutoff || preCutoffOffencePostCutoffFir || startBeforePostFir;
    }

    private GateResultDto evaluateGate5(
            RuleBundle bundle,
            List<String> candidateCitations,
            List<String> groundedCitations) {
        int inputCount = candidateCitations == null ? 0 : (int) candidateCitations.stream()
                .filter(c -> c != null && !c.isBlank())
                .map(String::trim)
                .distinct()
                .count();
        int strippedCount = Math.max(0, inputCount - groundedCitations.size());

        if (bundle.ttlExpired()) {
            return gate5(
                    "STALENESS_WARNING_ACTIVE",
                    "Rule bundle " + bundle.bundleId() + " exceeded " + bundle.verificationTtlDays()
                            + "-day verification TTL (last_verified=" + bundle.lastVerified()
                            + ", age=" + bundle.daysSinceVerification() + " days). Stripped "
                            + strippedCount + " ungrounded citation(s).",
                    "REVERIFY_RULE_BUNDLE_BEFORE_FILING",
                    List.of("Odisha SLSA Amendment Rules 2017 Rule 16(2)"));
        }

        return gate5(
                "RULES_FRESH_AND_GROUNDED",
                "Signed rule bundle verified within TTL (age=" + bundle.daysSinceVerification()
                        + " days); stripped " + strippedCount + " ungrounded citation(s).",
                "PROCEED_WITH_TRIAGE",
                List.of());
    }

    private static GateResultDto gate1(String status, String message, String nextStep, List<String> citations) {
        return new GateResultDto("OD_LSA_SEC12_R16", "Eligibility & Scrutiny", status, message, nextStep, citations);
    }

    private static GateResultDto gate2(String status, String message, String nextStep, List<String> citations) {
        return new GateResultDto("IN_LSA_SEC22E_PLA", "Permanent Lok Adalat Non-Appealability", status, message, nextStep, citations);
    }

    private static GateResultDto gate3(String status, String message, String nextStep, List<String> citations) {
        return new GateResultDto("OD_BNSS_187_479", "Custody, Default Bail & Undertrial Review", status, message, nextStep, citations);
    }

    private static GateResultDto gate4(String status, String message, String nextStep, List<String> citations) {
        return new GateResultDto("IN_BNSS_531_518", "Continuing Offences & BNSS Sec 531", status, message, nextStep, citations);
    }

    private static GateResultDto gate5(String status, String message, String nextStep, List<String> citations) {
        return new GateResultDto("SYS_TTL_GROUNDING", "Rule Staleness & Citation Grounding", status, message, nextStep, citations);
    }

    private static GateResultDto groundGate(GateResultDto gate, RuleBundle bundle) {
        List<String> safeCitations = gate.citations().stream()
                .filter(c -> bundle.allowedCitations().contains(c))
                .toList();
        return new GateResultDto(
                gate.ruleId(),
                gate.gateName(),
                gate.status(),
                gate.message(),
                gate.nextStep(),
                safeCitations);
    }

    private static List<String> filterGroundedCitations(
            List<String> candidateCitations,
            RuleBundle bundle,
            String sourcePdfText) {
        if (candidateCitations == null || candidateCitations.isEmpty()) {
            return List.of();
        }
        Set<String> result = new LinkedHashSet<>();
        for (String citation : candidateCitations) {
            if (citation == null || citation.isBlank()) {
                continue;
            }
            String trimmed = citation.trim();
            boolean inYamlAllowlist = bundle.allowedCitations().contains(trimmed);
            boolean inUploadedPdf = trimmed.length() >= 3
                    && sourcePdfText != null && !sourcePdfText.isBlank()
                    && sourcePdfText.contains(trimmed);
            if (inYamlAllowlist || inUploadedPdf) {
                result.add(trimmed);
            }
        }
        return List.copyOf(result);
    }

    private static String buildSideBySideMapping(String text) {
        String lower = text == null ? "" : text.toLowerCase(Locale.ROOT);
        if (lower.contains("498a") || lower.contains("streedhan") || lower.contains("cruelty")) {
            return "IPC 498A <-> BNS 85; CrPC 173 <-> BNSS 193";
        }
        if (lower.contains("420") || lower.contains("cheat") || lower.contains("fraud")) {
            return "IPC 420 <-> BNS 318(4); CrPC 167 <-> BNSS 187";
        }
        if (lower.contains("376") || lower.contains("rape")) {
            return "IPC 376 <-> BNS 64; CrPC 164 <-> BNSS 183";
        }
        return "IPC Sec <-> BNS Sec & CrPC Sec <-> BNSS Sec comparative table";
    }

    private static Set<String> normalizeFlags(List<String> rawFlags) {
        if (rawFlags == null || rawFlags.isEmpty()) {
            return Set.of();
        }
        Set<String> normalized = new LinkedHashSet<>();
        for (String flag : rawFlags) {
            if (flag != null && !flag.isBlank()) {
                normalized.add(flag.trim().toUpperCase(Locale.ROOT));
            }
        }
        return normalized;
    }

    private static LocalDate parseOptionalDate(String raw, String fieldName) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException("Invalid ISO date for " + fieldName + ": " + raw);
        }
    }
}
