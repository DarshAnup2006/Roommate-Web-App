package com.roommateapp.backend.dto;

import com.roommateapp.backend.model.HouseMember;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class HouseMemberResponse {
    private Long id;
    private Long userId;
    private String name;
    private String email;
    private String status;

    public static HouseMemberResponse from(HouseMember member) {
        return new HouseMemberResponse(
                member.getId(),
                member.getUser().getId(),
                member.getUser().getName(),
                member.getUser().getEmail(),
                member.getStatus()
        );
    }
}
