package in.odisha.tarikh0.domain.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import java.util.Map;

/**
 * Immutable Java Record DTOs strictly matching /contracts/*.schema.json.
 */
public final class ContractsDto {

    private ContractsDto() {}

    public record CaseRecordDto(
            String cnr,
            String courtId,
            String caseType,
            String stage,
            String advocateId,
            int urgencyTier,
            int estMins,
            boolean needsJailVc,
            String readinessStatus,
            String summonsSource,
            String passoverReason,
            int adjournmentsUsed,
            List<String> advocateIds,
            Integer filingYear,
            List<String> partyFlags,
            boolean notifiedLocked,
            Integer notifiedWave) {
        public CaseRecordDto(
                String cnr,
                String courtId,
                String caseType,
                String stage,
                String advocateId,
                int urgencyTier,
                int estMins,
                boolean needsJailVc,
                String readinessStatus,
                String summonsSource,
                String passoverReason,
                int adjournmentsUsed) {
            this(
                    cnr,
                    courtId,
                    caseType,
                    stage,
                    advocateId,
                    urgencyTier,
                    estMins,
                    needsJailVc,
                    readinessStatus,
                    summonsSource,
                    passoverReason,
                    adjournmentsUsed,
                    advocateId != null && !advocateId.isBlank() ? List.of(advocateId) : List.of(),
                    2026,
                    List.of(),
                    false,
                    null);
        }
    }

    public record DocketEnrichItem(
            @NotBlank String cnr,
            String readinessStatus,
            String summonsSource,
            String passoverReason,
            Boolean needsJailVc,
            Boolean notifiedLocked,
            Integer notifiedWave,
            Boolean inCustody) {}

    public record DocketEnrichRequest(
            @NotEmpty List<DocketEnrichItem> items) {}

    public record DocketUploadResponse(
            String docketId,
            String scheduleDate,
            String districtName,
            String sourceFilename,
            int totalCases,
            int readyCount,
            int passoverCount,
            String sourceMode,
            List<CaseRecordDto> cases) {}

    public record OptimizeRequest(
            Map<String, Double> tierWeights,
            Integer vcBoothCap,
            Double waveBuffer) {}

    public record DisruptionRequest(
            @NotBlank String disruptionType,
            @NotBlank String courtId,
            int deltaMin,
            String affectedCnr) {}

    public record WaveSlotDto(
            String slotId,
            String cnr,
            String courtId,
            int waveIndex,
            String waveLabel,
            String advocateId,
            int urgencyTier,
            int estMins,
            boolean needsJailVc,
            boolean notifiedLocked,
            String status,
            int adjournmentsUsed,
            String judgePrivateAdjournmentPrompt,
            String scheduleReason,
            List<String> advocateIds,
            Integer filingYear,
            String stage) {
        public WaveSlotDto(
                String slotId,
                String cnr,
                String courtId,
                int waveIndex,
                String waveLabel,
                String advocateId,
                int urgencyTier,
                int estMins,
                boolean needsJailVc,
                boolean notifiedLocked,
                String status,
                int adjournmentsUsed,
                String judgePrivateAdjournmentPrompt,
                String scheduleReason,
                List<String> advocateIds) {
            this(
                    slotId,
                    cnr,
                    courtId,
                    waveIndex,
                    waveLabel,
                    advocateId,
                    urgencyTier,
                    estMins,
                    needsJailVc,
                    notifiedLocked,
                    status,
                    adjournmentsUsed,
                    judgePrivateAdjournmentPrompt,
                    scheduleReason,
                    advocateIds,
                    2026,
                    "Hearing");
        }

        public WaveSlotDto(
                String slotId,
                String cnr,
                String courtId,
                int waveIndex,
                String waveLabel,
                String advocateId,
                int urgencyTier,
                int estMins,
                boolean needsJailVc,
                boolean notifiedLocked,
                String status,
                int adjournmentsUsed,
                String judgePrivateAdjournmentPrompt) {
            this(
                    slotId,
                    cnr,
                    courtId,
                    waveIndex,
                    waveLabel,
                    advocateId,
                    urgencyTier,
                    estMins,
                    needsJailVc,
                    notifiedLocked,
                    status,
                    adjournmentsUsed,
                    judgePrivateAdjournmentPrompt,
                    null,
                    advocateId != null && !advocateId.isBlank() ? List.of(advocateId) : List.of(),
                    2026,
                    "Hearing");
        }
    }

    public record WaveScheduleResponse(
            String docketId,
            String scheduleDate,
            long solveTimeMs,
            double clashesBefore,
            double clashesAfter,
            int blocksBefore,
            int blocksAfter,
            double waitBeforeMin,
            double waitAfterMin,
            double effectiveHearingsBefore,
            double effectiveHearingsAfter,
            int vcBoothCap,
            String pulledStandbyCnr,
            String sourceMode,
            String pdfUrl,
            List<WaveSlotDto> waves,
            List<String> overflowCases) {}

    public record MaskedEntityDto(String entityType, String replacementToken) {}

    public record AudioAnchorDto(
            double startSec,
            double endSec,
            String speaker,
            String transcriptText,
            String audioUrl) {}

    public record GlyphWarningDto(String token, String reason, String disclaimer) {}

    public record GateResultDto(
            String ruleId,
            String gateName,
            String status,
            String message,
            String nextStep,
            List<String> citations) {}

    public record IntakeEvaluationRequest(
            String channel,
            String language,
            String text,
            Integer age,
            Long annualIncome,
            Boolean inCustody,
            String firDate,
            String offenceStart,
            String offenceEnd,
            Integer pendingCasesCount,
            Boolean deathOrLifePenalty,
            Integer maxPunishmentYears,
            Long claimAmount,
            String disputeType,
            Boolean plaConsentLogged,
            List<String> offenceFlags) {}

    public record IntakeEvaluationResponse(
            String ticketId,
            String channel,
            boolean sealedCover,
            long egressBytes,
            boolean egressBlocked,
            int entitiesMaskedCount,
            List<MaskedEntityDto> maskedEntities,
            String redactedSummary,
            List<AudioAnchorDto> audioAnchors,
            List<GlyphWarningDto> glyphWarnings,
            List<GateResultDto> gateResults,
            boolean ttlExpired,
            String ruleBundleHash,
            String lsmsPacketUrl,
            String sourceMode) {}

    public record RuleReloadResponse(
            boolean validSignature,
            String bundleHash,
            String lastVerified,
            boolean ttlExpired,
            long daysSinceVerification) {}

    public record CheckinRequest(
            @NotBlank String clerkWelfareId,
            @NotEmpty List<@NotBlank String> cnrList,
            boolean partyPresent,
            boolean witnessPresent,
            @NotBlank String clientRequestId) {}

    public record CheckinResponse(
            int checkedInCount,
            List<String> standbyEligibleCnrs) {}

    public record DefectDto(
            String code,
            String severity,
            Integer pageNumber,
            String message,
            String ruleRef) {}

    public record DefectReportResponse(
            String filename,
            boolean passed,
            int pageCount,
            String checkedAt,
            String sourceMode,
            List<DefectDto> defects) {}

    public record IvrTriggerRequest(
            @NotBlank String phoneNumber,
            @NotBlank String cnr,
            @NotBlank String language,
            @NotBlank String waveLabel) {}

    public record IvrTriggerResponse(
            String callSid,
            String status,
            String audioClipUrl) {}

    public record IvrStatusResponse(
            String callSid,
            String dtmfDigit,
            String readinessStatus,
            String updatedAt) {}
}
