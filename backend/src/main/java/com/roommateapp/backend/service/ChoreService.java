package com.roommateapp.backend.service;

import com.roommateapp.backend.dto.ChoreRequest;
import com.roommateapp.backend.dto.ChoreResponse;
import com.roommateapp.backend.dto.CompleteChoreRequest;
import com.roommateapp.backend.model.Chore;
import com.roommateapp.backend.model.ChoreCompletion;
import com.roommateapp.backend.model.House;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.ChoreCompletionRepository;
import com.roommateapp.backend.repository.ChoreRepository;
import java.time.LocalDate;
import java.time.temporal.WeekFields;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ChoreService {

    private final ChoreRepository choreRepository;
    private final ChoreCompletionRepository choreCompletionRepository;
    private final HouseService houseService;
    private final CurrentUserService currentUserService;

    public List<ChoreResponse> getChores(Long houseId) {
        List<ChoreCompletion> completions = choreCompletionRepository.findByChore_House_Id(houseId);
        return choreRepository.findByHouseId(houseId)
                .stream()
                .map(chore -> ChoreResponse.from(
                        chore,
                        completions.stream()
                                .filter(completion -> completion.getChore().getId().equals(chore.getId()))
                                .toList()
                ))
                .toList();
    }

    public ChoreResponse createChore(Long houseId, ChoreRequest request) {
        House house = houseService.getHouse(houseId);
        Chore chore = choreRepository.save(Chore.builder()
                .house(house)
                .name(request.getName())
                .difficulty(request.getDifficulty())
                .build());
        return ChoreResponse.from(chore, List.of());
    }

    public ChoreCompletion completeChore(Long choreId, CompleteChoreRequest request) {
        User user = currentUserService.getCurrentUser();
        Chore chore = choreRepository.findById(choreId)
                .orElseThrow(() -> new IllegalArgumentException("Chore not found"));
        Integer weekNumber = request.getWeekNumber() != null
                ? request.getWeekNumber()
                : LocalDate.now().get(WeekFields.of(Locale.getDefault()).weekOfWeekBasedYear());

        ChoreCompletion completion = choreCompletionRepository
                .findByChoreIdAndUserIdAndWeekNumber(choreId, user.getId(), weekNumber)
                .orElseGet(() -> ChoreCompletion.builder()
                        .chore(chore)
                        .user(user)
                        .weekNumber(weekNumber)
                        .build());

        completion.setCompleted(request.getCompleted() != null ? request.getCompleted() : true);
        return choreCompletionRepository.save(completion);
    }
}
