package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.ChoreCompletion;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChoreCompletionRepository extends JpaRepository<ChoreCompletion, Long> {
    Optional<ChoreCompletion> findByChoreIdAndUserIdAndWeekNumber(Long choreId, Long userId, Integer weekNumber);

    List<ChoreCompletion> findByChore_House_Id(Long houseId);
}
