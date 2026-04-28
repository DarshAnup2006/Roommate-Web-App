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
import com.roommateapp.backend.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class HouseService {

    private final HouseRepository houseRepository;
    private final HouseMemberRepository houseMemberRepository;
    private final HouseMemberService houseMemberService;
    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final HouseInviteRepository houseInviteRepository;
    private final EmailService emailService;

    @Value("${app.frontend.base-url:http://localhost:3000}")
    private String frontendBaseUrl;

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

        userRepository.findByEmail(email)
                .ifPresent(user -> houseMemberService.addMember(house, user, "PENDING"));

        String inviteLink = frontendBaseUrl + "/invite/?token=" + token;
        emailService.sendHouseInviteEmail(email, house.getName(), inviteLink);
        return new MessageResponse("Invite sent");
    }

    public House getHouse(Long houseId) {
        return houseRepository.findById(houseId)
                .orElseThrow(() -> new IllegalArgumentException("House not found"));
    }
}
