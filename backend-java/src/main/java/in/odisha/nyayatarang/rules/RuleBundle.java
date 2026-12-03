package in.odisha.nyayatarang.rules;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

/**
 * Immutable parsed model of an Odisha statutory Rules-as-Code YAML bundle
 * along with its verified SHA-256 digest and verification-TTL metadata.
 */
public record RuleBundle(
        String bundleId,
        String jurisdiction,
        LocalDate effectiveFrom,
        LocalDate lastVerified,
        long verificationTtlDays,
        String bundleHash,
        boolean ttlExpired,
        long daysSinceVerification,
        Set<String> allowedCitations,
        GatesConfig gates) {

    public RuleBundle withEvaluationAsOf(LocalDate asOfDate) {
        long days = java.time.temporal.ChronoUnit.DAYS.between(lastVerified, asOfDate);
        boolean expired = days > verificationTtlDays;
        return new RuleBundle(
                bundleId,
                jurisdiction,
                effectiveFrom,
                lastVerified,
                verificationTtlDays,
                bundleHash,
                expired,
                days,
                allowedCitations,
                gates);
    }

    public record GatesConfig(
            OdLsaSec12R16Config odLsaSec12R16,
            InLsaSec22ePlaConfig inLsaSec22ePla,
            OdBnss187479Config odBnss187479,
            InBnss531518Config inBnss531518) {}

    public record OdLsaSec12R16Config(
            long incomeCeilingInr,
            Set<String> sec12Categories,
            Rule162ExemptionsConfig rule162Exemptions,
            String custodyBypassRouting,
            String scrutinyNextStep) {}

    public record Rule162ExemptionsConfig(
            int seniorCitizenMinAgeExclusive,
            Set<String> categories) {}

    public record InLsaSec22ePlaConfig(
            long maxClaimInr,
            Set<String> publicUtilityServices,
            List<String> alternatives) {}

    public record OdBnss187479Config(
            LocalDate bnssEffectiveDate,
            int sec478IndigentBailableDays,
            int sec1873DefaultBailDaysMajor,
            int sec1873DefaultBailDaysOther,
            int sec1873Day55AlertMaxPunishmentYears,
            String sec4792MultiCaseBarPriority,
            int pleaBargainingMaxYears) {}

    public record InBnss531518Config(
            LocalDate cutoffDate,
            String flagStatus,
            String nextStep) {}
}
