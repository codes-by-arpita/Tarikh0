package in.odisha.tarikh0.controller;

import in.odisha.tarikh0.domain.dto.ContractsDto.DisruptionRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketEnrichRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketUploadResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.OptimizeRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.WaveScheduleResponse;
import in.odisha.tarikh0.pdf.WaveCauseListExporter;
import in.odisha.tarikh0.service.CisIngestionService;
import in.odisha.tarikh0.service.WaveScheduleService;
import jakarta.validation.Valid;
import java.io.IOException;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
public class DocketController {

    private final CisIngestionService cisIngestionService;
    private final WaveScheduleService waveScheduleService;
    private final WaveCauseListExporter waveCauseListExporter;

    public DocketController(
            CisIngestionService cisIngestionService,
            WaveScheduleService waveScheduleService,
            WaveCauseListExporter waveCauseListExporter) {
        this.cisIngestionService = cisIngestionService;
        this.waveScheduleService = waveScheduleService;
        this.waveCauseListExporter = waveCauseListExporter;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "service", "tarikh0-gateway");
    }

    @PostMapping(value = {"/dockets/upload", "/docket/upload"}, consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public DocketUploadResponse uploadDocket(
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "districtName", defaultValue = "Ganjam") String districtName) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("A non-empty CIS CSV or PDF file must be uploaded.");
        }
        try {
            return cisIngestionService.ingest(file.getOriginalFilename(), file.getBytes(), districtName);
        } catch (IOException ex) {
            throw new IllegalArgumentException("Failed to read uploaded CIS docket file.", ex);
        }
    }

    @PostMapping("/dockets/{id}/enrich")
    public DocketUploadResponse enrichDocket(
            @PathVariable("id") String id,
            @Valid @RequestBody DocketEnrichRequest request) {
        return cisIngestionService.enrichDocket(id, request);
    }

    @PostMapping("/dockets/{id}/optimize")
    public WaveScheduleResponse optimize(
            @PathVariable("id") String id,
            @RequestBody(required = false) OptimizeRequest request) {
        return waveScheduleService.optimize(id, request);
    }

    @PostMapping("/dockets/{id}/disrupt")
    public WaveScheduleResponse disrupt(
            @PathVariable("id") String id,
            @Valid @RequestBody(required = false) DisruptionRequest request) {
        return waveScheduleService.disrupt(id, request);
    }

    @GetMapping(value = "/dockets/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> downloadPdf(@PathVariable("id") String id) {
        WaveScheduleResponse schedule = waveScheduleService.getScheduleForPdf(id);
        byte[] pdfBytes = waveCauseListExporter.exportPdf(schedule);
        String safeId = id.replaceAll("[^a-zA-Z0-9_-]", "");
        if (safeId.isEmpty()) {
            safeId = "docket";
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("wave-cause-list-" + safeId + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdfBytes);
    }
}
