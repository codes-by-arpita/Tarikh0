package in.odisha.nyayatarang.controller;

import in.odisha.nyayatarang.domain.dto.ContractsDto.CheckinRequest;
import in.odisha.nyayatarang.domain.dto.ContractsDto.CheckinResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.DefectReportResponse;
import in.odisha.nyayatarang.pdf.OrissaEFilingValidator;
import in.odisha.nyayatarang.service.MoharirService;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/moharir")
public class MoharirController {

    private final OrissaEFilingValidator eFilingValidator;
    private final MoharirService moharirService;

    public MoharirController(
            OrissaEFilingValidator eFilingValidator,
            MoharirService moharirService) {
        this.eFilingValidator = eFilingValidator;
        this.moharirService = moharirService;
    }

    @PostMapping("/checkin")
    public CheckinResponse checkin(@Valid @RequestBody CheckinRequest request) {
        return moharirService.checkin(request);
    }

    @PostMapping(value = "/validate-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public DefectReportResponse validatePdf(
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "filename", required = false) String filenameOverride) {
        String rawName = (filenameOverride != null && !filenameOverride.isBlank())
                ? filenameOverride
                : (file != null ? file.getOriginalFilename() : null);

        byte[] pdfBytes = null;
        if (file != null) {
            try {
                pdfBytes = file.isEmpty() ? new byte[0] : file.getBytes();
            } catch (IOException ex) {
                throw new IllegalArgumentException("Failed to read uploaded PDF bytes.", ex);
            }
        }
        return eFilingValidator.validate(rawName, pdfBytes);
    }
}
