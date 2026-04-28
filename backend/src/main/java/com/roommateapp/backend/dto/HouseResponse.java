package com.roommateapp.backend.dto;

import com.roommateapp.backend.model.House;
import com.roommateapp.backend.model.HouseMember;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class HouseResponse {
    private Long id;
    private String name;
    private List<HouseMemberResponse> members;

    public static HouseResponse from(House house, List<HouseMember> members) {
        return new HouseResponse(
                house.getId(),
                house.getName(),
                members.stream().map(HouseMemberResponse::from).toList()
        );
    }
}
