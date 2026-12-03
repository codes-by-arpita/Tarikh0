package in.odisha.nyayatarang.controller;

import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrStatusResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrTriggerRequest;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IvrTriggerResponse;
import in.odisha.nyayatarang.service.IvrCallbackService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ivr")
public class IvrController {

    private final IvrCallbackService ivrCallbackService;

    public IvrController(IvrCallbackService ivrCallbackService) {
        this.ivrCallbackService = ivrCallbackService;
    }

    @PostMapping("/trigger")
    public IvrTriggerResponse trigger(@Valid @RequestBody IvrTriggerRequest request) {
        return ivrCallbackService.trigger(request);
    }

    @PostMapping(
            value = "/dtmf",
            consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE,
            produces = MediaType.APPLICATION_XML_VALUE)
    public String dtmfWebhook(
            @RequestParam("CallSid") String callSid,
            @RequestParam(value = "Digits", defaultValue = "") String digits) {
        return ivrCallbackService.handleDtmf(callSid, digits);
    }

    @GetMapping("/{callSid}")
    public IvrStatusResponse status(@PathVariable("callSid") String callSid) {
        return ivrCallbackService.getStatus(callSid);
    }
}
