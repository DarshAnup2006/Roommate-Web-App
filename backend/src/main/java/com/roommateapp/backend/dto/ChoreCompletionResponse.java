package com.roommateapp.backend.dto;

import com.roommateapp.backend.model.ChoreCompletion;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class ChoreCompletionResponse {
    private Long id;
    private Long choreId;
    private Long userId;
    private Integer weekNumber;
    private Boolean completed;

    public static ChoreCompletionResponse from(ChoreCompletion completion) {
        return new ChoreCompletionResponse(
                completion.getId(),
                completion.getChore().getId(),
                completion.getUser().getId(),
                completion.getWeekNumber(),
                completion.getCompleted()
        );
    }
}
