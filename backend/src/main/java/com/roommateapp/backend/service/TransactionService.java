package com.roommateapp.backend.service;

import com.roommateapp.backend.dto.TransactionRequest;
import com.roommateapp.backend.model.House;
import com.roommateapp.backend.model.Transaction;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.TransactionRepository;
import com.roommateapp.backend.repository.UserRepository;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class TransactionService {

    private final TransactionRepository transactionRepository;
    private final UserRepository userRepository;
    private final HouseService houseService;

    public List<Transaction> getTransactions(Long houseId) {
        return transactionRepository.findByHouseId(houseId);
    }

    public Transaction createTransaction(Long houseId, TransactionRequest request) {
        House house = houseService.getHouse(houseId);
        User fromUser = userRepository.findById(request.getFromUserId())
                .orElseThrow(() -> new IllegalArgumentException("From user not found"));
        User toUser = userRepository.findById(request.getToUserId())
                .orElseThrow(() -> new IllegalArgumentException("To user not found"));

        return transactionRepository.save(Transaction.builder()
                .house(house)
                .fromUser(fromUser)
                .toUser(toUser)
                .amount(request.getAmount())
                .description(request.getDescription())
                .date(request.getDate() != null ? request.getDate() : LocalDate.now())
                .paid(false)
                .build());
    }

    public Transaction markPaid(Long transactionId) {
        Transaction transaction = transactionRepository.findById(transactionId)
                .orElseThrow(() -> new IllegalArgumentException("Transaction not found"));
        transaction.setPaid(true);
        return transactionRepository.save(transaction);
    }
}
