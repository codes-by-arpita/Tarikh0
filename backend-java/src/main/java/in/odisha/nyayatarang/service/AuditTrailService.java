package in.odisha.nyayatarang.service;

import in.odisha.nyayatarang.domain.entity.AuditLogEntity;
import in.odisha.nyayatarang.repository.AuditLogRepository;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Centralizes immutable audit trail writes to SQLite {@code audit_logs}.
 */
@Service
public class AuditTrailService {

    private final AuditLogRepository auditLogRepository;

    public AuditTrailService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    public void record(
            String idPrefix,
            String eventType,
            String refId,
            long outboundBytes,
            boolean egressBlocked,
            String payloadSummary) {
        AuditLogEntity audit = new AuditLogEntity();
        audit.setId(idPrefix + "-" + UUID.randomUUID());
        audit.setEventType(eventType);
        audit.setRefId(refId);
        audit.setOutboundBytes(outboundBytes);
        audit.setEgressBlocked(egressBlocked);
        audit.setPayloadSummary(payloadSummary);
        audit.setCreatedAt(Instant.now().toString());
        auditLogRepository.save(audit);
    }
}
