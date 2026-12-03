package in.odisha.nyayatarang.client;

import in.odisha.nyayatarang.domain.dto.ContractsDto.AudioAnchorDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.GlyphWarningDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.MaskedEntityDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.WaveSlotDto;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Typed HTTP RestClient bridge to the local Python FastAPI sidecar (:8000),
 * strictly matching /contracts/sidecar_internal.schema.json.
 */
@Component
public class MlSidecarClient {

    private final RestClient restClient;

    public MlSidecarClient(RestClient mlSidecarRestClient) {
        this.restClient = mlSidecarRestClient;
    }

    public record SidecarSolveRequest(
            String docketId,
            String scheduleDate,
            int vcBoothCap,
            double waveBuffer,
            Map<String, Double> tierWeights,
            List<CaseRecordDto> cases) {}

    public record SidecarReoptimizeRequest(
            String docketId,
            String disruptionType,
            String courtId,
            int deltaMin,
            String affectedCnr,
            List<WaveSlotDto> currentWaves,
            List<String> standbyPoolCnrs,
            int vcBoothCap) {}

    public record SidecarSolveResponse(
            long solveTimeMs,
            double clashesBefore,
            double clashesAfter,
            int blocksBefore,
            int blocksAfter,
            double waitBeforeMin,
            double waitAfterMin,
            double effectiveHearingsBefore,
            double effectiveHearingsAfter,
            String pulledStandbyCnr,
            String sourceMode,
            List<WaveSlotDto> waves,
            List<String> overflowCases) {}

    public record SidecarRedactRequest(
            String text,
            List<String> offenceFlags,
            String language) {}

    public record SidecarRedactResponse(
            boolean sealedCover,
            long egressBytes,
            boolean egressBlocked,
            int entitiesMaskedCount,
            List<MaskedEntityDto> maskedEntities,
            String redactedSummary) {}

    public record SidecarTranscribeRequest(
            String audioPath,
            String ocrText,
            boolean sealedCover,
            String language) {}

    public record SidecarTranscribeResponse(
            List<AudioAnchorDto> audioAnchors,
            List<GlyphWarningDto> glyphWarnings,
            String transcriptText,
            String sourceMode) {}

    public SidecarSolveResponse solveWaves(SidecarSolveRequest request) {
        Objects.requireNonNull(request, "SidecarSolveRequest must not be null");
        return restClient.post()
                .uri("/solve-waves")
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()
                .body(SidecarSolveResponse.class);
    }

    public SidecarSolveResponse reoptimize(SidecarReoptimizeRequest request) {
        Objects.requireNonNull(request, "SidecarReoptimizeRequest must not be null");
        return restClient.post()
                .uri("/reoptimize")
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()
                .body(SidecarSolveResponse.class);
    }

    public SidecarRedactResponse redact(SidecarRedactRequest request) {
        Objects.requireNonNull(request, "SidecarRedactRequest must not be null");
        return restClient.post()
                .uri("/redact")
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()
                .body(SidecarRedactResponse.class);
    }

    public SidecarTranscribeResponse transcribe(SidecarTranscribeRequest request) {
        Objects.requireNonNull(request, "SidecarTranscribeRequest must not be null");
        return restClient.post()
                .uri("/transcribe")
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()
                .body(SidecarTranscribeResponse.class);
    }
}
