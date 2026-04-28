package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.HouseInvite;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface HouseInviteRepository extends JpaRepository<HouseInvite, Long> {
    Optional<HouseInvite> findByToken(String token);
}
