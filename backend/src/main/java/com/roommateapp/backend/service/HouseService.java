package com.roommateapp.backend.service;

import com.roommateapp.backend.dto.HouseMemberRequest;
import com.roommateapp.backend.dto.HouseRequest;
import com.roommateapp.backend.dto.HouseResponse;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.model.House;
import com.roommateapp.backend.model.HouseInvite;
import com.roommateapp.backend.model.HouseMember;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.HouseInviteRepository;
import com.roommateapp.backend.repository.HouseMemberRepository;
import com.roommateapp.backend.repository.HouseRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class HouseService {

    private final HouseRepository houseRepository;
    private final HouseMemberRepository houseMemberRepository;
    private final HouseMemberService houseMemberService;
    private final CurrentUserService currentUserService;
    private final HouseInviteRepository houseInviteRepository;

    public List<HouseResponse> getCurrentUserHouses() {
        User user = currentUserService.getCurrentUser();
        return houseMemberRepository.findByUserId(user.getId())
                .stream()
                .map(HouseMember::getHouse)
                .map(house -> HouseResponse.from(house, houseMemberService.getMembers(house.getId())))
                .toList();
    }

    public HouseResponse createHouse(HouseRequest request) {
        User user = currentUserService.getCurrentUser();

        House house = houseRepository.save(House.builder()
                .name(request.getName())
                .build());

        houseMemberService.addMember(house, user, "ACTIVE");

        return HouseResponse.from(house, houseMemberService.getMembers(house.getId()));
    }

    public MessageResponse addMember(Long houseId, HouseMemberRequest request) {
        House house = getHouse(houseId);
        String email = request.getEmail().trim().toLowerCase();
        String token = UUID.randomUUID().toString();

        houseInviteRepository.save(HouseInvite.builder()
                .house(house)
                .email(email)
                .token(token)
                .expiresAt(LocalDateTime.now().plusDays(7))
                .accepted(false)
                .build());

        return new MessageResponse("Invite created");
    }

    public House getHouse(Long houseId) {
        return houseRepository.findById(houseId)
                .orElseThrow(() -> new IllegalArgumentException("House not found"));
    }
}
