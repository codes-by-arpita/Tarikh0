package in.odisha.tarikh0.repository;

import in.odisha.tarikh0.domain.entity.CaseRecordEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CaseRecordRepository extends JpaRepository<CaseRecordEntity, String> {
    List<CaseRecordEntity> findByDocketId(String docketId);
}
