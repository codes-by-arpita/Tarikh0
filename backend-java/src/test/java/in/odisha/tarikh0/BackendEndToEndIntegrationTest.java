package in.odisha.tarikh0;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.anyOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.odisha.tarikh0.client.MlSidecarClient;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarRedactRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarRedactResponse;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarReoptimizeRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarSolveRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarSolveResponse;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.AudioAnchorDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.GlyphWarningDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.MaskedEntityDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.WaveSlotDto;
import in.odisha.tarikh0.domain.entity.AuditLogEntity;
import in.odisha.tarikh0.domain.entity.CaseRecordEntity;
import in.odisha.tarikh0.repository.AuditLogRepository;
import in.odisha.tarikh0.repository.CaseRecordRepository;
import in.odisha.tarikh0.repository.DocketRepository;
import in.odisha.tarikh0.repository.IntakeTicketRepository;
import in.odisha.tarikh0.repository.MoharirCheckinRepository;
import in.odisha.tarikh0.repository.WaveSlotRepository;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class BackendEndToEndIntegrationTest {

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerTempSqliteDb(DynamicPropertyRegistry registry) {
        String dbPath = tempDir.resolve("tarikh0-e2e-test.db").toAbsolutePath().toString().replace('\\', '/');
        registry.add("spring.datasource.url",
                () -> "jdbc:sqlite:" + dbPath + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocketRepository docketRepository;

    @Autowired
    private CaseRecordRepository caseRecordRepository;

    @Autowired
    private WaveSlotRepository waveSlotRepository;

    @Autowired
    private MoharirCheckinRepository moharirCheckinRepository;

    @Autowired
    private IntakeTicketRepository intakeTicketRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private StubMlSidecarClient sidecarStub;

    @TestConfiguration
    static class StubSidecarConfig {
        @Bean
        @Primary
        StubMlSidecarClient stubMlSidecarClient() {
            return new StubMlSidecarClient();
        }
    }

    static class StubMlSidecarClient extends MlSidecarClient {
        Function<SidecarSolveRequest, SidecarSolveResponse> solveHandler = req -> null;
        Function<SidecarReoptimizeRequest, SidecarSolveResponse> reoptHandler = req -> null;
        Function<SidecarRedactRequest, SidecarRedactResponse> redactHandler = req -> null;
        Function<SidecarTranscribeRequest, SidecarTranscribeResponse> transcribeHandler = req -> null;
        final AtomicInteger redactCalls = new AtomicInteger();
        final AtomicInteger transcribeCalls = new AtomicInteger();

        StubMlSidecarClient() {
            super(RestClient.builder().baseUrl("http://localhost:8000").build());
        }

        void resetCounters() {
            redactCalls.set(0);
            transcribeCalls.set(0);
        }

        @Override
        public SidecarSolveResponse solveWaves(SidecarSolveRequest request) {
            return solveHandler.apply(request);
        }

        @Override
        public SidecarSolveResponse reoptimize(SidecarReoptimizeRequest request) {
            return reoptHandler.apply(request);
        }

        @Override
        public SidecarRedactResponse redact(SidecarRedactRequest request) {
            redactCalls.incrementAndGet();
            return redactHandler.apply(request);
        }

        @Override
        public SidecarTranscribeResponse transcribe(SidecarTranscribeRequest request) {
            transcribeCalls.incrementAndGet();
            return transcribeHandler.apply(request);
        }
    }

    @BeforeEach
    void resetSidecar() {
        sidecarStub.resetCounters();
    }

    @Test
    void fullDocketOptimizeCheckinDisruptPdfAndIvrFlow() throws Exception {
        String csv = """
                cnr,court_id,case_type,stage,advocate_id,urgency_tier,est_mins,needs_jail_vc,readiness_status,summons_source,passover_reason,adjournments_used
                ODGJ010004212026,COURT_01,CR_BAIL,BAIL,ADV_01,1,18,true,READY,HRMS_E_SUMMONS,,2
                ODGJ010004222026,COURT_01,MACT,EVIDENCE,ADV_02,2,32,false,READY,NSTEP_DELIVERED,,3
                ODGJ020001882026,COURT_02,CR_TRIAL,APPEARANCE,ADV_03,3,6,false,READY,HRMS_E_SUMMONS,,0
                """;
        MockMultipartFile file = new MockMultipartFile("file", "ganjam_docket.csv", "text/csv", csv.getBytes());

        MvcResult uploadRes = mockMvc.perform(multipart("/api/dockets/upload")
                        .file(file)
                        .param("districtName", "Ganjam"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCases").value(3))
                .andExpect(jsonPath("$.sourceMode").value("SANDBOX_ADAPTER_v2026.12"))
                .andReturn();

        String docketId = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get("docketId").asText();
        assertThat(docketRepository.findById(docketId)).isPresent();

        sidecarStub.solveHandler = req -> new SidecarSolveResponse(
                420L, 14.0, 0.0, 35, 16, 95.0, 21.0, 100.0, 140.0, null, "LIVE_ENGINE",
                List.of(
                        new WaveSlotDto("s-1", "ODGJ010004212026", "COURT_01", 0, "10:30", "ADV_01", 1, 18, true, false, "SCHEDULED", 2, null),
                        new WaveSlotDto("s-2", "ODGJ010004222026", "COURT_01", 1, "11:30", "ADV_02", 2, 32, false, true, "SCHEDULED", 3, null)),
                List.of("ODGJ020001882026"));

        mockMvc.perform(post("/api/dockets/" + docketId + "/optimize")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vcBoothCap\":3}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clashesAfter").value(0.0))
                .andExpect(jsonPath("$.waves[0].judgePrivateAdjournmentPrompt").value(containsString("BNSS Sec 346(2)")))
                .andExpect(jsonPath("$.waves[1].judgePrivateAdjournmentPrompt").value(containsString("CPC Order XVII Rule 1")));

        assertThat(waveSlotRepository.findByDocketIdOrderByWaveIndexAsc(docketId)).hasSize(2);
        assertThat(docketRepository.findById(docketId).orElseThrow().getMetricsJson()).isNotBlank();

        // Idempotent Moharir check-in
        String checkinBody = """
                {"clerkWelfareId":"CLK_01","cnrList":["ODGJ020001882026"],"partyPresent":true,"witnessPresent":true,"clientRequestId":"req-idem-001"}
                """;
        mockMvc.perform(post("/api/moharir/checkin").contentType(MediaType.APPLICATION_JSON).content(checkinBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkedInCount").value(1))
                .andExpect(jsonPath("$.standbyEligibleCnrs[0]").value("ODGJ020001882026"));

        mockMvc.perform(post("/api/moharir/checkin").contentType(MediaType.APPLICATION_JSON).content(checkinBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkedInCount").value(1));
        assertThat(moharirCheckinRepository.count()).isEqualTo(1);

        // Disrupt: keep locked wave at waveIndex=1 and pull standby ODGJ020001882026
        sidecarStub.reoptHandler = req -> new SidecarSolveResponse(
                210L, 14.0, 0.0, 35, 15, 95.0, 19.0, 100.0, 148.0, "ODGJ020001882026", "LIVE_ENGINE",
                List.of(
                        new WaveSlotDto("s-1", "ODGJ010004212026", "COURT_01", 0, "10:30", "ADV_01", 1, 18, true, false, "COMPLETED", 2, null),
                        new WaveSlotDto("s-3", "ODGJ020001882026", "COURT_01", 0, "10:30", "ADV_03", 3, 6, false, false, "PULLED_STANDBY", 0, null),
                        new WaveSlotDto("s-2", "ODGJ010004222026", "COURT_01", 1, "11:30", "ADV_02", 2, 32, false, true, "SCHEDULED", 3, null)),
                List.of());

        mockMvc.perform(post("/api/dockets/" + docketId + "/disrupt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disruptionType\":\"EARLY_FINISH\",\"courtId\":\"COURT_01\",\"deltaMin\":15,\"affectedCnr\":\"ODGJ010004212026\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pulledStandbyCnr").value("ODGJ020001882026"));

        assertThat(auditLogRepository.findByEventTypeAndRefId("DISRUPTION", docketId)).isNotEmpty();

        // Rural wave lock violation must fail closed (422)
        sidecarStub.reoptHandler = req -> new SidecarSolveResponse(
                180L, 14.0, 0.0, 35, 15, 95.0, 19.0, 100.0, 148.0, null, "LIVE_ENGINE",
                List.of(
                        new WaveSlotDto("s-2", "ODGJ010004222026", "COURT_01", 0, "10:30", "ADV_02", 2, 32, false, true, "SCHEDULED", 3, null)),
                List.of());

        mockMvc.perform(post("/api/dockets/" + docketId + "/disrupt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disruptionType\":\"EARLY_FINISH\",\"courtId\":\"COURT_01\",\"deltaMin\":15}"))
                .andExpect(status().isUnprocessableEntity());

        // Export Wave PDF
        byte[] pdfBytes = mockMvc.perform(get("/api/dockets/" + docketId + "/pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn().getResponse().getContentAsByteArray();

        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            String pdfText = new PDFTextStripper().getText(doc);
            assertThat(pdfText).contains("ODGJ010004212026");
            assertThat(pdfText).contains("ODGJ020001882026");
        }

        // Live Odia IVR trigger + DTMF update
        MvcResult ivrRes = mockMvc.perform(post("/api/ivr/trigger")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phoneNumber\":\"+919437000001\",\"cnr\":\"ODGJ010004222026\",\"language\":\"or\",\"waveLabel\":\"11:30\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value(anyOf(is("QUEUED"), is("QUEUED_SANDBOX"))))
                .andReturn();

        String callSid = objectMapper.readTree(ivrRes.getResponse().getContentAsString()).get("callSid").asText();

        mockMvc.perform(post("/api/ivr/dtmf")
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("CallSid", callSid)
                        .param("Digits", "1"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_XML))
                .andExpect(content().string(containsString("confirmed")));

        CaseRecordEntity updatedCase = caseRecordRepository.findById("ODGJ010004222026").orElseThrow();
        assertThat(updatedCase.getReadinessStatus()).isEqualTo("IVR_CONFIRMED");
        assertThat(auditLogRepository.findByEventTypeAndRefId("IVR_DTMF", callSid)).isNotEmpty();

        mockMvc.perform(get("/api/ivr/" + callSid))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.readinessStatus").value("IVR_CONFIRMED"));
    }

    @Test
    void pocsoIntakeCallsRedactFirstNeverCallsTranscribeAndLogsZeroByteAudit() throws Exception {
        sidecarStub.redactHandler = req -> new SidecarRedactResponse(
                true, 0L, true, 1,
                List.of(new MaskedEntityDto("ODISHA_SCHOOL_KINSHIP", "[SCHOOL_REDACTED]")),
                "Protected POCSO intake summary for [SCHOOL_REDACTED].");

        MvcResult res = mockMvc.perform(post("/api/intake/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "channel":"FRONT_OFFICE",
                                  "language":"or",
                                  "text":"Minor student at Saraswati Shishu Mandir seeking POCSO legal aid",
                                  "age":15,
                                  "annualIncome":120000,
                                  "inCustody":false,
                                  "offenceFlags":["POCSO"]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sealedCover").value(true))
                .andExpect(jsonPath("$.egressBytes").value(0))
                .andExpect(jsonPath("$.egressBlocked").value(true))
                .andExpect(jsonPath("$.redactedSummary").value(containsString("[SCHOOL_REDACTED]")))
                .andReturn();

        assertThat(sidecarStub.redactCalls.get()).isEqualTo(1);
        assertThat(sidecarStub.transcribeCalls.get()).isZero();

        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        String ticketId = json.get("ticketId").asText();

        assertThat(intakeTicketRepository.findById(ticketId)).isPresent();
        List<AuditLogEntity> audits = auditLogRepository.findByEventTypeAndRefId("POCSO_EGRESS_BLOCKED", ticketId);
        assertThat(audits).hasSize(1);
        assertThat(audits.get(0).getOutboundBytes()).isZero();
        assertThat(audits.get(0).isEgressBlocked()).isTrue();

        mockMvc.perform(get("/api/intake/" + ticketId + "/lsms"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targetPortal").value("scourtapp.nic.in/lsams"))
                .andExpect(jsonPath("$.sourceMode").value("SANDBOX_ADAPTER_v2026.12"))
                .andExpect(jsonPath("$.maxPdfSizeMb").value(10));
    }

    @Test
    void nonSealedIntakeCallsTranscribeAndPersistsTicket() throws Exception {
        sidecarStub.redactHandler = req -> new SidecarRedactResponse(
                false, 42L, false, 0, List.of(), "Electricity billing dispute with TPCODL.");
        sidecarStub.transcribeHandler = req -> new SidecarTranscribeResponse(
                List.of(new AudioAnchorDto(0.0, 4.5, "APPLICANT", "TPCODL bill dispute", "/audio/sample.wav#t=0,4.5")),
                List.of(new GlyphWarningDto("ଥୁ/ଥ", "Sample glyph warning", "Working Triage Aid Only")),
                "TPCODL bill dispute",
                "SANDBOX_ADAPTER_v2026.12");

        MvcResult res = mockMvc.perform(post("/api/intake/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "channel":"ESEWA",
                                  "language":"or",
                                  "text":"Electricity billing dispute with TPCODL",
                                  "age":45,
                                  "annualIncome":250000,
                                  "inCustody":false,
                                  "claimAmount":420000,
                                  "disputeType":"ELECTRICITY",
                                  "plaConsentLogged":false,
                                  "offenceFlags":[]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sealedCover").value(false))
                .andExpect(jsonPath("$.audioAnchors[0].speaker").value("APPLICANT"))
                .andReturn();

        assertThat(sidecarStub.redactCalls.get()).isEqualTo(1);
        assertThat(sidecarStub.transcribeCalls.get()).isEqualTo(1);

        String ticketId = objectMapper.readTree(res.getResponse().getContentAsString()).get("ticketId").asText();
        assertThat(intakeTicketRepository.findById(ticketId)).isPresent();
    }

    @Test
    void emptyPdfUploadSidecarUpstreamErrorAndInvalidIvrDigitAreHandledCleanly() throws Exception {
        MockMultipartFile emptyPdf = new MockMultipartFile(
                "file", "clean_petition.pdf", "application/pdf", new byte[0]);
        mockMvc.perform(multipart("/api/moharir/validate-pdf").file(emptyPdf))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Malformed Request or File"));

        sidecarStub.redactHandler = req -> {
            throw new RestClientResponseException(
                    "Internal Server Error", 500, "Server Error", null, null, null);
        };
        mockMvc.perform(post("/api/intake/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"channel\":\"FRONT_OFFICE\",\"language\":\"or\",\"text\":\"Test\"}"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.title").value("Sidecar Upstream Error"));

        mockMvc.perform(post("/api/ivr/dtmf")
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("CallSid", "   ")
                        .param("Digits", "9"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_XML))
                .andExpect(content().string(containsString("<Gather")));

        mockMvc.perform(get("/api/ivr/{callSid}", " "))
                .andExpect(status().isBadRequest());
    }
}
