package com.roommateapp.backend.controller;

import com.roommateapp.backend.dto.ChoreRequest;
import com.roommateapp.backend.dto.ChoreResponse;
import com.roommateapp.backend.dto.CompleteChoreRequest;
import com.roommateapp.backend.model.ChoreCompletion;
import com.roommateapp.backend.service.ChoreService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ChoreController {

    private final ChoreService choreService;

    @GetMapping("/api/houses/{houseId}/chores")
    public ResponseEntity<List<ChoreResponse>> getChores(@PathVariable Long houseId) {
        return ResponseEntity.ok(choreService.getChores(houseId));
    }

    @PostMapping("/api/houses/{houseId}/chores")
    public ResponseEntity<ChoreResponse> createChore(
            @PathVariable Long houseId,
            @RequestBody ChoreRequest request
    ) {
        return ResponseEntity.ok(choreService.createChore(houseId, request));
    }

    @PostMapping("/api/chores/{choreId}/complete")
    public ResponseEntity<ChoreCompletion> completeChore(
            @PathVariable Long choreId,
            @RequestBody CompleteChoreRequest request
    ) {
        return ResponseEntity.ok(choreService.completeChore(choreId, request));
    }
}
