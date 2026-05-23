package com.roommateapp.backend.dto;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CompleteChoreRequest {
    private Integer weekNumber;
    private Boolean completed;
}
