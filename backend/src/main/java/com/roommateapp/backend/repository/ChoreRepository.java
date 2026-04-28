package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.Chore;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChoreRepository extends JpaRepository<Chore, Long> {
    List<Chore> findByHouseId(Long houseId);
}
