package in.odisha.tarikh0.repository;

import in.odisha.tarikh0.domain.entity.WaveSlotEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WaveSlotRepository extends JpaRepository<WaveSlotEntity, String> {
    List<WaveSlotEntity> findByDocketIdOrderByWaveIndexAsc(String docketId);
    void deleteByDocketId(String docketId);
}
