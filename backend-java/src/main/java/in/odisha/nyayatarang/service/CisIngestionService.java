package in.odisha.nyayatarang.service;

import com.opencsv.CSVReaderHeaderAware;
import com.opencsv.exceptions.CsvValidationException;
import in.odisha.nyayatarang.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.DocketUploadResponse;
import in.odisha.nyayatarang.domain.entity.CaseRecordEntity;
import in.odisha.nyayatarang.domain.entity.DocketEntity;
import in.odisha.nyayatarang.pdf.OrissaEFilingValidator;
import in.odisha.nyayatarang.repository.CaseRecordRepository;
import in.odisha.nyayatarang.repository.DocketRepository;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Zero-write Odisha CIS 4.0 ingestion service supporting OpenCSV exports
 * and tabular PDF cause-list fallback with stage defaults and BNSS Sec 35 gates.
 */
@Service
public class CisIngestionService {

    private static final Pattern CNR_PATTERN = Pattern.compile("\\b(OD[A-Z]{2}\\d{12})\\b");
    private static final Pattern COURT_PATTERN = Pattern.compile("\\b(COURT_\\d{2})\\b");
    private static final Pattern ADV_PATTERN = Pattern.compile("\\b(ADV_\\d{2,})\\b");
    private static final Pattern STAGE_PATTERN = Pattern.compile("\\b(APPEARANCE|BAIL|CHARGE|EVIDENCE|FINAL_ARGS)\\b");

    private final DocketRepository docketRepository;
    private final CaseRecordRepository caseRecordRepository;

    public CisIngestionService(
            DocketRepository docketRepository,
            CaseRecordRepository caseRecordRepository) {
        this.docketRepository = docketRepository;
        this.caseRecordRepository = caseRecordRepository;
    }

    @Transactional
    public DocketUploadResponse ingest(String rawFilename, byte[] bytes, String districtName) {
        String filename = OrissaEFilingValidator.sanitizeFilename(rawFilename);
        if (bytes == null || bytes.length == 0) {
            throw new IllegalArgumentException("Uploaded CIS docket file must not be empty.");
        }
        String safeDistrict = (districtName == null || districtName.isBlank()) ? "Ganjam" : districtName.trim();
        String docketId = "dkt-" + UUID.randomUUID().toString().substring(0, 8);
        String scheduleDate = LocalDate.now().toString();

        List<CaseRecordDto> parsedCases = deduplicateByCnr(
                filename.toLowerCase(Locale.ROOT).endsWith(".pdf")
                        ? parseTabularPdf(bytes)
                        : parseCsv(bytes));

        if (parsedCases.isEmpty()) {
            throw new IllegalArgumentException("No valid CIS case records found in " + filename);
        }

        int readyCount = (int) parsedCases.stream()
                .filter(c -> "READY".equalsIgnoreCase(c.readinessStatus()))
                .count();
        int passoverCount = parsedCases.size() - readyCount;

        DocketEntity docket = new DocketEntity();
        docket.setId(docketId);
        docket.setScheduleDate(scheduleDate);
        docket.setDistrictName(safeDistrict);
        docket.setSourceFilename(filename);
        docket.setTotalCases(parsedCases.size());
        docket.setReadyCount(readyCount);
        docket.setPassoverCount(passoverCount);
        docket.setCreatedAt(Instant.now().toString());
        docketRepository.save(docket);

        List<CaseRecordEntity> entities = new ArrayList<>(parsedCases.size());
        for (CaseRecordDto dto : parsedCases) {
            CaseRecordEntity entity = new CaseRecordEntity();
            entity.setCnr(dto.cnr());
            entity.setDocketId(docketId);
            entity.setCourtId(dto.courtId());
            entity.setCaseType(dto.caseType());
            entity.setStage(dto.stage());
            entity.setAdvocateId(dto.advocateId());
            entity.setUrgencyTier(dto.urgencyTier());
            entity.setEstMins(dto.estMins());
            entity.setNeedsJailVc(dto.needsJailVc());
            entity.setReadinessStatus(dto.readinessStatus());
            entity.setSummonsSource(dto.summonsSource());
            entity.setPassoverReason(dto.passoverReason());
            entity.setAdjournmentsUsed(dto.adjournmentsUsed());
            entities.add(entity);
        }
        caseRecordRepository.saveAll(entities);

        return new DocketUploadResponse(
                docketId,
                scheduleDate,
                safeDistrict,
                filename,
                parsedCases.size(),
                readyCount,
                passoverCount,
                "SANDBOX_ADAPTER_v2026.12",
                List.copyOf(parsedCases));
    }

    private List<CaseRecordDto> parseCsv(byte[] csvBytes) {
        List<CaseRecordDto> cases = new ArrayList<>();
        String content = new String(csvBytes, StandardCharsets.UTF_8);
        if (!content.isEmpty() && content.charAt(0) == '\uFEFF') {
            content = content.substring(1);
        }
        try (CSVReaderHeaderAware reader = new CSVReaderHeaderAware(
                new java.io.StringReader(content))) {
            Map<String, String> row;
            while ((row = reader.readMap()) != null) {
                String cnr = valueOrDefault(row.get("cnr"), "");
                if (cnr.isBlank()) {
                    continue;
                }
                String courtId = valueOrDefault(row.get("court_id"), valueOrDefault(row.get("court"), "COURT_01"));
                String caseType = valueOrDefault(row.get("case_type"), "CR_TRIAL");
                String stage = valueOrDefault(row.get("stage"), "APPEARANCE").toUpperCase(Locale.ROOT);
                String advocateId = valueOrDefault(row.get("advocate_id"), "ADV_01");
                int urgencyTier = Math.max(1, Math.min(4, parseIntOrDefault(row.get("urgency_tier"), 3)));
                int rawMins = parseIntOrDefault(row.get("est_mins"), 0);
                int estMins = rawMins > 0 ? rawMins : defaultDurationForStage(stage);
                boolean needsJailVc = Boolean.parseBoolean(valueOrDefault(row.get("needs_jail_vc"), "false").trim());
                String summonsSource = valueOrDefault(row.get("summons_source"), "HRMS_E_SUMMONS");
                String rawReadiness = valueOrDefault(row.get("readiness_status"), "READY");
                String rawPassover = row.get("passover_reason");
                int adjournmentsUsed = Math.max(0, parseIntOrDefault(row.get("adjournments_used"), 0));

                cases.add(normalizeWithBnssSec35Gate(
                        cnr.trim(), courtId.trim(), caseType.trim(), stage, advocateId.trim(),
                        urgencyTier, estMins, needsJailVc, rawReadiness.trim(), summonsSource.trim(),
                        rawPassover, adjournmentsUsed));
            }
        } catch (IOException | CsvValidationException ex) {
            throw new IllegalArgumentException("Failed to parse CIS CSV file: " + ex.getMessage(), ex);
        }
        return cases;
    }

    private List<CaseRecordDto> parseTabularPdf(byte[] pdfBytes) {
        List<CaseRecordDto> cases = new ArrayList<>();
        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            String text = new PDFTextStripper().getText(doc);
            for (String line : text.lines().toList()) {
                String upperLine = line.toUpperCase(Locale.ROOT);
                Matcher cnrMatcher = CNR_PATTERN.matcher(upperLine);
                if (!cnrMatcher.find()) {
                    continue;
                }
                String cnr = cnrMatcher.group(1);
                String courtId = extractFirst(COURT_PATTERN, upperLine, "COURT_01");
                String stage = extractFirst(STAGE_PATTERN, upperLine, "APPEARANCE");
                String advocateId = extractFirst(ADV_PATTERN, upperLine, "ADV_01");
                String caseType = upperLine.contains("CR_BAIL") ? "CR_BAIL"
                        : (upperLine.contains("MACT") ? "MACT" : "CR_TRIAL");
                String summonsSource = upperLine.contains("BNSS_SEC35") ? "BNSS_SEC35_POLICE_NOTICE_INVALID"
                        : (upperLine.contains("NSTEP_PENDING") ? "NSTEP_PENDING" : "HRMS_E_SUMMONS");
                String readiness = upperLine.contains("UNREADY") ? "UNREADY_SUMMONS" : "READY";
                int estMins = defaultDurationForStage(stage);

                cases.add(normalizeWithBnssSec35Gate(
                        cnr, courtId, caseType, stage, advocateId,
                        2, estMins, false, readiness, summonsSource, null, 0));
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Failed to parse CIS tabular PDF: " + ex.getMessage(), ex);
        }
        return cases;
    }

    private static CaseRecordDto normalizeWithBnssSec35Gate(
            String cnr,
            String courtId,
            String caseType,
            String stage,
            String advocateId,
            int urgencyTier,
            int estMins,
            boolean needsJailVc,
            String rawReadiness,
            String summonsSource,
            String rawPassover,
            int adjournmentsUsed) {
        String upperSource = summonsSource.toUpperCase(Locale.ROOT);
        boolean isBnssSec35Violation = upperSource.contains("BNSS_SEC35")
                || upperSource.contains("POLICE_NOTICE_INVALID")
                || upperSource.contains("ELECTRONIC_POLICE_NOTICE");

        String readinessStatus = isBnssSec35Violation ? "BLOCKED_BNSS_SEC35" : rawReadiness;
        String passoverReason;
        if (isBnssSec35Violation) {
            passoverReason = "Electronic notice barred under BNSS Sec 35";
        } else {
            passoverReason = (rawPassover != null && !rawPassover.isBlank()) ? rawPassover.trim() : null;
        }

        return new CaseRecordDto(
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
                adjournmentsUsed);
    }

    public static int defaultDurationForStage(String stage) {
        if (stage == null) {
            return 15;
        }
        return switch (stage.trim().toUpperCase(Locale.ROOT)) {
            case "APPEARANCE" -> 6;
            case "BAIL" -> 18;
            case "CHARGE" -> 15;
            case "EVIDENCE" -> 32;
            case "FINAL_ARGS" -> 40;
            default -> 15;
        };
    }

    private static List<CaseRecordDto> deduplicateByCnr(List<CaseRecordDto> cases) {
        Map<String, CaseRecordDto> unique = new LinkedHashMap<>();
        for (CaseRecordDto c : cases) {
            unique.putIfAbsent(c.cnr(), c);
        }
        return List.copyOf(unique.values());
    }

    private static String extractFirst(Pattern pattern, String input, String fallback) {
        Matcher m = pattern.matcher(input);
        return m.find() ? m.group(1) : fallback;
    }

    private static String valueOrDefault(String value, String fallback) {
        return (value == null || value.isBlank()) ? fallback : value;
    }

    private static int parseIntOrDefault(String raw, int fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}
