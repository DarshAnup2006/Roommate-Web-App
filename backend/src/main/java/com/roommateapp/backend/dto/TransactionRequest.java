package com.roommateapp.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class TransactionRequest {
    private Long fromUserId;
    private Long toUserId;
    private BigDecimal amount;
    private String description;
    private LocalDate date;
}
