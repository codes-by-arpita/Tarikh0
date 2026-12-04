package in.odisha.tarikh0.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.odisha.tarikh0.client.MlSidecarClient;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarRedactRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarRedactResponse;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.AudioAnchorDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.GateResultDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.GlyphWarningDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.IntakeEvaluationRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.IntakeEvaluationResponse;
import in.odisha.tarikh0.domain.entity.IntakeTicketEntity;
import in.odisha.tarikh0.pdf.NalsaLsmsPacketBuilder;
import in.odisha.tarikh0.repository.IntakeTicketRepository;
import in.odisha.tarikh0.rules.RuleBundle;
import in.odisha.tarikh0.rules.SignedYamlRuleLoader;
import in.odisha.tarikh0.rules.StatutoryRuleEngine;
import in.odisha.tarikh0.rules.StatutoryRuleEngine.EvaluationOutcome;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Fail-closed intake orchestration:
 * 1) /redact FIRST, 2) 0-byte POCSO egress block (never call /transcribe when sealedCover=true),
 * 3) deterministic 5-gate YAML statutory evaluation, 4) SQLite persistence & LSMS packet build.
 */
@Service
public class IntakeOrchestrationService {

    private static final Logger log = LoggerFactory.getLogger(IntakeOrchestrationService.class);

    private static final Pattern SEALED_COVER_PATTERN = Pattern.compile(
            "\\b(POCSO|JJ\\s*ACT|MATRIMONIAL|BNS\\s*(?:SEC\\.?\\s*)?(?:6[4-9]|7[0-9]))\\b",
            Pattern.CASE_INSENSITIVE);

    private final MlSidecarClient mlSidecarClient;
    private final StatutoryRuleEngine statutoryRuleEngine;
    private final SignedYamlRuleLoader ruleLoader;
    private final IntakeTicketRepository intakeTicketRepository;
    private final AuditTrailService auditTrailService;
    private final NalsaLsmsPacketBuilder lsmsPacketBuilder;
    private final ObjectMapper objectMapper;

    public IntakeOrchestrationService(
            MlSidecarClient mlSidecarClient,
            StatutoryRuleEngine statutoryRuleEngine,
            SignedYamlRuleLoader ruleLoader,
            IntakeTicketRepository intakeTicketRepository,
            AuditTrailService auditTrailService,
            NalsaLsmsPacketBuilder lsmsPacketBuilder,
            ObjectMapper objectMapper) {
        this.mlSidecarClient = mlSidecarClient;
        this.statutoryRuleEngine = statutoryRuleEngine;
        this.ruleLoader = ruleLoader;
        this.intakeTicketRepository = intakeTicketRepository;
        this.auditTrailService = auditTrailService;
        this.lsmsPacketBuilder = lsmsPacketBuilder;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public IntakeEvaluationResponse evaluate(IntakeEvaluationRequest request) {
        String ticketId = "tkt-" + UUID.randomUUID().toString().substring(0, 8);
        String channel = (request != null && request.channel() != null && !request.channel().isBlank())
                ? request.channel()
                : "FRONT_OFFICE";
        String language = (request != null && request.language() != null && !request.language().isBlank())
                ? request.language()
                : "or";
        String rawText = (request != null && request.text() != null) ? request.text() : "";
        List<String> flags = (request != null && request.offenceFlags() != null)
                ? request.offenceFlags().stream().filter(Objects::nonNull).toList()
                : List.of();

        // Step 1: Fail-closed /redact FIRST
        SidecarRedactResponse redactRes = mlSidecarClient.redact(new SidecarRedactRequest(rawText, flags, language));
        if (redactRes == null) {
            throw new IllegalStateException("ML sidecar /redact returned an empty response.");
        }

        boolean localSealedMatch = matchesLocalSealedCover(rawText, flags);
        boolean sealedCover = redactRes.sealedCover() || localSealedMatch;
        long egressBytes = sealedCover ? 0L : redactRes.egressBytes();
        boolean egressBlocked = sealedCover || redactRes.egressBlocked();

        List<AudioAnchorDto> audioAnchors = List.of();
        List<GlyphWarningDto> glyphWarnings = List.of();
        String sourceMode = "LIVE_ENGINE";

        // Step 2: 0-byte POCSO egress invariant -> NEVER call /transcribe when sealedCover == true
        if (sealedCover) {
            auditTrailService.record(
                    "pocso",
                    "POCSO_EGRESS_BLOCKED",
                    ticketId,
                    0L,
                    true,
                    "channel=" + channel + ",entitiesMasked=" + redactRes.entitiesMaskedCount());
        } else {
            SidecarTranscribeResponse transcribeRes = mlSidecarClient.transcribe(
                    new SidecarTranscribeRequest(null, redactRes.redactedSummary(), false, language));
            if (transcribeRes != null) {
                audioAnchors = transcribeRes.audioAnchors() != null ? transcribeRes.audioAnchors() : List.of();
                glyphWarnings = transcribeRes.glyphWarnings() != null ? transcribeRes.glyphWarnings() : List.of();
                if (transcribeRes.sourceMode() != null) {
                    sourceMode = transcribeRes.sourceMode();
                }
            }
        }

        // Step 3: Deterministic 5-gate evaluation & persistence
        RuleBundle bundle = ruleLoader.getActiveBundle();
        EvaluationOutcome outcome = statutoryRuleEngine.evaluate(request, LocalDate.now(), List.of(), null);
        String lsmsPath = "/api/intake/" + ticketId + "/lsms/pdf";
        persistIntakeTicket(ticketId, channel, sealedCover, outcome, audioAnchors, request, bundle, lsmsPath);

        return new IntakeEvaluationResponse(
                ticketId,
                channel,
                sealedCover,
                egressBytes,
                egressBlocked,
                redactRes.entitiesMaskedCount(),
                redactRes.maskedEntities() != null ? redactRes.maskedEntities() : List.of(),
                redactRes.redactedSummary() != null ? redactRes.redactedSummary() : "",
                audioAnchors,
                glyphWarnings,
                outcome.gateResults(),
                outcome.ttlExpired(),
                bundle.bundleHash(),
                lsmsPath,
                sourceMode);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getLsmsPacket(String ticketId) {
        IntakeEvaluationResponse response = buildLsmsEvaluationResponse(ticketId);
        byte[] pdfBytes = lsmsPacketBuilder.buildPacketPdf(response);
        return lsmsPacketBuilder.buildPacketMetadata(response, pdfBytes.length);
    }

    @Transactional(readOnly = true)
    public byte[] getLsmsPacketPdf(String ticketId) {
        IntakeEvaluationResponse response = buildLsmsEvaluationResponse(ticketId);
        return lsmsPacketBuilder.buildPacketPdf(response);
    }

    private IntakeEvaluationResponse buildLsmsEvaluationResponse(String ticketId) {
        if (ticketId == null || ticketId.isBlank()) {
            throw new IllegalArgumentException("ticketId must not be blank.");
        }
        IntakeTicketEntity entity = intakeTicketRepository.findById(ticketId)
                .orElseThrow(() -> new NoSuchElementException("Intake ticket not found: " + ticketId));

        List<GateResultDto> gates = readJsonList(entity.getGatesJson(), new TypeReference<>() {});
        List<AudioAnchorDto> anchors = readJsonList(entity.getAudioAnchorsJson(), new TypeReference<>() {});
        boolean ttlExpired = gates.stream()
                .anyMatch(g -> ("SYS_TTL_GROUNDING".equals(g.ruleId())
                        || "GATE_5_SYS_TTL_GROUNDING".equals(g.ruleId()))
                        && ("STALENESS_WARNING_ACTIVE".equalsIgnoreCase(g.status())
                        || "FAIL".equalsIgnoreCase(g.status())));

        return new IntakeEvaluationResponse(
                entity.getTicketId(),
                entity.getChannel(),
                entity.isSealedCover(),
                0L,
                entity.isSealedCover(),
                0,
                List.of(),
                entity.isSealedCover() ? "Sealed-cover redacted intake packet." : "Legal aid intake packet.",
                anchors,
                List.of(),
                gates,
                ttlExpired,
                entity.getRuleBundleHash(),
                entity.getLsmsPacketPath(),
                entity.isSealedCover() ? "ZERO_EGRESS_LOCAL" : "LIVE_ENGINE");
    }

    private void persistIntakeTicket(
            String ticketId,
            String channel,
            boolean sealedCover,
            EvaluationOutcome outcome,
            List<AudioAnchorDto> audioAnchors,
            IntakeEvaluationRequest request,
            RuleBundle bundle,
            String lsmsPath) {
        String eligibilityStatus = outcome.gateResults().isEmpty()
                ? "SCRUTINY_COMMITTEE_REVIEW_REQUIRED"
                : outcome.gateResults().get(0).status();
        boolean plaConsent = request != null && Boolean.TRUE.equals(request.plaConsentLogged());
        String now = Instant.now().toString();

        IntakeTicketEntity entity = new IntakeTicketEntity();
        entity.setTicketId(ticketId);
        entity.setChannel(channel);
        entity.setSealedCover(sealedCover);
        entity.setEligibilityStatus(eligibilityStatus);
        entity.setGatesJson(writeJson(outcome.gateResults()));
        entity.setAudioAnchorsJson(writeJson(audioAnchors));
        entity.setPlaConsentLogged(plaConsent);
        entity.setPlaConsentAt(plaConsent ? now : null);
        entity.setRuleBundleHash(bundle.bundleHash());
        entity.setLsmsPacketPath(lsmsPath);
        entity.setCreatedAt(now);
        intakeTicketRepository.save(entity);
    }

    private static boolean matchesLocalSealedCover(String rawText, List<String> flags) {
        if (!rawText.isEmpty() && SEALED_COVER_PATTERN.matcher(rawText).find()) {
            return true;
        }
        return flags.stream().anyMatch(f -> SEALED_COVER_PATTERN.matcher(f).find());
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize intake JSON", ex);
        }
    }

    private <T> List<T> readJsonList(String json, TypeReference<List<T>> typeRef) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (JsonProcessingException ex) {
            log.warn("Failed to parse persisted intake JSON list; returning empty list.", ex);
            return List.of();
        }
    }
}
