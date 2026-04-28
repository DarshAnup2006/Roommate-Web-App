package com.roommateapp.backend.controller;

import com.roommateapp.backend.dto.TransactionRequest;
import com.roommateapp.backend.model.Transaction;
import com.roommateapp.backend.service.TransactionService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class TransactionController {

    private final TransactionService transactionService;

    @GetMapping("/api/houses/{houseId}/transactions")
    public ResponseEntity<List<Transaction>> getTransactions(@PathVariable Long houseId) {
        return ResponseEntity.ok(transactionService.getTransactions(houseId));
    }

    @PostMapping("/api/houses/{houseId}/transactions")
    public ResponseEntity<Transaction> createTransaction(
            @PathVariable Long houseId,
            @RequestBody TransactionRequest request
    ) {
        return ResponseEntity.ok(transactionService.createTransaction(houseId, request));
    }

    @PatchMapping("/api/transactions/{id}/paid")
    public ResponseEntity<Transaction> markPaid(@PathVariable Long id) {
        return ResponseEntity.ok(transactionService.markPaid(id));
    }
}
