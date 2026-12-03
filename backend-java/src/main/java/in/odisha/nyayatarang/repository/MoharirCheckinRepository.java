package in.odisha.nyayatarang.repository;

import in.odisha.nyayatarang.domain.entity.MoharirCheckinEntity;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MoharirCheckinRepository extends JpaRepository<MoharirCheckinEntity, String> {
    Optional<MoharirCheckinEntity> findByClientRequestId(String clientRequestId);
    List<MoharirCheckinEntity> findByClientRequestIdStartingWith(String prefix);
    List<MoharirCheckinEntity> findByCnrIn(Collection<String> cnrs);
}
