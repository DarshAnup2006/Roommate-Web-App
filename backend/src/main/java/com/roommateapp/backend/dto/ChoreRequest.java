package com.roommateapp.backend.dto;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ChoreRequest {
    private String name;
    private Integer difficulty;
}
