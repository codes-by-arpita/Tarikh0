package in.odisha.tarikh0.controller;

import in.odisha.tarikh0.client.MlSidecarClient.SidecarTranscribeResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrStatusResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrTriggerRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.IvrTriggerResponse;
import in.odisha.tarikh0.service.IvrCallbackService;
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

    @PostMapping("/missed-call")
    public IvrTriggerResponse missedCallWebhook(
            @RequestParam(value = "From", defaultValue = "+919437000000") String fromNumber,
            @RequestParam(value = "language", defaultValue = "or") String language) {
        return ivrCallbackService.handleMissedCall(fromNumber, language);
    }

    @PostMapping(
            value = "/twiml",
            produces = MediaType.APPLICATION_XML_VALUE)
    public String outboundTwiml(
            @RequestParam(value = "language", defaultValue = "or") String language) {
        return ivrCallbackService.buildOutboundTwiml(language);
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

    @PostMapping("/recording")
    public SidecarTranscribeResponse recordingWebhook(
            @RequestParam("CallSid") String callSid,
            @RequestParam("RecordingUrl") String recordingUrl,
            @RequestParam(value = "language", defaultValue = "or") String language,
            @RequestParam(value = "sealedCover", defaultValue = "false") boolean sealedCover) {
        return ivrCallbackService.handleRecording(callSid, recordingUrl, language, sealedCover);
    }

    @GetMapping("/{callSid}")
    public IvrStatusResponse status(@PathVariable("callSid") String callSid) {
        return ivrCallbackService.getStatus(callSid);
    }
}
