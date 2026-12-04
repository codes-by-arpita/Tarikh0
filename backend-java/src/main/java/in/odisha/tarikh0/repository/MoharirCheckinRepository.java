package in.odisha.tarikh0.repository;

import in.odisha.tarikh0.domain.entity.MoharirCheckinEntity;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MoharirCheckinRepository extends JpaRepository<MoharirCheckinEntity, String> {
    Optional<MoharirCheckinEntity> findByClientRequestId(String clientRequestId);
    List<MoharirCheckinEntity> findByClientRequestIdStartingWith(String prefix);
    List<MoharirCheckinEntity> findByCnrIn(Collection<String> cnrs);
}
