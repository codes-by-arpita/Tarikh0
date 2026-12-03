package in.odisha.nyayatarang;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.odisha.nyayatarang.client.MlSidecarClient;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarRedactRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarRedactResponse;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarReoptimizeRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarSolveRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarSolveResponse;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarTranscribeRequest;
import in.odisha.nyayatarang.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.MaskedEntityDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.WaveSlotDto;
import in.odisha.nyayatarang.domain.entity.AuditLogEntity;
import in.odisha.nyayatarang.repository.AuditLogRepository;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.client.RestClient;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class NyayaTarangPhase1SkeletonTest {

    private static final String SAMPLE_CNR = "ODGJ010004212026";
    private static final String STANDBY_CNR = "ODGJ020001882026";
    private static final String SAMPLE_COURT = "COURT_01";
    private static final String SANDBOX_MODE = "SANDBOX_ADAPTER_v2026.12";
    private static final String FRONTEND_ORIGIN = "http://127.0.0.1:5173";

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerTempSqliteDb(DynamicPropertyRegistry registry) {
        String dbPath = tempDir.resolve("nyayatarang-test.db").toAbsolutePath().toString().replace('\\', '/');
        registry.add("spring.datasource.url",
                () -> "jdbc:sqlite:" + dbPath + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private DataSource dataSource;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @TestConfiguration
    static class Phase1SidecarStubConfig {

        private static WaveSlotDto sampleWaveSlot() {
            return new WaveSlotDto(
                    "s1", SAMPLE_CNR, SAMPLE_COURT, 0, "10:30", "ADV_01", 1, 18,
                    true, true, "SCHEDULED", 0, null);
        }

        @Bean
        @Primary
        MlSidecarClient phase1StubSidecarClient() {
            return new MlSidecarClient(RestClient.builder().baseUrl("http://localhost:8000").build()) {
                @Override
                public SidecarSolveResponse solveWaves(SidecarSolveRequest request) {
                    return new SidecarSolveResponse(
                            400L, 10.0, 0.0, 20, 10, 60.0, 18.0, 100.0, 140.0, null, "LIVE_ENGINE",
                            List.of(sampleWaveSlot()), List.of());
                }

                @Override
                public SidecarSolveResponse reoptimize(SidecarReoptimizeRequest request) {
                    return new SidecarSolveResponse(
                            200L, 10.0, 0.0, 20, 10, 60.0, 15.0, 100.0, 145.0, STANDBY_CNR, SANDBOX_MODE,
                            List.of(sampleWaveSlot()), List.of());
                }

                @Override
                public SidecarRedactResponse redact(SidecarRedactRequest request) {
                    return new SidecarRedactResponse(
                            true, 0L, true, 1,
                            List.of(new MaskedEntityDto("BNS_SEALED", "[REDACTED]")),
                            "Redacted sealed-cover summary");
                }

                @Override
                public SidecarTranscribeResponse transcribe(SidecarTranscribeRequest request) {
                    return new SidecarTranscribeResponse(List.of(), List.of(), "", SANDBOX_MODE);
                }
            };
        }
    }

    @Test
    void sqliteWalModeAndAuditPersistenceWork() throws Exception {
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {
            try (ResultSet walRs = stmt.executeQuery("PRAGMA journal_mode;")) {
                assertThat(walRs.next()).isTrue();
                assertThat(walRs.getString(1)).isEqualToIgnoringCase("wal");
            }
            try (ResultSet fkRs = stmt.executeQuery("PRAGMA foreign_keys;")) {
                assertThat(fkRs.next()).isTrue();
                assertThat(fkRs.getInt(1)).isEqualTo(1);
            }
        }

        String id = "audit-" + UUID.randomUUID();
        AuditLogEntity log = new AuditLogEntity();
        log.setId(id);
        log.setEventType("REDACTION_EGRESS");
        log.setRefId("tkt-phase1-test");
        log.setOutboundBytes(0L);
        log.setEgressBlocked(true);
        log.setPayloadSummary("Phase 1 SQLite persistence smoke check");
        log.setCreatedAt(Instant.now().toString());
        auditLogRepository.save(log);

        assertThat(auditLogRepository.findById(id)).isPresent();
    }

    @Test
    void actuatorHealthReturnsUp() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void docketUploadOptimizeDisruptAndPdfFlowWorks() throws Exception {
        String docketId = uploadSampleDocket();

        postJson("/api/dockets/" + docketId + "/optimize", "{\"vcBoothCap\":3}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clashesAfter").value(0.0));

        postJson("/api/dockets/" + docketId + "/disrupt",
                        "{\"disruptionType\":\"EARLY_FINISH\",\"courtId\":\"COURT_02\",\"deltaMin\":15}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pulledStandbyCnr").isNotEmpty());

        mockMvc.perform(get("/api/dockets/" + docketId + "/pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
    }

    @Test
    void corsAllowsConfiguredFrontendOrigin() throws Exception {
        mockMvc.perform(options("/api/rules/reload")
                        .header("Origin", FRONTEND_ORIGIN)
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", FRONTEND_ORIGIN));
    }

    @Test
    void sealedCoverBnsOffenceBlocksEgress() throws Exception {
        postJson("/api/intake/evaluate",
                        "{\"channel\":\"IVR\",\"text\":\"Case under BNS 68 from Kendrapara\",\"offenceFlags\":[null]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sealedCover").value(true))
                .andExpect(jsonPath("$.egressBytes").value(0));
    }

    @Test
    void invalidIvrDtmfRepromptsWithGather() throws Exception {
        mockMvc.perform(post("/api/ivr/dtmf")
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("CallSid", "CA12345")
                        .param("Digits", "9"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_XML))
                .andExpect(content().string(containsString("<Gather")));
    }

    @Test
    void pdfValidationRejectsMissingInputAndSanitizesTraversalPath() throws Exception {
        mockMvc.perform(multipart("/api/moharir/validate-pdf"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(multipart("/api/moharir/validate-pdf").param("filename", "../../evil\\Case#42.pdf"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.filename").value("Case#42.pdf"));
    }

    @Test
    void invalidCheckinRequestReturnsBadRequest() throws Exception {
        postJson("/api/moharir/checkin",
                        "{\"clerkWelfareId\":\"\",\"cnrList\":[],\"clientRequestId\":\"\"}")
                .andExpect(status().isBadRequest());
    }

    private String uploadSampleDocket() throws Exception {
        byte[] csvBytes = ("cnr,court_id\n" + SAMPLE_CNR + "," + SAMPLE_COURT + "\n")
                .getBytes(StandardCharsets.UTF_8);
        MockMultipartFile csv = new MockMultipartFile(
                "file", "odisha_complex_300_cases.csv", "text/csv", csvBytes);

        MvcResult uploadRes = mockMvc.perform(multipart("/api/dockets/upload").file(csv))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCases").value(1))
                .andExpect(jsonPath("$.sourceMode").value(SANDBOX_MODE))
                .andReturn();
        return objectMapper.readTree(uploadRes.getResponse().getContentAsString())
                .get("docketId")
                .asText();
    }

    private ResultActions postJson(String path, String jsonBody) throws Exception {
        return mockMvc.perform(post(path)
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody));
    }
}
