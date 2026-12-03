package in.odisha.nyayatarang.repository;

import in.odisha.nyayatarang.domain.entity.CaseRecordEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CaseRecordRepository extends JpaRepository<CaseRecordEntity, String> {
    List<CaseRecordEntity> findByDocketId(String docketId);
}
