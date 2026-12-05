package in.odisha.tarikh0;

import static org.assertj.core.api.Assertions.assertThat;

import in.odisha.tarikh0.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketEnrichItem;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketEnrichRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketUploadResponse;
import in.odisha.tarikh0.service.CisIngestionService;
import in.odisha.tarikh0.service.CisRuleDeriver;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest
class CisRuleDeriverAndEnrichmentTest {

    @Autowired
    private CisIngestionService cisIngestionService;

    @Test
    void derivesTierDurationAndStripsGenericProsecutorsDeterministically() {
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, true, "CR_TRIAL", List.of(), 2026, 2026))
                .isEqualTo(1);
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, false, "CR_BAIL", List.of(), 2026, 2026))
                .isEqualTo(1);
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, false, "125-CRPC", List.of(), 2026, 2026))
                .isEqualTo(2);
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, false, "C.S.", List.of("SENIOR_CITIZEN"), 2026, 2026))
                .isEqualTo(2);
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, false, "C.S.", List.of(), 2020, 2026))
                .isEqualTo(2);
        assertThat(CisRuleDeriver.deriveUrgencyTier(null, false, "C.S.", List.of(), 2026, 2026))
                .isEqualTo(3);
        assertThat(CisRuleDeriver.deriveUrgencyTier(4, true, "CR_BAIL", List.of(), 2018, 2026))
                .isEqualTo(4);

        assertThat(CisRuleDeriver.deriveEstMins(null, "C.S.", "APPEARANCE")).isEqualTo(6);
        assertThat(CisRuleDeriver.deriveEstMins(null, "C.S.", "ARGUMENTS")).isEqualTo(35);
        assertThat(CisRuleDeriver.deriveEstMins(null, "CR_BAIL", "APPEARANCE")).isEqualTo(15);

        List<String> crimAdvs = CisRuleDeriver.extractAdvocateIds("ADV_01", "APP.", null);
        assertThat(crimAdvs).containsExactly("ADV_01");

        assertThat(CisRuleDeriver.extractAdvocateIds("P.P.", "A.P.P.", "State of Odisha")).isEmpty();
        assertThat(CisRuleDeriver.primaryAdvocateId(List.of(), null, "APP.", null)).isEqualTo("UNREPRESENTED");

        List<String> bothAdvs = CisRuleDeriver.extractAdvocateIds("Adv.  Mohanty", "ADV_02", null);
        assertThat(bothAdvs).containsExactly("ADV. MOHANTY", "ADV_02");
    }

    @Test
    void ingestsPureCisCsvAndEnrichesFromReadinessFeed() {
        String csv = """
                cnr,court_id,case_type,filing_year,stage,petitioner_adv,respondent_adv,party_flags,adjournments_used
                ODKH01-000901-2019,COURT_01,C.S.,2019,ARGUMENTS,ADV_11,ADV_12,,2
                ODKH01-000902-2026,COURT_02,CR_BAIL,2026,BAIL,ADV_13,APP,PWD,0
                """;
        DocketUploadResponse uploaded = cisIngestionService.ingest(
                "khordha_cis_cause_list.csv",
                csv.getBytes(StandardCharsets.UTF_8),
                "Khordha");
        assertThat(uploaded.totalCases()).isEqualTo(2);
        CaseRecordDto civil = uploaded.cases().get(0);
        CaseRecordDto bail = uploaded.cases().get(1);

        assertThat(civil.urgencyTier()).isEqualTo(2);
        assertThat(civil.estMins()).isEqualTo(35);
        assertThat(civil.advocateIds()).containsExactly("ADV_11", "ADV_12");

        assertThat(bail.urgencyTier()).isEqualTo(1);
        assertThat(bail.estMins()).isEqualTo(15);
        assertThat(bail.advocateIds()).containsExactly("ADV_13");

        DocketUploadResponse enriched = cisIngestionService.enrichDocket(
                uploaded.docketId(),
                new DocketEnrichRequest(List.of(
                        new DocketEnrichItem(
                                "ODKH01-000901-2019",
                                "READY",
                                "NSTEP_DELIVERED",
                                null,
                                false,
                                true,
                                2,
                                false))));
        assertThat(enriched.cases().get(0).notifiedLocked()).isTrue();
        assertThat(enriched.cases().get(0).notifiedWave()).isEqualTo(2);
    }
}
