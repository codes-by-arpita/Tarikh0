package in.odisha.nyayatarang;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import in.odisha.nyayatarang.domain.dto.ContractsDto.GateResultDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationRequest;
import in.odisha.nyayatarang.repository.AuditLogRepository;
import in.odisha.nyayatarang.rules.RuleBundle;
import in.odisha.nyayatarang.rules.SignedYamlRuleLoader;
import in.odisha.nyayatarang.rules.StatutoryRuleEngine;
import in.odisha.nyayatarang.rules.StatutoryRuleEngine.EvaluationOutcome;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class OdishaStatutoryTrapsTest {

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerTempSqliteDb(DynamicPropertyRegistry registry) {
        String dbPath = tempDir.resolve("nyayatarang-rules-test.db").toAbsolutePath().toString().replace('\\', '/');
        registry.add("spring.datasource.url",
                () -> "jdbc:sqlite:" + dbPath + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
    }

    @Autowired
    private SignedYamlRuleLoader ruleLoader;

    @Autowired
    private StatutoryRuleEngine ruleEngine;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void gate1_seniorCitizenRule16_2ExemptionOverridesIncomeCeiling() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "or",
                "64-year-old senior citizen seeking legal aid in Cuttack",
                64, 450_000L, false,
                null, null, null,
                0, false, null,
                null, null, false, List.of());

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2026, 12, 3), List.of(), null);

        GateResultDto gate1 = findGate(outcome, "OD_LSA_SEC12_R16");
        assertThat(gate1.status()).isEqualTo("ELIGIBLE_RULE_16_2_EXEMPT");
        assertThat(gate1.nextStep()).isEqualTo("REG_7_SCRUTINY_COMMITTEE");
        assertThat(gate1.message()).containsIgnoringCase("Sec 13(2)");
        assertThat(gate1.citations()).contains(
                "Odisha SLSA Amendment Rules 2017 Rule 16(2)",
                "LSA Act 1987 Sec 13(2)",
                "OSLSA Reg 7 Scrutiny Committee");

        // Custody cases bypass merits directly to Duty Counsel / LADCS round-robin Bar roster
        IntakeEvaluationRequest custodyReq = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "or", "Undertrial in custody",
                32, 600_000L, true,
                "2026-11-20", null, null,
                1, false, 5,
                null, null, false, List.of());
        EvaluationOutcome custodyOutcome = ruleEngine.evaluate(
                custodyReq, LocalDate.of(2026, 12, 3), List.of(), null);
        GateResultDto custodyGate = findGate(custodyOutcome, "OD_LSA_SEC12_R16");
        assertThat(custodyGate.nextStep()).isEqualTo("DUTY_COUNSEL_LADCS_ROUND_ROBIN_BAR");
    }

    @Test
    void gate2_plaElectricityDisputeBlockedPendingSec22EConsentWithOdiaWarning() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "or",
                "Electricity billing dispute with TPCODL",
                45, 250_000L, false,
                null, null, null,
                0, false, null,
                420_000L, "ELECTRICITY", false, List.of());

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2026, 12, 3), List.of(), null);

        GateResultDto gate2 = findGate(outcome, "IN_LSA_SEC22E_PLA");
        assertThat(gate2.status()).isEqualTo("BLOCKED_PENDING_SEC22E_CONSENT");
        assertThat(gate2.message()).contains("NON_APPEALABLE_AWARD_WARNING");
        assertThat(gate2.message()).contains("ସ୍ଥାୟୀ ଲୋକ ଅଦାଲତ");
        assertThat(gate2.message()).contains("REGULAR_LOK_ADALAT_COMPROMISE_ONLY");
        assertThat(gate2.message()).contains("MEDIATION_ACT_2023_FIRST_SCHEDULE_CHECK");
        assertThat(gate2.message()).contains("CIVIL_COURT");
        assertThat(gate2.citations()).contains(
                "LSA Act 1987 Sec 22E",
                "Dilip Mehta v. Rakesh Gupta (SC, Nov 2025)",
                "Mediation Act 2023 First Schedule");
    }

    @Test
    void gate3a_vickyKumarPostJuly2024CyberFraudDay91TriggersDefaultBail() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "ESEWA", "en",
                "Balasore cyber-fraud undertrial arrested on 2024-08-01",
                29, 180_000L, true,
                "2024-08-01", "2024-08-01", "2024-08-01",
                1, false, 10,
                null, null, false, List.of());

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2024, 10, 31), List.of(), null);

        GateResultDto gate3 = findGate(outcome, "OD_BNSS_187_479");
        assertThat(gate3.status()).isEqualTo("DEFAULT_BAIL_TRIGGERED_VICKY_KUMAR");
        assertThat(gate3.message()).contains("90");
        assertThat(gate3.citations()).contains(
                "BNSS 2023 Sec 187(3)",
                "Vicky Kumar v. State of Odisha (Orissa HC, Nov 2025)");
    }

    @Test
    void gate3b_dualFirUndertrialBarredUnderSec479_2AndEscalatedToTier1() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "or",
                "Undertrial facing two separate FIRs in Puri and Khordha",
                34, 120_000L, true,
                "2024-08-15", "2024-08-15", "2024-08-15",
                2, false, 7,
                null, null, false, List.of());

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2024, 12, 1), List.of(), null);

        GateResultDto gate3 = findGate(outcome, "OD_BNSS_187_479");
        assertThat(gate3.status()).isEqualTo("BARRED_479_2_ESCALATE_TIER1");
        assertThat(gate3.nextStep()).isEqualTo("TIER_1_FAST_TRACK_TRIAL_PRIORITY");
        assertThat(gate3.citations()).contains("BNSS 2023 Sec 479(2)");
    }

    @Test
    void gate4_continuingOffenceMarchToOctober2024FlagsDualRegimeReview() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "or",
                "Streedhan and cruelty harassment continuing IPC 498A complaint",
                28, 150_000L, false,
                "2024-10-20", "2024-03-10", "2024-10-15",
                0, false, 3,
                null, null, false, List.of("MATRIMONIAL"));

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2026, 12, 3), List.of(), null);

        GateResultDto gate4 = findGate(outcome, "IN_BNSS_531_518");
        assertThat(gate4.status()).isEqualTo("DUAL_REGIME_FLAG_ART20_BNSS531");
        assertThat(gate4.nextStep()).isEqualTo("DUAL_REGIME_ADVOCATE_REVIEW");
        assertThat(gate4.message()).contains("IPC 498A");
        assertThat(gate4.message()).contains("BNS 85");
        assertThat(gate4.citations()).contains(
                "BNSS 2023 Sec 531",
                "Constitution of India Art 20(1)");
    }

    @Test
    void gate5_expiredTtlTriggersStalenessWarningAndStripsUngroundedCitations() {
        RuleBundle active = ruleLoader.getActiveBundle();
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "en",
                "Legal aid query after TTL window",
                40, 200_000L, false,
                null, null, null,
                0, false, null,
                null, null, false, List.of());

        List<String> candidates = List.of(
                "LSA Act 1987 Sec 12",
                "Fake v. Hallucinated Case (2025)",
                "State v. XYZ Report 2024");
        String uploadedPdfText = "Petitioner relies on State v. XYZ Report 2024 attached as Annexure-2.";

        EvaluationOutcome outcome = ruleEngine.evaluateWithBundle(
                req, active, LocalDate.of(2027, 4, 1), candidates, uploadedPdfText);

        assertThat(outcome.ttlExpired()).isTrue();
        GateResultDto gate5 = findGate(outcome, "SYS_TTL_GROUNDING");
        assertThat(gate5.status()).isEqualTo("STALENESS_WARNING_ACTIVE");
        assertThat(outcome.groundedCitations()).containsExactlyInAnyOrder(
                "LSA Act 1987 Sec 12",
                "State v. XYZ Report 2024");
        assertThat(outcome.groundedCitations()).doesNotContain("Fake v. Hallucinated Case (2025)");
    }

    @Test
    void tamperedYamlSignatureFailsClosed() throws Exception {
        Path sourceYaml = resolveRepoRulesYaml();
        Path sourceSha = Path.of(sourceYaml + ".sha256");

        Path copiedYaml = tempDir.resolve("odisha_rules_tampered.yaml");
        Path copiedSha = tempDir.resolve("odisha_rules_tampered.yaml.sha256");
        String originalContent = Files.readString(sourceYaml);
        Files.writeString(copiedYaml, originalContent.replace("income_ceiling_inr: 300000", "income_ceiling_inr: 999999"));
        Files.copy(sourceSha, copiedSha);

        assertThatThrownBy(() -> ruleLoader.loadFromPath(copiedYaml, LocalDate.of(2026, 12, 3)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SHA-256");

        mockMvc.perform(post("/api/rules/reload"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.validSignature").value(true))
                .andExpect(jsonPath("$.bundleHash").value("c6c928e9ccbf318b5f435afb74b00ff8a3d6a5d57dbd7bb5f9d538df39ba138b"))
                .andExpect(jsonPath("$.lastVerified").value("2026-12-01"))
                .andExpect(jsonPath("$.ttlExpired").isBoolean());

        assertThat(auditLogRepository.findByEventTypeAndRefId("RULE_RELOAD", "odisha_rules_v2026_12"))
                .isNotEmpty();
    }

    @Test
    void edgeCases_negativeAgeIncomeFutureFirAndShortCitationDoNotBypassGates() {
        IntakeEvaluationRequest req = new IntakeEvaluationRequest(
                "FRONT_OFFICE", "en",
                "Applicant with invalid negative age/income and future FIR date",
                -5, -1000L, true,
                "2026-12-10", null, null,
                0, false, 5,
                null, null, false, List.of());

        EvaluationOutcome outcome = ruleEngine.evaluate(
                req, LocalDate.of(2026, 12, 3),
                List.of("a", "LSA Act 1987 Sec 12", "LSA Act 1987 Sec 12"),
                "Annexure includes a lot of text.");

        GateResultDto gate3 = findGate(outcome, "OD_BNSS_187_479");
        assertThat(gate3.message()).contains("Day 0");
        assertThat(outcome.groundedCitations()).containsExactly("LSA Act 1987 Sec 12");

        GateResultDto gate5 = findGate(outcome, "SYS_TTL_GROUNDING");
        assertThat(gate5.message()).contains("stripped 1 ungrounded citation(s)");
    }

    private static GateResultDto findGate(EvaluationOutcome outcome, String ruleId) {
        return outcome.gateResults().stream()
                .filter(g -> ruleId.equals(g.ruleId()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Missing gate result for " + ruleId));
    }

    private static Path resolveRepoRulesYaml() {
        Path direct = Path.of("config/rules/odisha_rules_v2026_12.yaml");
        if (Files.exists(direct)) {
            return direct;
        }
        return Path.of("../config/rules/odisha_rules_v2026_12.yaml");
    }
}
