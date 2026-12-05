package in.odisha.tarikh0.service;

import java.time.Year;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Deterministic CIS 4.0 rule deriver for urgency tier, stage-based hearing durations,
 * and dual-advocate extraction with generic prosecutor filtering.
 */
public final class CisRuleDeriver {

    public static final Set<String> GENERIC_PROSECUTORS = Set.of(
            "PP",
            "APP",
            "STATE",
            "PUBLIC PROSECUTOR",
            "ADDL. PP",
            "ADDL PP",
            "GOVT. PLEADER",
            "GOVT PLEADER");

    private static final Set<String> TIER1_CASE_TYPES = Set.of(
            "CR_BAIL",
            "BAIL.APP",
            "BNSS_346",
            "BNSS-346",
            "CRL.MISC",
            "HABEAS");

    private static final Set<String> TIER2_CASE_TYPES = Set.of(
            "125-CRPC",
            "BNSS_144",
            "BNSS-144",
            "DV_ACT",
            "MAINTENANCE");

    private static final Set<String> TIER2_PARTY_FLAGS = Set.of(
            "SENIOR_CITIZEN",
            "WOMAN_DV",
            "PWD",
            "SC_ST",
            "CHILD");

    private static final Set<String> BAIL_CASE_TYPES = Set.of(
            "CR_BAIL",
            "BAIL.APP",
            "HABEAS");

    private CisRuleDeriver() {}

    public static boolean isGenericProsecutor(String advocate) {
        if (advocate == null || advocate.isBlank()) {
            return false;
        }
        String normalized = advocate.trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", " ");
        return GENERIC_PROSECUTORS.contains(normalized);
    }

    public static List<String> extractAdvocateIds(
            String petitionerAdv,
            String respondentAdv,
            String legacyAdvocateId) {
        Set<String> deduped = new LinkedHashSet<>();
        boolean hasDual = (petitionerAdv != null && !petitionerAdv.isBlank())
                || (respondentAdv != null && !respondentAdv.isBlank());
        if (hasDual) {
            addIfNamedAdvocate(deduped, petitionerAdv);
            addIfNamedAdvocate(deduped, respondentAdv);
        } else {
            addIfNamedAdvocate(deduped, legacyAdvocateId);
        }
        return List.copyOf(deduped);
    }

    public static String primaryAdvocateId(
            List<String> advocateIds,
            String petitionerAdv,
            String respondentAdv,
            String legacyAdvocateId) {
        if (advocateIds != null && !advocateIds.isEmpty()) {
            return advocateIds.get(0);
        }
        if (legacyAdvocateId != null && !legacyAdvocateId.isBlank()) {
            return legacyAdvocateId.trim();
        }
        if (petitionerAdv != null && !petitionerAdv.isBlank()) {
            return petitionerAdv.trim();
        }
        if (respondentAdv != null && !respondentAdv.isBlank()) {
            return respondentAdv.trim();
        }
        return "ADV_01";
    }

    public static int deriveUrgencyTier(
            Integer judgeOverride,
            boolean inCustody,
            String caseType,
            List<String> partyFlags,
            Integer filingYear) {
        return deriveUrgencyTier(judgeOverride, inCustody, caseType, partyFlags, filingYear, Year.now().getValue());
    }

    public static int deriveUrgencyTier(
            Integer judgeOverride,
            boolean inCustody,
            String caseType,
            List<String> partyFlags,
            Integer filingYear,
            int currentYear) {
        if (judgeOverride != null) {
            return Math.max(1, Math.min(4, judgeOverride));
        }
        String normType = normalize(caseType);
        if (inCustody || TIER1_CASE_TYPES.contains(normType)) {
            return 1;
        }
        boolean hasVulnerableFlag = false;
        if (partyFlags != null) {
            for (String flag : partyFlags) {
                if (TIER2_PARTY_FLAGS.contains(normalize(flag))) {
                    hasVulnerableFlag = true;
                    break;
                }
            }
        }
        boolean isFiveYearArrear = filingYear != null && filingYear > 0 && (currentYear - filingYear) >= 5;
        if (TIER2_CASE_TYPES.contains(normType) || hasVulnerableFlag || isFiveYearArrear) {
            return 2;
        }
        return 3;
    }

    public static int deriveEstMins(Integer explicitEstMins, String caseType, String stage) {
        if (explicitEstMins != null && explicitEstMins > 0) {
            return explicitEstMins;
        }
        String normStage = normalize(stage);
        int base = switch (normStage) {
            case "APPEARANCE", "NOTICE", "ADMISSION" -> 6;
            case "BAIL", "IA", "URGENT" -> 15;
            case "CHARGE" -> 18;
            case "EVIDENCE" -> 30;
            case "ARGUMENTS", "FINAL_ARGS" -> 35;
            default -> 15;
        };
        if (BAIL_CASE_TYPES.contains(normalize(caseType)) || "BAIL".equals(normStage)) {
            return Math.max(15, base);
        }
        return base;
    }

    public static List<String> parsePartyFlags(String rawFlags) {
        if (rawFlags == null || rawFlags.isBlank()) {
            return List.of();
        }
        List<String> flags = new ArrayList<>();
        for (String part : rawFlags.split("[,;|]+")) {
            String norm = normalize(part);
            if (!norm.isEmpty()) {
                flags.add(norm);
            }
        }
        return List.copyOf(flags);
    }

    private static void addIfNamedAdvocate(Set<String> target, String raw) {
        if (raw == null || raw.isBlank()) {
            return;
        }
        String trimmed = raw.trim();
        if (!isGenericProsecutor(trimmed)) {
            target.add(trimmed);
        }
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    }
}
