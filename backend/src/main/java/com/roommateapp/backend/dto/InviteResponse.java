package com.roommateapp.backend.dto;

import com.roommateapp.backend.model.HouseInvite;
import java.time.LocalDateTime;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class InviteResponse {
    private Long id;
    private Long houseId;
    private String houseName;
    private String email;
    private LocalDateTime expiresAt;

    public static InviteResponse from(HouseInvite invite) {
        return new InviteResponse(
                invite.getId(),
                invite.getHouse().getId(),
                invite.getHouse().getName(),
                invite.getEmail(),
                invite.getExpiresAt()
        );
    }
}
