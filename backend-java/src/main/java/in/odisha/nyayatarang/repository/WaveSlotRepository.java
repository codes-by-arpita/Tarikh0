package in.odisha.nyayatarang.repository;

import in.odisha.nyayatarang.domain.entity.WaveSlotEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WaveSlotRepository extends JpaRepository<WaveSlotEntity, String> {
    List<WaveSlotEntity> findByDocketIdOrderByWaveIndexAsc(String docketId);
    void deleteByDocketId(String docketId);
}
