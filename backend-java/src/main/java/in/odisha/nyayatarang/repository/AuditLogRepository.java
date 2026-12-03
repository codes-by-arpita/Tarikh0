package in.odisha.nyayatarang.repository;

import in.odisha.nyayatarang.domain.entity.AuditLogEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AuditLogRepository extends JpaRepository<AuditLogEntity, String> {
    List<AuditLogEntity> findByEventTypeAndRefId(String eventType, String refId);
}
