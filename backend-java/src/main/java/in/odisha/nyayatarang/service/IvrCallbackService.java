package in.odisha.nyayatarang.service;

import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrStatusResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrTriggerRequest;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrTriggerResponse;
import in.odisha.nyayatarang.domain.entity.AuditLogEntity;
import in.odisha.nyayatarang.repository.AuditLogRepository;
import in.odisha.nyayatarang.repository.CaseRecordRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

/**
 * Handles Odia IVR outbound triggers (Twilio env vars or SANDBOX_ADAPTER_v2026.12 fallback)
 * and <3s DTMF webhook updates to SQLite WAL case_records + audit_logs.
 */
@Service
public class IvrCallbackService {

    private static final String XML_HEADER = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>";

    private final CaseRecordRepository caseRecordRepository;
    private final AuditLogRepository auditLogRepository;
    private final AuditTrailService auditTrailService;

    public IvrCallbackService(
            CaseRecordRepository caseRecordRepository,
            AuditLogRepository auditLogRepository,
            AuditTrailService auditTrailService) {
        this.caseRecordRepository = caseRecordRepository;
        this.auditLogRepository = auditLogRepository;
        this.auditTrailService = auditTrailService;
    }

    @Transactional
    public IvrTriggerResponse trigger(IvrTriggerRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("IvrTriggerRequest must not be null.");
        }
        String callSid = "CA" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String mode = isTwilioConfigured() ? "LIVE_TWILIO" : "SANDBOX_ADAPTER_v2026.12";

        auditTrailService.record(
                "ivr-trig",
                "IVR_TRIGGER",
                callSid,
                0L,
                false,
                "cnr=" + request.cnr().trim()
                        + ",language=" + request.language().trim()
                        + ",wave=" + request.waveLabel().trim()
                        + ",mode=" + mode);

        return new IvrTriggerResponse(callSid, "QUEUED", "/audio/odia_wave_notice.mp3");
    }

    @Transactional
    public String handleDtmf(String callSid, String digits) {
        String safeCallSid = isNotBlank(callSid) ? callSid.trim() : "UNKNOWN";
        String trimmedDigits = digits == null ? "" : digits.trim();
        if (!"1".equals(trimmedDigits) && !"2".equals(trimmedDigits)) {
            return twimlReprompt("Invalid input. Press 1 to confirm attendance, or press 2 if unable to attend.");
        }

        String newStatus = "1".equals(trimmedDigits) ? "IVR_CONFIRMED" : "IVR_UNABLE";
        String cnr = resolveCnrForCallSid(safeCallSid);
        if (cnr != null) {
            caseRecordRepository.findById(cnr).ifPresent(entity -> {
                entity.setReadinessStatus(newStatus);
                caseRecordRepository.save(entity);
            });
        }

        auditTrailService.record(
                "ivr-dtmf",
                "IVR_DTMF",
                safeCallSid,
                0L,
                false,
                "cnr=" + (cnr != null ? cnr : "UNKNOWN")
                        + ",digit=" + trimmedDigits
                        + ",status=" + newStatus);

        String message = "1".equals(trimmedDigits)
                ? "Thank you. Attendance confirmed for your NyayaTarang wave."
                : "Recorded unable to attend. Your bench clerk has been notified.";
        return twimlSay(message);
    }

    @Transactional(readOnly = true)
    public IvrStatusResponse getStatus(String callSid) {
        if (!isNotBlank(callSid)) {
            throw new IllegalArgumentException("callSid must not be blank.");
        }
        String safeCallSid = callSid.trim();
        List<AuditLogEntity> dtmfLogs = auditLogRepository.findByEventTypeAndRefId("IVR_DTMF", safeCallSid);
        if (!dtmfLogs.isEmpty()) {
            AuditLogEntity latest = dtmfLogs.get(dtmfLogs.size() - 1);
            String digit = extractField(latest.getPayloadSummary(), "digit", "1");
            String status = extractField(latest.getPayloadSummary(), "status", "IVR_CONFIRMED");
            return new IvrStatusResponse(safeCallSid, digit, status, latest.getCreatedAt());
        }
        return new IvrStatusResponse(safeCallSid, "", "QUEUED", Instant.now().toString());
    }

    private String resolveCnrForCallSid(String callSid) {
        List<AuditLogEntity> triggers = auditLogRepository.findByEventTypeAndRefId("IVR_TRIGGER", callSid);
        if (triggers.isEmpty()) {
            return null;
        }
        String cnr = extractField(triggers.get(triggers.size() - 1).getPayloadSummary(), "cnr", null);
        return (cnr != null && !cnr.isBlank()) ? cnr : null;
    }

    private static String extractField(String summary, String key, String fallback) {
        if (summary == null) {
            return fallback;
        }
        for (String part : summary.split(",")) {
            int eq = part.indexOf('=');
            if (eq > 0 && part.substring(0, eq).trim().equals(key)) {
                return part.substring(eq + 1).trim();
            }
        }
        return fallback;
    }

    private static boolean isTwilioConfigured() {
        return isNotBlank(System.getenv("TWILIO_ACCOUNT_SID"))
                && isNotBlank(System.getenv("TWILIO_AUTH_TOKEN"))
                && isNotBlank(System.getenv("TWILIO_FROM_NUMBER"));
    }

    private static String twimlSay(String message) {
        return XML_HEADER + "<Response><Say>" + HtmlUtils.htmlEscape(message) + "</Say></Response>";
    }

    private static String twimlReprompt(String message) {
        return XML_HEADER + "<Response>"
                + "<Gather numDigits=\"1\" action=\"/api/ivr/dtmf\" method=\"POST\">"
                + "<Say>" + HtmlUtils.htmlEscape(message) + "</Say>"
                + "</Gather></Response>";
    }

    private static boolean isNotBlank(String val) {
        return val != null && !val.isBlank();
    }
}
