package com.roommateapp.backend.controller;

import com.roommateapp.backend.dto.HouseMemberRequest;
import com.roommateapp.backend.dto.HouseRequest;
import com.roommateapp.backend.dto.HouseResponse;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.service.HouseService;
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
@RequestMapping("/api/houses")
@RequiredArgsConstructor
public class HouseController {

    private final HouseService houseService;

    @GetMapping
    public ResponseEntity<List<HouseResponse>> getHouses() {
        return ResponseEntity.ok(houseService.getCurrentUserHouses());
    }

    @PostMapping
    public ResponseEntity<HouseResponse> createHouse(@RequestBody HouseRequest request) {
        return ResponseEntity.ok(houseService.createHouse(request));
    }

    @PostMapping("/{houseId}/members")
    public ResponseEntity<MessageResponse> addMember(
            @PathVariable Long houseId,
            @RequestBody HouseMemberRequest request
    ) {
        return ResponseEntity.ok(houseService.addMember(houseId, request));
    }
}
