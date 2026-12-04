package in.odisha.tarikh0.service;

import in.odisha.tarikh0.client.MlSidecarClient;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrStatusResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrTriggerRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrTriggerResponse;
import in.odisha.tarikh0.domain.entity.AuditLogEntity;
import in.odisha.tarikh0.repository.AuditLogRepository;
import in.odisha.tarikh0.repository.CaseRecordRepository;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

/**
 * Handles Odia IVR outbound triggers (Twilio env vars or SANDBOX_ADAPTER_v2026.12 fallback)
 * and <3s DTMF webhook updates to SQLite WAL case_records + audit_logs.
 */
@Service
public class IvrCallbackService {

    private static final Logger log = LoggerFactory.getLogger(IvrCallbackService.class);
    private static final String XML_HEADER = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>";

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    private final CaseRecordRepository caseRecordRepository;
    private final AuditLogRepository auditLogRepository;
    private final AuditTrailService auditTrailService;
    private final MlSidecarClient mlSidecarClient;

    public IvrCallbackService(
            CaseRecordRepository caseRecordRepository,
            AuditLogRepository auditLogRepository,
            AuditTrailService auditTrailService,
            MlSidecarClient mlSidecarClient) {
        this.caseRecordRepository = caseRecordRepository;
        this.auditLogRepository = auditLogRepository;
        this.auditTrailService = auditTrailService;
        this.mlSidecarClient = mlSidecarClient;
    }

    @Transactional
    public IvrTriggerResponse trigger(IvrTriggerRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("IvrTriggerRequest must not be null.");
        }
        String callSid = "CA" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String mode = "SANDBOX_ADAPTER_v2026.12";
        String status = "QUEUED_SANDBOX";

        if (isTwilioConfigured()) {
            String liveSid = placeTwilioOutboundCall(request.phoneNumber().trim(), request.language().trim());
            if (liveSid != null) {
                callSid = liveSid;
                mode = "LIVE_TWILIO";
                status = "QUEUED";
            }
        }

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

        return new IvrTriggerResponse(callSid, status, "/audio/odia_wave_notice.mp3");
    }

    @Transactional
    public IvrTriggerResponse handleMissedCall(String fromNumber, String language) {
        String safeFrom = isNotBlank(fromNumber) ? fromNumber.trim() : "+919437000000";
        String safeLang = isNotBlank(language) ? language.trim() : "or";
        auditTrailService.record(
                "ivr-missed",
                "IVR_MISSED_CALL",
                safeFrom,
                0L,
                false,
                "from=" + safeFrom + ",language=" + safeLang);
        return trigger(new IvrTriggerRequest(safeFrom, "MISSED_CALL_INTAKE", safeLang, "10:30"));
    }

    public String buildOutboundTwiml(String language) {
        String prompt = "sat".equalsIgnoreCase(language)
                ? "Johar. Press 1 to confirm attendance, press 2 if unable, or speak after the beep."
                : "Namaskar Tarikh0. Press 1 to confirm hearing attendance, press 2 if unable, or speak your legal aid request after the beep.";
        return XML_HEADER + "<Response>"
                + "<Gather numDigits=\"1\" action=\"/api/ivr/dtmf\" method=\"POST\">"
                + "<Say>" + HtmlUtils.htmlEscape(prompt) + "</Say>"
                + "</Gather>"
                + "<Record maxLength=\"30\" action=\"/api/ivr/recording?language="
                + HtmlUtils.htmlEscape(language)
                + "\" method=\"POST\"/>"
                + "</Response>";
    }

    @Transactional
    public SidecarTranscribeResponse handleRecording(
            String callSid,
            String recordingUrl,
            String language,
            boolean sealedCover) {
        String safeCallSid = isNotBlank(callSid) ? callSid.trim() : "UNKNOWN";
        SidecarTranscribeResponse res = mlSidecarClient.transcribe(
                new SidecarTranscribeRequest(recordingUrl, null, sealedCover, language));
        auditTrailService.record(
                "ivr-rec",
                "IVR_RECORDING_TRANSCRIBED",
                safeCallSid,
                0L,
                sealedCover,
                "language=" + language + ",anchors=" + (res != null ? res.audioAnchors().size() : 0));
        return res;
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
                ? "Thank you. Attendance confirmed for your Tarikh0 wave."
                : "Recorded unable to attend. Your bench clerk has been notified.";
        return twimlSay(message);
    }

    @Transactional(readOnly = true)
    public IvrStatusResponse getStatus(String callSid) {
        if (!isNotBlank(callSid)) {
            throw new IllegalArgumentException("callSid must not be blank.");
        }
        String safeCallSid = callSid.trim();
        List<AuditLogEntity> dtmfLogs = auditLogRepository.findByEventTypeAndRefIdOrderByCreatedAtAscIdAsc("IVR_DTMF", safeCallSid);
        if (!dtmfLogs.isEmpty()) {
            AuditLogEntity latest = dtmfLogs.get(dtmfLogs.size() - 1);
            String digit = extractField(latest.getPayloadSummary(), "digit", "1");
            String status = extractField(latest.getPayloadSummary(), "status", "IVR_CONFIRMED");
            return new IvrStatusResponse(safeCallSid, digit, status, latest.getCreatedAt());
        }
        return new IvrStatusResponse(safeCallSid, "", "QUEUED", Instant.now().toString());
    }

    private String resolveCnrForCallSid(String callSid) {
        List<AuditLogEntity> triggers = auditLogRepository.findByEventTypeAndRefIdOrderByCreatedAtAscIdAsc("IVR_TRIGGER", callSid);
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

    private String placeTwilioOutboundCall(String toNumber, String language) {
        try {
            String sid = System.getenv("TWILIO_ACCOUNT_SID");
            String token = System.getenv("TWILIO_AUTH_TOKEN");
            String from = System.getenv("TWILIO_FROM_NUMBER");
            String twiml = buildOutboundTwiml(language);
            String formBody = "To=" + URLEncoder.encode(toNumber, StandardCharsets.UTF_8)
                    + "&From=" + URLEncoder.encode(from, StandardCharsets.UTF_8)
                    + "&Twiml=" + URLEncoder.encode(twiml, StandardCharsets.UTF_8);
            String auth = Base64.getEncoder()
                    .encodeToString((sid + ":" + token).getBytes(StandardCharsets.UTF_8));
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.twilio.com/2010-04-01/Accounts/" + sid + "/Calls.json"))
                    .header("Authorization", "Basic " + auth)
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(formBody))
                    .build();
            HttpResponse<String> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                Matcher matcher = Pattern.compile("\"sid\"\\s*:\\s*\"(CA[0-9a-fA-F]+)\"")
                        .matcher(response.body() == null ? "" : response.body());
                if (matcher.find()) {
                    return matcher.group(1);
                }
                return "CA" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
            }
            log.warn("Twilio outbound call returned HTTP {}; falling back to sandbox mode.", response.statusCode());
            return null;
        } catch (Exception ex) {
            log.warn("Twilio outbound call failed; falling back to sandbox mode: {}", ex.getMessage());
            return null;
        }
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
