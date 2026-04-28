package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.Transaction;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TransactionRepository extends JpaRepository<Transaction, Long> {
    List<Transaction> findByHouseId(Long houseId);
}
