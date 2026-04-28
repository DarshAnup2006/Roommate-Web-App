package com.roommateapp.backend.service;

import com.roommateapp.backend.model.House;
import com.roommateapp.backend.model.HouseMember;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.HouseMemberRepository;
import com.roommateapp.backend.repository.UserRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class HouseMemberService {

    private final HouseMemberRepository houseMemberRepository;
    private final UserRepository userRepository;

    public HouseMember addMember(House house, User user, String status) {
        if (houseMemberRepository.existsByHouseIdAndUserId(house.getId(), user.getId())) {
            HouseMember existingMember = houseMemberRepository.findByHouseIdAndUserId(house.getId(), user.getId())
                    .orElseThrow(() -> new IllegalStateException("House member lookup failed"));
            existingMember.setStatus(status);
            return houseMemberRepository.save(existingMember);
        }

        return houseMemberRepository.save(HouseMember.builder()
                .house(house)
                .user(user)
                .status(status)
                .build());
    }

    public HouseMember addMemberByEmail(House house, String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User must sign up before being added to a house"));
        return addMember(house, user, "ACTIVE");
    }

    public List<HouseMember> getMembers(Long houseId) {
        return houseMemberRepository.findByHouseId(houseId);
    }
}
