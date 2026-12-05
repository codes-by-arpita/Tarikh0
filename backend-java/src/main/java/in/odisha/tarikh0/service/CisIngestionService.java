package in.odisha.tarikh0.service;

import com.opencsv.CSVReaderHeaderAware;
import com.opencsv.exceptions.CsvValidationException;
import in.odisha.tarikh0.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketEnrichItem;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketEnrichRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.DocketUploadResponse;
import in.odisha.tarikh0.domain.entity.CaseRecordEntity;
import in.odisha.tarikh0.domain.entity.DocketEntity;
import in.odisha.tarikh0.pdf.OrissaEFilingValidator;
import in.odisha.tarikh0.repository.CaseRecordRepository;
import in.odisha.tarikh0.repository.DocketRepository;
import java.io.IOException;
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
            entity.setAdvocateIdsCsv(dto.advocateIds() != null ? String.join(",", dto.advocateIds()) : null);
            entity.setFilingYear(dto.filingYear());
            entity.setPartyFlagsCsv(dto.partyFlags() != null ? String.join(",", dto.partyFlags()) : null);
            entity.setNotifiedLocked(dto.notifiedLocked());
            entity.setNotifiedWave(dto.notifiedWave());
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

    @Transactional
    public DocketUploadResponse enrichDocket(String docketId, DocketEnrichRequest request) {
        if (docketId == null || docketId.isBlank()) {
            throw new IllegalArgumentException("docketId must not be blank.");
        }
        DocketEntity docket = docketRepository.findById(docketId)
                .orElseThrow(() -> new java.util.NoSuchElementException("Docket not found: " + docketId));
        List<CaseRecordEntity> entities = caseRecordRepository.findByDocketId(docketId);
        Map<String, CaseRecordEntity> byCnr = new LinkedHashMap<>();
        for (CaseRecordEntity e : entities) {
            byCnr.put(e.getCnr(), e);
        }

        if (request != null && request.items() != null) {
            for (DocketEnrichItem item : request.items()) {
                if (item == null || item.cnr() == null) {
                    continue;
                }
                CaseRecordEntity entity = byCnr.get(item.cnr().trim());
                if (entity == null) {
                    continue;
                }
                if (item.summonsSource() != null && !item.summonsSource().isBlank()) {
                    entity.setSummonsSource(item.summonsSource().trim());
                }
                String rawReadiness = (item.readinessStatus() != null && !item.readinessStatus().isBlank())
                        ? item.readinessStatus().trim()
                        : entity.getReadinessStatus();
                CaseRecordDto normalized = normalizeWithBnssSec35Gate(
                        entity.getCnr(),
                        entity.getCourtId(),
                        entity.getCaseType(),
                        entity.getStage(),
                        entity.getAdvocateId(),
                        entity.getUrgencyTier(),
                        entity.getEstMins(),
                        item.needsJailVc() != null ? item.needsJailVc() : entity.isNeedsJailVc(),
                        rawReadiness,
                        entity.getSummonsSource(),
                        item.passoverReason() != null ? item.passoverReason() : entity.getPassoverReason(),
                        entity.getAdjournmentsUsed(),
                        parseCsvList(entity.getAdvocateIdsCsv(), entity.getAdvocateId()),
                        entity.getFilingYear(),
                        CisRuleDeriver.parsePartyFlags(entity.getPartyFlagsCsv()),
                        item.notifiedLocked() != null ? item.notifiedLocked() : Boolean.TRUE.equals(entity.getNotifiedLocked()),
                        item.notifiedWave() != null ? item.notifiedWave() : entity.getNotifiedWave());
                entity.setReadinessStatus(normalized.readinessStatus());
                entity.setPassoverReason(normalized.passoverReason());
                entity.setNeedsJailVc(normalized.needsJailVc());
                entity.setNotifiedLocked(normalized.notifiedLocked());
                entity.setNotifiedWave(normalized.notifiedWave());
                if (Boolean.TRUE.equals(item.inCustody())) {
                    entity.setUrgencyTier(1);
                }
            }
        }

        caseRecordRepository.saveAll(entities);
        int readyCount = (int) entities.stream()
                .filter(c -> "READY".equalsIgnoreCase(c.getReadinessStatus())
                        || "IVR_CONFIRMED".equalsIgnoreCase(c.getReadinessStatus()))
                .count();
        int passoverCount = entities.size() - readyCount;
        docket.setReadyCount(readyCount);
        docket.setPassoverCount(passoverCount);
        docketRepository.save(docket);

        List<CaseRecordDto> dtos = entities.stream().map(CisIngestionService::entityToDto).toList();
        return new DocketUploadResponse(
                docket.getId(),
                docket.getScheduleDate(),
                docket.getDistrictName(),
                docket.getSourceFilename(),
                entities.size(),
                readyCount,
                passoverCount,
                "LIVE_ENRICHED",
                dtos);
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
                String petAdv = row.get("petitioner_adv");
                String respAdv = row.get("respondent_adv");
                String legacyAdv = row.get("advocate_id");
                List<String> advocateIds = CisRuleDeriver.extractAdvocateIds(petAdv, respAdv, legacyAdv);
                String advocateId = CisRuleDeriver.primaryAdvocateId(advocateIds, petAdv, respAdv, legacyAdv);

                Integer filingYear = parseNullableInt(row.get("filing_year"));
                if (filingYear == null) {
                    filingYear = extractFilingYearFromCnr(cnr);
                }
                List<String> partyFlags = CisRuleDeriver.parsePartyFlags(row.get("party_flags"));
                boolean needsJailVc = Boolean.parseBoolean(valueOrDefault(row.get("needs_jail_vc"), "false").trim());
                boolean inCustody = Boolean.parseBoolean(valueOrDefault(row.get("in_custody"), String.valueOf(needsJailVc)).trim());
                Integer explicitTier = parseNullableInt(row.get("urgency_tier"));
                int urgencyTier = CisRuleDeriver.deriveUrgencyTier(explicitTier, inCustody, caseType, partyFlags, filingYear);

                Integer explicitMins = parseNullableInt(row.get("est_mins"));
                if (explicitMins == null) {
                    explicitMins = parseNullableInt(row.get("est_minutes"));
                }
                boolean isLegacyCsv = row.containsKey("advocate_id")
                        && !row.containsKey("petitioner_adv")
                        && !row.containsKey("filing_year");
                int estMins = (explicitMins != null && explicitMins > 0)
                        ? explicitMins
                        : (isLegacyCsv
                                ? defaultDurationForStage(stage)
                                : CisRuleDeriver.deriveEstMins(null, caseType, stage));

                String summonsSource = valueOrDefault(row.get("summons_source"), "HRMS_E_SUMMONS");
                String rawReadiness = valueOrDefault(row.get("readiness_status"), "READY");
                String rawPassover = row.get("passover_reason");
                int adjournmentsUsed = Math.max(0, parseIntOrDefault(row.get("adjournments_used"), 0));
                boolean notifiedLocked = Boolean.parseBoolean(valueOrDefault(row.get("notified_locked"), "false").trim());
                Integer notifiedWave = parseNullableInt(row.get("notified_wave"));

                cases.add(normalizeWithBnssSec35Gate(
                        cnr.trim(), courtId.trim(), caseType.trim(), stage, advocateId,
                        urgencyTier, estMins, needsJailVc, rawReadiness.trim(), summonsSource.trim(),
                        rawPassover, adjournmentsUsed, advocateIds, filingYear, partyFlags,
                        notifiedLocked, notifiedWave));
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
                int urgencyTier = CisRuleDeriver.deriveUrgencyTier(
                        null, false, caseType, List.of(), extractFilingYearFromCnr(cnr));

                cases.add(normalizeWithBnssSec35Gate(
                        cnr, courtId, caseType, stage, advocateId,
                        urgencyTier, estMins, false, readiness, summonsSource, null, 0));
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
        return normalizeWithBnssSec35Gate(
                cnr, courtId, caseType, stage, advocateId, urgencyTier, estMins,
                needsJailVc, rawReadiness, summonsSource, rawPassover, adjournmentsUsed,
                CisRuleDeriver.extractAdvocateIds(null, null, advocateId),
                extractFilingYearFromCnr(cnr),
                List.of(),
                false,
                null);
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
            int adjournmentsUsed,
            List<String> advocateIds,
            Integer filingYear,
            List<String> partyFlags,
            boolean notifiedLocked,
            Integer notifiedWave) {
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
                adjournmentsUsed,
                advocateIds,
                filingYear,
                partyFlags,
                notifiedLocked,
                notifiedWave);
    }

    private static CaseRecordDto entityToDto(CaseRecordEntity e) {
        return new CaseRecordDto(
                e.getCnr(),
                e.getCourtId(),
                e.getCaseType(),
                e.getStage(),
                e.getAdvocateId(),
                e.getUrgencyTier(),
                e.getEstMins(),
                e.isNeedsJailVc(),
                e.getReadinessStatus(),
                e.getSummonsSource(),
                e.getPassoverReason(),
                e.getAdjournmentsUsed(),
                parseCsvList(e.getAdvocateIdsCsv(), e.getAdvocateId()),
                e.getFilingYear() != null ? e.getFilingYear() : extractFilingYearFromCnr(e.getCnr()),
                CisRuleDeriver.parsePartyFlags(e.getPartyFlagsCsv()),
                Boolean.TRUE.equals(e.getNotifiedLocked()),
                e.getNotifiedWave());
    }

    static List<String> parseCsvList(String csv, String fallbackAdvocateId) {
        if (csv == null) {
            return CisRuleDeriver.extractAdvocateIds(null, null, fallbackAdvocateId);
        }
        if (csv.isBlank()) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (String part : csv.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                out.add(trimmed);
            }
        }
        return List.copyOf(out);
    }

    private static Integer extractFilingYearFromCnr(String cnr) {
        if (cnr != null && cnr.length() >= 4) {
            String tail = cnr.substring(cnr.length() - 4);
            Integer parsed = parseNullableInt(tail);
            if (parsed != null && parsed >= 1950 && parsed <= 2100) {
                return parsed;
            }
        }
        return 2026;
    }

    private static Integer parseNullableInt(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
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
