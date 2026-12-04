package in.odisha.tarikh0.repository;

import in.odisha.tarikh0.domain.entity.AuditLogEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AuditLogRepository extends JpaRepository<AuditLogEntity, String> {
    List<AuditLogEntity> findByEventTypeAndRefId(String eventType, String refId);

    List<AuditLogEntity> findByEventTypeAndRefIdOrderByCreatedAtAscIdAsc(String eventType, String refId);
}
