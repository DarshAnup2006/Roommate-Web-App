package com.roommateapp.backend.dto;

import com.roommateapp.backend.model.Chore;
import com.roommateapp.backend.model.ChoreCompletion;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class ChoreResponse {
    private Long id;
    private Long houseId;
    private String name;
    private Integer difficulty;
    private List<ChoreCompletionResponse> completions;

    public static ChoreResponse from(Chore chore, List<ChoreCompletion> completions) {
        return new ChoreResponse(
                chore.getId(),
                chore.getHouse().getId(),
                chore.getName(),
                chore.getDifficulty(),
                completions.stream().map(ChoreCompletionResponse::from).toList()
        );
    }
}
