package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.HouseMember;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface HouseMemberRepository extends JpaRepository<HouseMember, Long> {
    List<HouseMember> findByUserId(Long userId);

    List<HouseMember> findByHouseId(Long houseId);

    boolean existsByHouseIdAndUserId(Long houseId, Long userId);

    Optional<HouseMember> findByHouseIdAndUserId(Long houseId, Long userId);
}
