package in.odisha.nyayatarang.service;

import in.odisha.nyayatarang.domain.dto.ContractsDto.CheckinRequest;
import in.odisha.nyayatarang.domain.dto.ContractsDto.CheckinResponse;
import in.odisha.nyayatarang.domain.entity.MoharirCheckinEntity;
import in.odisha.nyayatarang.repository.CaseRecordRepository;
import in.odisha.nyayatarang.repository.MoharirCheckinRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles Moharir clerk physical check-ins with strict client_request_id idempotency.
 */
@Service
public class MoharirService {

    private final MoharirCheckinRepository checkinRepository;
    private final CaseRecordRepository caseRecordRepository;

    public MoharirService(
            MoharirCheckinRepository checkinRepository,
            CaseRecordRepository caseRecordRepository) {
        this.checkinRepository = checkinRepository;
        this.caseRecordRepository = caseRecordRepository;
    }

    @Transactional
    public CheckinResponse checkin(CheckinRequest request) {
        if (request == null || request.clientRequestId() == null || request.clientRequestId().isBlank()
                || request.clerkWelfareId() == null || request.clerkWelfareId().isBlank()
                || request.cnrList() == null || request.cnrList().isEmpty()) {
            throw new IllegalArgumentException("CheckinRequest requires clientRequestId, clerkWelfareId, and non-empty cnrList.");
        }
        String clientReqId = request.clientRequestId().trim();
        Optional<MoharirCheckinEntity> existingAnchor = checkinRepository.findByClientRequestId(clientReqId);
        if (existingAnchor.isPresent()) {
            List<MoharirCheckinEntity> existingRows = new ArrayList<>();
            existingRows.add(existingAnchor.get());
            existingRows.addAll(checkinRepository.findByClientRequestIdStartingWith(clientReqId + "#"));
            List<String> standby = existingRows.stream()
                    .filter(e -> e.isPartyPresent() && e.isWitnessPresent())
                    .map(MoharirCheckinEntity::getCnr)
                    .toList();
            return new CheckinResponse(existingRows.size(), standby);
        }

        Set<String> uniqueCnrs = new LinkedHashSet<>();
        for (String rawCnr : request.cnrList()) {
            if (rawCnr == null || rawCnr.isBlank()) {
                throw new IllegalArgumentException("CNR in cnrList must not be blank.");
            }
            String trimmed = rawCnr.trim();
            if (!caseRecordRepository.existsById(trimmed)) {
                throw new IllegalArgumentException("Unknown CNR for check-in: " + trimmed);
            }
            uniqueCnrs.add(trimmed);
        }

        String now = Instant.now().toString();
        List<MoharirCheckinEntity> toSave = new ArrayList<>(uniqueCnrs.size());
        int idx = 0;
        for (String cnr : uniqueCnrs) {
            MoharirCheckinEntity entity = new MoharirCheckinEntity();
            entity.setId("chk-" + UUID.randomUUID().toString().substring(0, 8));
            entity.setCnr(cnr);
            entity.setClerkWelfareId(request.clerkWelfareId().trim());
            entity.setPartyPresent(request.partyPresent());
            entity.setWitnessPresent(request.witnessPresent());
            entity.setCheckedInAt(now);
            entity.setClientRequestId(idx == 0 ? clientReqId : clientReqId + "#" + idx);
            toSave.add(entity);
            idx++;
        }
        checkinRepository.saveAll(toSave);

        List<String> standbyEligible = (request.partyPresent() && request.witnessPresent())
                ? List.copyOf(uniqueCnrs)
                : List.of();
        return new CheckinResponse(uniqueCnrs.size(), standbyEligible);
    }
}
