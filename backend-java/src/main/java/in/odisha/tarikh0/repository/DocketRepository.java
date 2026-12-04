package in.odisha.tarikh0.repository;

import in.odisha.tarikh0.domain.entity.DocketEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DocketRepository extends JpaRepository<DocketEntity, String> {}
