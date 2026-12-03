package in.odisha.nyayatarang;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import in.odisha.nyayatarang.client.MlSidecarClient;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarRedactRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarRedactResponse;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarReoptimizeRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarSolveRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarSolveResponse;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarTranscribeRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.DocketUploadResponse;
import in.odisha.nyayatarang.repository.CaseRecordRepository;
import in.odisha.nyayatarang.repository.DocketRepository;
import in.odisha.nyayatarang.service.CisIngestionService;
import java.io.ByteArrayOutputStream;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class CisIngestionAndSidecarTest {

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerTempSqliteDb(DynamicPropertyRegistry registry) {
        String dbPath = tempDir.resolve("nyayatarang-phase4-test.db").toAbsolutePath().toString().replace('\\', '/');
        registry.add("spring.datasource.url",
                () -> "jdbc:sqlite:" + dbPath + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
    }

    @Autowired
    private CisIngestionService cisIngestionService;

    @Autowired
    private DocketRepository docketRepository;

    @Autowired
    private CaseRecordRepository caseRecordRepository;

    @Test
    void parses300CaseOdishaCsvAndPersistsAllRowsToSqliteWal() throws Exception {
        Path csvPath = resolveFixture("odisha_complex_300_cases.csv");
        byte[] csvBytes = Files.readAllBytes(csvPath);

        DocketUploadResponse response = cisIngestionService.ingest("odisha_complex_300_cases.csv", csvBytes, "Ganjam");

        assertThat(response.totalCases()).isEqualTo(300);
        assertThat(response.readyCount()).isEqualTo(218);
        assertThat(response.passoverCount()).isEqualTo(82);
        assertThat(response.sourceMode()).isEqualTo("SANDBOX_ADAPTER_v2026.12");
        assertThat(response.cases()).hasSize(300);

        assertThat(docketRepository.findById(response.docketId())).isPresent();
        assertThat(caseRecordRepository.findByDocketId(response.docketId())).hasSize(300);
    }

    @Test
    void normalizesMissingStageDurationsAndBlocksBnssSec35PoliceNotices() {
        String csv = """
                cnr,court_id,case_type,stage,advocate_id,urgency_tier,est_mins,needs_jail_vc,readiness_status,summons_source,passover_reason,adjournments_used
                ODGJ010099012026,COURT_01,CR_BAIL,APPEARANCE,ADV_01,3,,false,READY,HRMS_E_SUMMONS,,0
                ODGJ010099022026,COURT_01,CR_BAIL,BAIL,ADV_02,1,0,true,READY,NSTEP_DELIVERED,,1
                ODGJ010099032026,COURT_02,CR_TRIAL,CHARGE,ADV_03,2,,false,READY,NSTEP_DELIVERED,,0
                ODGJ010099042026,COURT_03,MACT,EVIDENCE,ADV_04,2,,false,READY,HRMS_E_SUMMONS,,0
                ODGJ010099052026,COURT_04,CR_TRIAL,FINAL_ARGS,ADV_05,3,,false,READY,BNSS_SEC35_POLICE_NOTICE_INVALID,,2
                """;

        DocketUploadResponse response = cisIngestionService.ingest(
                "stage_defaults.csv", csv.getBytes(StandardCharsets.UTF_8), "Ganjam");

        assertThat(response.totalCases()).isEqualTo(5);
        assertThat(response.readyCount()).isEqualTo(4);
        assertThat(response.passoverCount()).isEqualTo(1);

        Map<String, CaseRecordDto> byCnr = response.cases().stream()
                .collect(java.util.stream.Collectors.toMap(CaseRecordDto::cnr, c -> c));
        assertThat(byCnr.get("ODGJ010099012026").estMins()).isEqualTo(6);
        assertThat(byCnr.get("ODGJ010099022026").estMins()).isEqualTo(18);
        assertThat(byCnr.get("ODGJ010099032026").estMins()).isEqualTo(15);
        assertThat(byCnr.get("ODGJ010099042026").estMins()).isEqualTo(32);
        assertThat(byCnr.get("ODGJ010099052026").estMins()).isEqualTo(40);
        assertThat(byCnr.get("ODGJ010099052026").readinessStatus()).isEqualTo("BLOCKED_BNSS_SEC35");
        assertThat(byCnr.get("ODGJ010099052026").passoverReason()).contains("BNSS Sec 35");
    }

    @Test
    void tabularPdfFallbackExtractsCnrAndAppliesDefaults() throws Exception {
        byte[] pdfBytes;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(font, 11);
                cs.newLineAtOffset(40, 740);
                cs.showText("ODKH010001112026 COURT_01 CR_BAIL BAIL ADV_11 READY HRMS_E_SUMMONS");
                cs.newLineAtOffset(0, -18);
                cs.showText("ODKH020002222026 COURT_02 CR_TRIAL EVIDENCE ADV_12 READY BNSS_SEC35_POLICE_NOTICE_INVALID");
                cs.endText();
            }
            doc.save(out);
            pdfBytes = out.toByteArray();
        }

        DocketUploadResponse response = cisIngestionService.ingest("cause_list_fallback.pdf", pdfBytes, "Khordha");

        assertThat(response.totalCases()).isEqualTo(2);
        assertThat(response.readyCount()).isEqualTo(1);
        assertThat(response.passoverCount()).isEqualTo(1);
        assertThat(response.cases().get(0).cnr()).isEqualTo("ODKH010001112026");
        assertThat(response.cases().get(0).estMins()).isEqualTo(18);
        assertThat(response.cases().get(1).cnr()).isEqualTo("ODKH020002222026");
        assertThat(response.cases().get(1).estMins()).isEqualTo(32);
        assertThat(response.cases().get(1).readinessStatus()).isEqualTo("BLOCKED_BNSS_SEC35");
    }

    @Test
    void mlSidecarClientCallsAllEndpointsAndPropagatesTimeoutAsResourceAccessException() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://localhost:8000");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        MlSidecarClient client = new MlSidecarClient(builder.build());

        server.expect(requestTo("http://localhost:8000/solve-waves"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.docketId").value("dkt-1"))
                .andExpect(jsonPath("$.vcBoothCap").value(3))
                .andRespond(withSuccess("""
                        {"solveTimeMs":410,"clashesBefore":20.0,"clashesAfter":0.0,"blocksBefore":80,"blocksAfter":40,"waitBeforeMin":90.0,"waitAfterMin":18.0,"effectiveHearingsBefore":100.0,"effectiveHearingsAfter":145.0,"pulledStandbyCnr":null,"sourceMode":"LIVE_ENGINE","waves":[],"overflowCases":[]}
                        """, MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://localhost:8000/reoptimize"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.disruptionType").value("EARLY_FINISH"))
                .andRespond(withSuccess("""
                        {"solveTimeMs":220,"clashesBefore":20.0,"clashesAfter":0.0,"blocksBefore":80,"blocksAfter":40,"waitBeforeMin":90.0,"waitAfterMin":18.0,"effectiveHearingsBefore":100.0,"effectiveHearingsAfter":145.0,"pulledStandbyCnr":"ODGJ020001882026","sourceMode":"LIVE_ENGINE","waves":[],"overflowCases":[]}
                        """, MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://localhost:8000/redact"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.language").value("or"))
                .andRespond(withSuccess("""
                        {"sealedCover":true,"egressBytes":0,"egressBlocked":true,"entitiesMaskedCount":1,"maskedEntities":[{"entityType":"ODISHA_SCHOOL_KINSHIP","replacementToken":"[SCHOOL_REDACTED]"}],"redactedSummary":"Protected summary"}
                        """, MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://localhost:8000/transcribe"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.language").value("or"))
                .andRespond(withSuccess("""
                        {"audioAnchors":[],"glyphWarnings":[],"transcriptText":"Odia transcript","sourceMode":"SANDBOX_ADAPTER_v2026.12"}
                        """, MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://localhost:8000/solve-waves"))
                .andRespond(withException(new SocketTimeoutException("Read timed out")));

        SidecarSolveResponse solveRes = client.solveWaves(new SidecarSolveRequest(
                "dkt-1", "2026-12-03", 3, 1.1, Map.of("1", 10.0), List.of()));
        assertThat(solveRes.clashesAfter()).isEqualTo(0.0);

        SidecarSolveResponse reoptRes = client.reoptimize(new SidecarReoptimizeRequest(
                "dkt-1", "EARLY_FINISH", "COURT_02", 15, null, List.of(), List.of("ODGJ020001882026"), 3));
        assertThat(reoptRes.pulledStandbyCnr()).isEqualTo("ODGJ020001882026");

        SidecarRedactResponse redactRes = client.redact(new SidecarRedactRequest(
                "Minor student at Saraswati Shishu Mandir", List.of("POCSO"), "or"));
        assertThat(redactRes.sealedCover()).isTrue();
        assertThat(redactRes.egressBytes()).isZero();

        SidecarTranscribeResponse transcribeRes = client.transcribe(new SidecarTranscribeRequest(
                null, null, false, "or"));
        assertThat(transcribeRes.sourceMode()).isEqualTo("SANDBOX_ADAPTER_v2026.12");

        assertThatThrownBy(() -> client.solveWaves(new SidecarSolveRequest(
                "dkt-timeout", "2026-12-03", 3, 1.1, Map.of(), List.of())))
                .isInstanceOf(ResourceAccessException.class);

        server.verify();
    }

    @Test
    void csvWithUtf8BomAndDuplicateCnrIsNormalizedAndDeduplicated() {
        String bomCsv = "\uFEFF" + """
                cnr,court_id,case_type,stage,advocate_id,urgency_tier,est_mins,needs_jail_vc,readiness_status,summons_source,passover_reason,adjournments_used
                ODGJ010077012026,COURT_01,CR_BAIL,BAIL,ADV_01,99,,false,READY,HRMS_E_SUMMONS,,-2
                ODGJ010077012026,COURT_01,CR_BAIL,BAIL,ADV_01,1,,false,READY,HRMS_E_SUMMONS,,0
                """;

        DocketUploadResponse response = cisIngestionService.ingest(
                "bom_dup.csv", bomCsv.getBytes(StandardCharsets.UTF_8), "Ganjam");

        assertThat(response.totalCases()).isEqualTo(1);
        assertThat(response.cases()).hasSize(1);
        assertThat(response.cases().get(0).urgencyTier()).isEqualTo(4);
        assertThat(response.cases().get(0).adjournmentsUsed()).isZero();
        assertThat(caseRecordRepository.findByDocketId(response.docketId())).hasSize(1);
    }

    private static Path resolveFixture(String name) {
        Path direct = Path.of("fixtures", name);
        if (Files.exists(direct)) {
            return direct;
        }
        return Path.of("..", "fixtures", name);
    }
}
