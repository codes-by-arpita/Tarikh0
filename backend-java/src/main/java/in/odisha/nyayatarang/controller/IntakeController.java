package in.odisha.nyayatarang.controller;

import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationRequest;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.RuleReloadResponse;
import in.odisha.nyayatarang.rules.RuleBundle;
import in.odisha.nyayatarang.rules.SignedYamlRuleLoader;
import in.odisha.nyayatarang.service.IntakeOrchestrationService;
import java.util.Map;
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
