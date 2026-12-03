package in.odisha.nyayatarang.rules;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import in.odisha.nyayatarang.rules.RuleBundle.GatesConfig;
import in.odisha.nyayatarang.rules.RuleBundle.InBnss531518Config;
import in.odisha.nyayatarang.rules.RuleBundle.InLsaSec22ePlaConfig;
import in.odisha.nyayatarang.rules.RuleBundle.OdBnss187479Config;
import in.odisha.nyayatarang.rules.RuleBundle.OdLsaSec12R16Config;
import in.odisha.nyayatarang.rules.RuleBundle.Rule162ExemptionsConfig;
import in.odisha.nyayatarang.service.AuditTrailService;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * Loads, SHA-256 verifies, and audits signed Odisha statutory YAML rule bundles.
 * Fails closed with {@link IllegalStateException} on any digest mismatch or missing signature.
 */
@Component
public class SignedYamlRuleLoader {

    private static final String CLASSPATH_RULE_YAML = "rules/odisha_rules_v2026_12.yaml";
    private static final String CLASSPATH_RULE_SHA = "rules/odisha_rules_v2026_12.yaml.sha256";

    private final String configuredPath;
    private final AuditTrailService auditTrailService;
    private final YAMLMapper yamlMapper;
    private final AtomicReference<RuleBundle> activeBundle = new AtomicReference<>();

    public SignedYamlRuleLoader(
            @Value("${nyayatarang.rules.path:./config/rules/odisha_rules_v2026_12.yaml}") String configuredPath,
            AuditTrailService auditTrailService) {
        this.configuredPath = configuredPath;
        this.auditTrailService = auditTrailService;
        this.yamlMapper = YAMLMapper.builder()
                .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
                .build();
    }

    @PostConstruct
    void initOnStartup() {
        reload();
    }

    public RuleBundle getActiveBundle() {
        RuleBundle current = activeBundle.get();
        if (current != null) {
            return current;
        }
        return reload();
    }

    public RuleBundle reload() {
        RuleBundle loaded = loadDefault(LocalDate.now());
        activeBundle.set(loaded);
        return loaded;
    }

    public RuleBundle loadFromPath(Path yamlPath, LocalDate asOfDate) {
        if (yamlPath == null || !Files.exists(yamlPath)) {
            throw new IllegalStateException("Signed rule YAML file not found: " + yamlPath);
        }
        Path shaPath = Path.of(yamlPath.toAbsolutePath() + ".sha256");
        if (!Files.exists(shaPath)) {
            throw new IllegalStateException("Missing SHA-256 signature sidecar for rule YAML: " + shaPath);
        }
        try {
            byte[] yamlBytes = Files.readAllBytes(yamlPath);
            String expectedSha = Files.readString(shaPath, StandardCharsets.UTF_8);
            return verifyParseAndAudit(yamlBytes, expectedSha, asOfDate, yamlPath.toString());
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read signed rule bundle: " + yamlPath, ex);
        }
    }

    private RuleBundle loadDefault(LocalDate asOfDate) {
        Path fsCandidate = resolveFilesystemCandidate();
        if (fsCandidate != null) {
            return loadFromPath(fsCandidate, asOfDate);
        }
        ClassPathResource yamlResource = new ClassPathResource(CLASSPATH_RULE_YAML);
        ClassPathResource shaResource = new ClassPathResource(CLASSPATH_RULE_SHA);
        if (!yamlResource.exists() || !shaResource.exists()) {
            throw new IllegalStateException("No signed Odisha rule bundle found on filesystem or classpath.");
        }
        try (InputStream yamlIn = yamlResource.getInputStream();
             InputStream shaIn = shaResource.getInputStream()) {
            byte[] yamlBytes = yamlIn.readAllBytes();
            String expectedSha = new String(shaIn.readAllBytes(), StandardCharsets.UTF_8);
            return verifyParseAndAudit(yamlBytes, expectedSha, asOfDate, "classpath:" + CLASSPATH_RULE_YAML);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read classpath signed rule bundle", ex);
        }
    }

    private Path resolveFilesystemCandidate() {
        List<Path> candidates = List.of(
                Path.of(configuredPath),
                Path.of("./config/rules/odisha_rules_v2026_12.yaml"),
                Path.of("../config/rules/odisha_rules_v2026_12.yaml"));
        for (Path candidate : candidates) {
            Path normalized = candidate.normalize();
            if (Files.exists(normalized) && Files.exists(Path.of(normalized.toAbsolutePath() + ".sha256"))) {
                return normalized;
            }
        }
        return null;
    }

    private RuleBundle verifyParseAndAudit(
            byte[] yamlBytes,
            String rawExpectedSha,
            LocalDate asOfDate,
            String sourceLabel) throws IOException {
        String expectedHash = extractSha256Hex(rawExpectedSha);
        String actualHash = computeSha256Hex(yamlBytes);

        if (expectedHash.isEmpty() || !MessageDigest.isEqual(
                actualHash.getBytes(StandardCharsets.UTF_8),
                expectedHash.getBytes(StandardCharsets.UTF_8))) {
            throw new IllegalStateException(
                    "SHA-256 signature verification failed for " + sourceLabel
                            + " (expected=" + expectedHash + ", actual=" + actualHash + ")");
        }

        RawYamlBundle raw = yamlMapper.readValue(yamlBytes, RawYamlBundle.class);
        validateRawBundle(raw, sourceLabel);

        final LocalDate effectiveFrom;
        final LocalDate lastVerified;
        final LocalDate bnssEffectiveDate;
        final LocalDate cutoffDate;
        try {
            effectiveFrom = LocalDate.parse(raw.effectiveFrom);
            lastVerified = LocalDate.parse(raw.lastVerified);
            bnssEffectiveDate = LocalDate.parse(raw.gates.odBnss187479.bnssEffectiveDate);
            cutoffDate = LocalDate.parse(raw.gates.inBnss531518.cutoffDate);
        } catch (DateTimeParseException ex) {
            throw new IllegalStateException("Invalid ISO date in signed rule bundle " + sourceLabel, ex);
        }
        long daysSinceVerification = ChronoUnit.DAYS.between(lastVerified, asOfDate);
        boolean ttlExpired = daysSinceVerification > raw.verificationTtlDays;

        RuleBundle bundle = new RuleBundle(
                raw.bundleId,
                raw.jurisdiction,
                effectiveFrom,
                lastVerified,
                raw.verificationTtlDays,
                actualHash,
                ttlExpired,
                daysSinceVerification,
                toImmutableSet(raw.allowedCitations),
                buildGatesConfig(raw.gates, bnssEffectiveDate, cutoffDate));

        auditTrailService.record(
                "rule",
                "RULE_RELOAD",
                bundle.bundleId(),
                0L,
                false,
                "source=" + sourceLabel
                        + ",hash=" + bundle.bundleHash()
                        + ",lastVerified=" + bundle.lastVerified()
                        + ",ttlExpired=" + bundle.ttlExpired()
                        + ",days=" + bundle.daysSinceVerification());
        return bundle;
    }

    private static void validateRawBundle(RawYamlBundle raw, String sourceLabel) {
        if (raw == null || raw.bundleId == null || raw.jurisdiction == null
                || raw.effectiveFrom == null || raw.lastVerified == null
                || raw.verificationTtlDays < 0 || raw.gates == null
                || raw.gates.odLsaSec12R16 == null
                || raw.gates.odLsaSec12R16.rule162Exemptions == null
                || raw.gates.inLsaSec22ePla == null
                || raw.gates.odBnss187479 == null
                || raw.gates.odBnss187479.bnssEffectiveDate == null
                || raw.gates.inBnss531518 == null
                || raw.gates.inBnss531518.cutoffDate == null) {
            throw new IllegalStateException("Malformed or incomplete signed rule bundle metadata in " + sourceLabel);
        }
    }

    private static GatesConfig buildGatesConfig(
            RawGates rawGates,
            LocalDate bnssEffectiveDate,
            LocalDate cutoffDate) {
        return new GatesConfig(
                new OdLsaSec12R16Config(
                        rawGates.odLsaSec12R16.incomeCeilingInr,
                        toImmutableSet(rawGates.odLsaSec12R16.sec12Categories),
                        new Rule162ExemptionsConfig(
                                rawGates.odLsaSec12R16.rule162Exemptions.seniorCitizenMinAgeExclusive,
                                toImmutableSet(rawGates.odLsaSec12R16.rule162Exemptions.categories)),
                        rawGates.odLsaSec12R16.custodyBypassRouting,
                        rawGates.odLsaSec12R16.scrutinyNextStep),
                new InLsaSec22ePlaConfig(
                        rawGates.inLsaSec22ePla.maxClaimInr,
                        toImmutableSet(rawGates.inLsaSec22ePla.publicUtilityServices),
                        rawGates.inLsaSec22ePla.alternatives == null
                                ? List.of()
                                : List.copyOf(rawGates.inLsaSec22ePla.alternatives)),
                new OdBnss187479Config(
                        bnssEffectiveDate,
                        rawGates.odBnss187479.sec478IndigentBailableDays,
                        rawGates.odBnss187479.sec1873DefaultBailDaysMajor,
                        rawGates.odBnss187479.sec1873DefaultBailDaysOther,
                        rawGates.odBnss187479.sec1873Day55AlertMaxPunishmentYears,
                        rawGates.odBnss187479.sec4792MultiCaseBarPriority,
                        rawGates.odBnss187479.pleaBargainingMaxYears),
                new InBnss531518Config(
                        cutoffDate,
                        rawGates.inBnss531518.flagStatus,
                        rawGates.inBnss531518.nextStep));
    }

    private static Set<String> toImmutableSet(List<String> items) {
        if (items == null) {
            return Set.of();
        }
        return Collections.unmodifiableSet(new LinkedHashSet<>(items));
    }

    private static String extractSha256Hex(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        return raw.trim().split("\\s+")[0].toLowerCase(Locale.ROOT);
    }

    private static String computeSha256Hex(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }

    private static final class RawYamlBundle {
        @JsonProperty("bundle_id")
        public String bundleId;
        @JsonProperty("jurisdiction")
        public String jurisdiction;
        @JsonProperty("effective_from")
        public String effectiveFrom;
        @JsonProperty("last_verified")
        public String lastVerified;
        @JsonProperty("verification_ttl_days")
        public long verificationTtlDays;
        @JsonProperty("allowed_citations")
        public List<String> allowedCitations;
        @JsonProperty("gates")
        public RawGates gates;
    }

    private static final class RawGates {
        @JsonProperty("OD_LSA_SEC12_R16")
        public RawOdLsaSec12R16 odLsaSec12R16;
        @JsonProperty("IN_LSA_SEC22E_PLA")
        public RawInLsaSec22ePla inLsaSec22ePla;
        @JsonProperty("OD_BNSS_187_479")
        public RawOdBnss187479 odBnss187479;
        @JsonProperty("IN_BNSS_531_518")
        public RawInBnss531518 inBnss531518;
    }

    private static final class RawOdLsaSec12R16 {
        @JsonProperty("income_ceiling_inr")
        public long incomeCeilingInr;
        @JsonProperty("sec12_categories")
        public List<String> sec12Categories;
        @JsonProperty("rule_16_2_exemptions")
        public RawRule162Exemptions rule162Exemptions;
        @JsonProperty("custody_bypass_routing")
        public String custodyBypassRouting;
        @JsonProperty("scrutiny_next_step")
        public String scrutinyNextStep;
    }

    private static final class RawRule162Exemptions {
        @JsonProperty("senior_citizen_min_age_exclusive")
        public int seniorCitizenMinAgeExclusive;
        @JsonProperty("categories")
        public List<String> categories;
    }

    private static final class RawInLsaSec22ePla {
        @JsonProperty("max_claim_inr")
        public long maxClaimInr;
        @JsonProperty("public_utility_services")
        public List<String> publicUtilityServices;
        @JsonProperty("alternatives")
        public List<String> alternatives;
    }

    private static final class RawOdBnss187479 {
        @JsonProperty("bnss_effective_date")
        public String bnssEffectiveDate;
        @JsonProperty("sec478_indigent_bailable_days")
        public int sec478IndigentBailableDays;
        @JsonProperty("sec187_3_default_bail_days_major")
        public int sec1873DefaultBailDaysMajor;
        @JsonProperty("sec187_3_default_bail_days_other")
        public int sec1873DefaultBailDaysOther;
        @JsonProperty("sec187_3_day_55_alert_max_punishment_years")
        public int sec1873Day55AlertMaxPunishmentYears;
        @JsonProperty("sec479_2_multi_case_bar_priority")
        public String sec4792MultiCaseBarPriority;
        @JsonProperty("plea_bargaining_max_years")
        public int pleaBargainingMaxYears;
    }

    private static final class RawInBnss531518 {
        @JsonProperty("cutoff_date")
        public String cutoffDate;
        @JsonProperty("flag_status")
        public String flagStatus;
        @JsonProperty("next_step")
        public String nextStep;
    }
}
