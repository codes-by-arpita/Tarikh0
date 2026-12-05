package in.odisha.tarikh0.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.odisha.tarikh0.client.MlSidecarClient;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarReoptimizeRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarSolveRequest;
import in.odisha.tarikh0.client.MlSidecarClient.SidecarSolveResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.CaseRecordDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.DisruptionRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.OptimizeRequest;
import in.odisha.tarikh0.domain.dto.ContractsDto.WaveScheduleResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.WaveSlotDto;
import in.odisha.tarikh0.domain.entity.CaseRecordEntity;
import in.odisha.tarikh0.domain.entity.DocketEntity;
import in.odisha.tarikh0.domain.entity.MoharirCheckinEntity;
import in.odisha.tarikh0.domain.entity.WaveSlotEntity;
import in.odisha.tarikh0.repository.CaseRecordRepository;
import in.odisha.tarikh0.repository.DocketRepository;
import in.odisha.tarikh0.repository.MoharirCheckinRepository;
import in.odisha.tarikh0.repository.WaveSlotRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Orchestrates wave optimization, disruption re-optimization with rural wave locks,
 * private Judge adjournment prompts, and wave schedule persistence in SQLite WAL.
 */
@Service
public class WaveScheduleService {

    private static final Logger log = LoggerFactory.getLogger(WaveScheduleService.class);
    private static final String[] WAVE_LABELS = {"10:30", "11:30", "12:30", "14:00", "15:00", "16:00"};

    private static final Map<String, Double> DEFAULT_TIER_WEIGHTS = Map.of(
            "1", 750.0, "2", 105.0, "3", 14.0, "4", 1.0);
    private static final int DEFAULT_VC_BOOTH_CAP = 3;
    private static final double DEFAULT_WAVE_BUFFER = 1.1;
    private static final PersistedMetrics DEFAULT_METRICS = new PersistedMetrics(
            0, 0, 0, 0, 0, 0, 0, 0, DEFAULT_VC_BOOTH_CAP, null, "LIVE_ENGINE", List.of());

    private final DocketRepository docketRepository;
    private final CaseRecordRepository caseRecordRepository;
    private final WaveSlotRepository waveSlotRepository;
    private final MoharirCheckinRepository moharirCheckinRepository;
    private final AuditTrailService auditTrailService;
    private final MlSidecarClient mlSidecarClient;
    private final ObjectMapper objectMapper;

    public WaveScheduleService(
            DocketRepository docketRepository,
            CaseRecordRepository caseRecordRepository,
            WaveSlotRepository waveSlotRepository,
            MoharirCheckinRepository moharirCheckinRepository,
            AuditTrailService auditTrailService,
            MlSidecarClient mlSidecarClient,
            ObjectMapper objectMapper) {
        this.docketRepository = docketRepository;
        this.caseRecordRepository = caseRecordRepository;
        this.waveSlotRepository = waveSlotRepository;
        this.moharirCheckinRepository = moharirCheckinRepository;
        this.auditTrailService = auditTrailService;
        this.mlSidecarClient = mlSidecarClient;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public WaveScheduleResponse optimize(String docketId, OptimizeRequest request) {
        DocketEntity docket = requireDocket(docketId);
        List<CaseRecordEntity> caseEntities = caseRecordRepository.findByDocketId(docketId);
        if (caseEntities.isEmpty()) {
            throw new IllegalStateException("No case records found for docket: " + docketId);
        }

        SolveParams params = resolveSolveParams(request);
        List<CaseRecordDto> caseDtos = caseEntities.stream().map(WaveScheduleService::toDto).toList();
        SidecarSolveResponse solveRes = mlSidecarClient.solveWaves(new SidecarSolveRequest(
                docketId, docket.getScheduleDate(), params.vcCap(), params.waveBuffer(), params.tierWeights(), caseDtos));
        if (solveRes == null) {
            throw new IllegalStateException("ML sidecar /solve-waves returned an empty response.");
        }

        List<WaveSlotDto> enrichedSlots = enrichSlots(solveRes.waves(), indexByCnr(caseEntities));
        PersistedMetrics metrics = toMetrics(solveRes, params.vcCap());
        persistSchedule(docket, solveRes.solveTimeMs(), metrics, enrichedSlots);
        return buildResponse(docket, solveRes.solveTimeMs(), metrics, enrichedSlots);
    }

    @Transactional
    public WaveScheduleResponse disrupt(String docketId, DisruptionRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("DisruptionRequest must not be null.");
        }
        DocketEntity docket = requireDocket(docketId);
        List<WaveSlotEntity> currentSlotEntities = waveSlotRepository.findByDocketIdOrderByWaveIndexAsc(docketId);
        if (currentSlotEntities.isEmpty()) {
            throw new IllegalStateException("Docket " + docketId + " must be optimized before disruption.");
        }

        List<CaseRecordEntity> caseEntities = caseRecordRepository.findByDocketId(docketId);
        Map<String, CaseRecordEntity> caseByCnr = indexByCnr(caseEntities);
        List<WaveSlotDto> currentWaveDtos = currentSlotEntities.stream()
                .map(slot -> toWaveSlotDto(slot, caseByCnr.get(slot.getCnr())))
                .toList();

        int vcCap = extractVcBoothCap(docket);
        SidecarSolveResponse reoptRes = mlSidecarClient.reoptimize(new SidecarReoptimizeRequest(
                docketId,
                request.disruptionType(),
                request.courtId(),
                request.deltaMin(),
                request.affectedCnr(),
                currentWaveDtos,
                extractStandbyPool(caseEntities, currentSlotEntities),
                vcCap));
        if (reoptRes == null) {
            throw new IllegalStateException("ML sidecar /reoptimize returned an empty response.");
        }

        enforceRuralWaveLockInvariant(currentSlotEntities, reoptRes.waves());

        List<WaveSlotDto> enrichedSlots = enrichSlots(reoptRes.waves(), caseByCnr);
        PersistedMetrics metrics = toMetrics(reoptRes, vcCap);
        persistSchedule(docket, reoptRes.solveTimeMs(), metrics, enrichedSlots);

        auditTrailService.record(
                "disrupt",
                "DISRUPTION",
                docketId,
                0L,
                false,
                "type=" + request.disruptionType()
                        + ",court=" + request.courtId()
                        + ",deltaMin=" + request.deltaMin()
                        + ",pulledStandby=" + reoptRes.pulledStandbyCnr());

        return buildResponse(docket, reoptRes.solveTimeMs(), metrics, enrichedSlots);
    }

    @Transactional(readOnly = true)
    public WaveScheduleResponse getScheduleForPdf(String docketId) {
        DocketEntity docket = requireDocket(docketId);
        List<WaveSlotEntity> slotEntities = waveSlotRepository.findByDocketIdOrderByWaveIndexAsc(docketId);
        Map<String, CaseRecordEntity> caseByCnr = indexByCnr(caseRecordRepository.findByDocketId(docketId));
        List<WaveSlotDto> slots = slotEntities.stream()
                .map(s -> toWaveSlotDto(s, caseByCnr.get(s.getCnr())))
                .toList();

        PersistedMetrics metrics = readMetrics(docket.getMetricsJson());
        long solveTimeMs = docket.getSolveTimeMs() != null ? docket.getSolveTimeMs() : 0L;
        return buildResponse(docket, solveTimeMs, metrics, slots);
    }

    private SolveParams resolveSolveParams(OptimizeRequest request) {
        int vcCap = (request != null && request.vcBoothCap() != null && request.vcBoothCap() > 0)
                ? request.vcBoothCap()
                : DEFAULT_VC_BOOTH_CAP;
        double waveBuffer = (request != null && request.waveBuffer() != null && request.waveBuffer() > 0)
                ? request.waveBuffer()
                : DEFAULT_WAVE_BUFFER;
        Map<String, Double> tierWeights = (request != null && request.tierWeights() != null && !request.tierWeights().isEmpty())
                ? request.tierWeights()
                : DEFAULT_TIER_WEIGHTS;
        return new SolveParams(vcCap, waveBuffer, tierWeights);
    }

    private List<String> extractStandbyPool(
            List<CaseRecordEntity> caseEntities,
            List<WaveSlotEntity> currentSlotEntities) {
        Set<String> activeOrCompletedCnrs = currentSlotEntities.stream()
                .filter(s -> "HEARD".equalsIgnoreCase(s.getStatus())
                        || "COMPLETED".equalsIgnoreCase(s.getStatus())
                        || "SCHEDULED".equalsIgnoreCase(s.getStatus()))
                .map(WaveSlotEntity::getCnr)
                .collect(Collectors.toSet());

        List<String> allCnrs = caseEntities.stream().map(CaseRecordEntity::getCnr).toList();
        if (allCnrs.isEmpty()) {
            return List.of();
        }
        Set<String> standbyPool = new LinkedHashSet<>();
        for (MoharirCheckinEntity checkin : moharirCheckinRepository.findByCnrIn(allCnrs)) {
            if (checkin.isPartyPresent() && checkin.isWitnessPresent()
                    && !activeOrCompletedCnrs.contains(checkin.getCnr())) {
                standbyPool.add(checkin.getCnr());
            }
        }
        return List.copyOf(standbyPool);
    }

    private static Map<String, CaseRecordEntity> indexByCnr(List<CaseRecordEntity> caseEntities) {
        return caseEntities.stream()
                .collect(Collectors.toMap(CaseRecordEntity::getCnr, c -> c, (a, b) -> a));
    }

    private DocketEntity requireDocket(String docketId) {
        if (docketId == null || docketId.isBlank()) {
            throw new IllegalArgumentException("docketId must not be blank.");
        }
        return docketRepository.findById(docketId)
                .orElseThrow(() -> new NoSuchElementException("Docket not found: " + docketId));
    }

    private void persistSchedule(
            DocketEntity docket,
            long solveTimeMs,
            PersistedMetrics metrics,
            List<WaveSlotDto> enrichedSlots) {
        waveSlotRepository.deleteByDocketId(docket.getId());
        waveSlotRepository.flush();

        List<WaveSlotEntity> entities = new ArrayList<>(enrichedSlots.size());
        for (WaveSlotDto dto : enrichedSlots) {
            WaveSlotEntity entity = new WaveSlotEntity();
            entity.setId(dto.slotId() != null && !dto.slotId().isBlank()
                    ? dto.slotId()
                    : "slot-" + UUID.randomUUID().toString().substring(0, 8));
            entity.setDocketId(docket.getId());
            entity.setCnr(dto.cnr());
            entity.setCourtId(dto.courtId());
            entity.setWaveIndex(dto.waveIndex());
            entity.setWaveLabel(dto.waveLabel() != null ? dto.waveLabel() : formatWaveLabel(dto.waveIndex()));
            entity.setNotifiedLocked(dto.notifiedLocked());
            entity.setStatus(dto.status() != null ? dto.status() : "SCHEDULED");
            entity.setScheduleReason(dto.scheduleReason());
            entities.add(entity);
        }
        waveSlotRepository.saveAll(entities);

        docket.setSolveTimeMs(solveTimeMs);
        docket.setMetricsJson(writeMetrics(metrics));
        docketRepository.save(docket);
    }

    private static void enforceRuralWaveLockInvariant(
            List<WaveSlotEntity> previousSlots,
            List<WaveSlotDto> newSlots) {
        if (newSlots == null) {
            return;
        }
        Map<String, WaveSlotDto> updatedByCnr = new LinkedHashMap<>();
        for (WaveSlotDto slot : newSlots) {
            if (slot != null && slot.cnr() != null) {
                updatedByCnr.put(slot.cnr(), slot);
            }
        }
        for (WaveSlotEntity oldSlot : previousSlots) {
            if (!oldSlot.isNotifiedLocked()) {
                continue;
            }
            WaveSlotDto updated = updatedByCnr.get(oldSlot.getCnr());
            if (updated != null && updated.waveIndex() < oldSlot.getWaveIndex()) {
                throw new IllegalStateException(
                        "Rural wave lock invariant violated: notified_locked CNR " + oldSlot.getCnr()
                                + " cannot be pulled earlier from wave " + oldSlot.getWaveIndex()
                                + " to wave " + updated.waveIndex());
            }
        }
    }

    private static List<WaveSlotDto> enrichSlots(
            List<WaveSlotDto> rawSlots,
            Map<String, CaseRecordEntity> caseByCnr) {
        if (rawSlots == null) {
            return List.of();
        }
        List<WaveSlotDto> result = new ArrayList<>(rawSlots.size());
        for (WaveSlotDto s : rawSlots) {
            CaseRecordEntity c = caseByCnr.get(s.cnr());
            int adjournments = c != null ? c.getAdjournmentsUsed() : s.adjournmentsUsed();
            String caseType = c != null ? c.getCaseType() : "CR_TRIAL";
            String prompt = buildPrivateAdjournmentPrompt(caseType, adjournments);
            result.add(new WaveSlotDto(
                    s.slotId(),
                    s.cnr(),
                    s.courtId(),
                    s.waveIndex(),
                    s.waveLabel() != null ? s.waveLabel() : formatWaveLabel(s.waveIndex()),
                    s.advocateId() != null ? s.advocateId() : (c != null ? c.getAdvocateId() : "UNREPRESENTED"),
                    s.urgencyTier() > 0 ? s.urgencyTier() : (c != null ? c.getUrgencyTier() : 3),
                    s.estMins() > 0 ? s.estMins() : (c != null ? c.getEstMins() : 15),
                    c != null ? c.isNeedsJailVc() : s.needsJailVc(),
                    s.notifiedLocked(),
                    s.status() != null ? s.status() : "SCHEDULED",
                    adjournments,
                    prompt != null ? prompt : s.judgePrivateAdjournmentPrompt(),
                    s.scheduleReason(),
                    s.advocateIds() != null && !s.advocateIds().isEmpty()
                            ? s.advocateIds()
                            : (c != null ? CisIngestionService.parseCsvList(c.getAdvocateIdsCsv(), c.getAdvocateId()) : List.of()),
                    s.filingYear() != null ? s.filingYear() : (c != null && c.getFilingYear() != null ? c.getFilingYear() : 2026),
                    s.stage() != null && !s.stage().isBlank() ? s.stage() : (c != null ? c.getStage() : "Hearing")));
        }
        return List.copyOf(result);
    }

    static String buildPrivateAdjournmentPrompt(String caseType, int adjournmentsUsed) {
        String upper = caseType == null ? "" : caseType.trim().toUpperCase(Locale.ROOT);
        boolean isCriminal = upper.startsWith("CR_") || upper.contains("BAIL") || upper.contains("CRIMINAL");
        if (isCriminal && adjournmentsUsed >= 2) {
            return "BNSS Sec 346(2): " + adjournmentsUsed
                    + "/2 adjournments used — private Judge alert (no routine adjournment).";
        }
        if (!isCriminal && adjournmentsUsed >= 3) {
            return "CPC Order XVII Rule 1: " + adjournmentsUsed
                    + "/3 adjournments used — private Judge alert (strict cause / costs required).";
        }
        return null;
    }

    private static WaveSlotDto toWaveSlotDto(WaveSlotEntity entity, CaseRecordEntity c) {
        int adjournments = c != null ? c.getAdjournmentsUsed() : 0;
        String caseType = c != null ? c.getCaseType() : "CR_TRIAL";
        return new WaveSlotDto(
                entity.getId(),
                entity.getCnr(),
                entity.getCourtId(),
                entity.getWaveIndex(),
                entity.getWaveLabel(),
                c != null ? c.getAdvocateId() : "UNREPRESENTED",
                c != null ? c.getUrgencyTier() : 3,
                c != null ? c.getEstMins() : 15,
                c != null && c.isNeedsJailVc(),
                entity.isNotifiedLocked(),
                entity.getStatus(),
                adjournments,
                buildPrivateAdjournmentPrompt(caseType, adjournments),
                entity.getScheduleReason(),
                c != null ? CisIngestionService.parseCsvList(c.getAdvocateIdsCsv(), c.getAdvocateId()) : List.of(),
                c != null && c.getFilingYear() != null ? c.getFilingYear() : 2026,
                c != null && c.getStage() != null ? c.getStage() : "Hearing");
    }

    private static CaseRecordDto toDto(CaseRecordEntity e) {
        return new CaseRecordDto(
                e.getCnr(), e.getCourtId(), e.getCaseType(), e.getStage(), e.getAdvocateId(),
                e.getUrgencyTier(), e.getEstMins(), e.isNeedsJailVc(),
                e.getReadinessStatus(), e.getSummonsSource(), e.getPassoverReason(), e.getAdjournmentsUsed(),
                CisIngestionService.parseCsvList(e.getAdvocateIdsCsv(), e.getAdvocateId()),
                e.getFilingYear() != null ? e.getFilingYear() : 2026,
                CisRuleDeriver.parsePartyFlags(e.getPartyFlagsCsv()),
                Boolean.TRUE.equals(e.getNotifiedLocked()),
                e.getNotifiedWave());
    }

    private static PersistedMetrics toMetrics(SidecarSolveResponse res, int vcCap) {
        return new PersistedMetrics(
                res.clashesBefore(),
                res.clashesAfter(),
                res.blocksBefore(),
                res.blocksAfter(),
                res.waitBeforeMin(),
                res.waitAfterMin(),
                res.effectiveHearingsBefore(),
                res.effectiveHearingsAfter(),
                vcCap,
                res.pulledStandbyCnr(),
                res.sourceMode(),
                res.overflowCases());
    }

    private static WaveScheduleResponse buildResponse(
            DocketEntity docket,
            long solveTimeMs,
            PersistedMetrics metrics,
            List<WaveSlotDto> slots) {
        return new WaveScheduleResponse(
                docket.getId(),
                docket.getScheduleDate(),
                solveTimeMs,
                metrics.clashesBefore(),
                metrics.clashesAfter(),
                metrics.blocksBefore(),
                metrics.blocksAfter(),
                metrics.waitBeforeMin(),
                metrics.waitAfterMin(),
                metrics.effectiveHearingsBefore(),
                metrics.effectiveHearingsAfter(),
                metrics.vcBoothCap() > 0 ? metrics.vcBoothCap() : DEFAULT_VC_BOOTH_CAP,
                metrics.pulledStandbyCnr(),
                metrics.sourceMode() != null ? metrics.sourceMode() : "LIVE_ENGINE",
                "/api/dockets/" + docket.getId() + "/pdf",
                slots,
                metrics.overflowCases() != null ? metrics.overflowCases() : List.of());
    }

    private static String formatWaveLabel(int waveIndex) {
        if (waveIndex >= 0 && waveIndex < WAVE_LABELS.length) {
            return WAVE_LABELS[waveIndex];
        }
        int startMin = 10 * 60 + 30 + (waveIndex * 60) + (waveIndex >= 3 ? 30 : 0);
        return String.format("%02d:%02d", startMin / 60, startMin % 60);
    }

    private int extractVcBoothCap(DocketEntity docket) {
        PersistedMetrics metrics = readMetrics(docket.getMetricsJson());
        return metrics.vcBoothCap() > 0 ? metrics.vcBoothCap() : DEFAULT_VC_BOOTH_CAP;
    }

    private String writeMetrics(PersistedMetrics metrics) {
        try {
            return objectMapper.writeValueAsString(metrics);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize docket metrics JSON", ex);
        }
    }

    private PersistedMetrics readMetrics(String json) {
        if (json == null || json.isBlank()) {
            return DEFAULT_METRICS;
        }
        try {
            return objectMapper.readValue(json, PersistedMetrics.class);
        } catch (JsonProcessingException ex) {
            log.warn("Failed to parse persisted docket metrics JSON; falling back to defaults.", ex);
            return DEFAULT_METRICS;
        }
    }

    private record SolveParams(int vcCap, double waveBuffer, Map<String, Double> tierWeights) {}

    private record PersistedMetrics(
            double clashesBefore,
            double clashesAfter,
            int blocksBefore,
            int blocksAfter,
            double waitBeforeMin,
            double waitAfterMin,
            double effectiveHearingsBefore,
            double effectiveHearingsAfter,
            int vcBoothCap,
            String pulledStandbyCnr,
            String sourceMode,
            List<String> overflowCases) {}
}
