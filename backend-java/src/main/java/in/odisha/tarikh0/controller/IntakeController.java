package in.odisha.tarikh0.controller;

import in.odisha.tarikh0.domain.dto.ContractsDto.IntakeEvaluationRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.IntakeEvaluationResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.RuleReloadResponse;
import in.odisha.tarikh0.rules.RuleBundle;
import in.odisha.tarikh0.rules.SignedYamlRuleLoader;
import in.odisha.tarikh0.service.IntakeOrchestrationService;
import java.util.Map;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class IntakeController {

    private final SignedYamlRuleLoader ruleLoader;
    private final IntakeOrchestrationService intakeOrchestrationService;

    public IntakeController(
            SignedYamlRuleLoader ruleLoader,
            IntakeOrchestrationService intakeOrchestrationService) {
        this.ruleLoader = ruleLoader;
        this.intakeOrchestrationService = intakeOrchestrationService;
    }

    @PostMapping({"/intake/evaluate", "/triage/intake"})
    public IntakeEvaluationResponse evaluate(@RequestBody(required = false) IntakeEvaluationRequest request) {
        return intakeOrchestrationService.evaluate(request);
    }

    @GetMapping("/intake/{ticketId}/lsms")
    public Map<String, Object> lsmsPacket(@PathVariable("ticketId") String ticketId) {
        return intakeOrchestrationService.getLsmsPacket(ticketId);
    }

    @GetMapping(value = "/intake/{ticketId}/lsms/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> lsmsPacketPdf(@PathVariable("ticketId") String ticketId) {
        byte[] pdfBytes = intakeOrchestrationService.getLsmsPacketPdf(ticketId);
        String safeId = ticketId.replaceAll("[^a-zA-Z0-9_-]", "");
        if (safeId.isEmpty()) {
            safeId = "ticket";
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("nalsa-lsms-" + safeId + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdfBytes);
    }

    @PostMapping("/rules/reload")
    public RuleReloadResponse reloadRules() {
        RuleBundle bundle = ruleLoader.reload();
        return new RuleReloadResponse(
                true,
                bundle.bundleHash(),
                bundle.lastVerified().toString(),
                bundle.ttlExpired(),
                bundle.daysSinceVerification());
    }
}
