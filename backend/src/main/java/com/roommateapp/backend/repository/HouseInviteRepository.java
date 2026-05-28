package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.HouseInvite;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface HouseInviteRepository extends JpaRepository<HouseInvite, Long> {
    Optional<HouseInvite> findByToken(String token);

    List<HouseInvite> findByEmailAndAcceptedFalse(String email);

    Optional<HouseInvite> findByIdAndEmail(Long id, String email);
}
