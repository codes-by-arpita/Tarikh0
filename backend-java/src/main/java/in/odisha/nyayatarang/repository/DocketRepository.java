package in.odisha.nyayatarang.repository;

import in.odisha.nyayatarang.domain.entity.DocketEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DocketRepository extends JpaRepository<DocketEntity, String> {}
