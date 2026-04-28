package com.roommateapp.backend.service;

import com.roommateapp.backend.dto.AcceptInviteRequest;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.model.HouseInvite;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.HouseInviteRepository;
import com.roommateapp.backend.repository.UserRepository;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class InviteService {

    private final HouseInviteRepository houseInviteRepository;
    private final UserRepository userRepository;
    private final HouseMemberService houseMemberService;

    public MessageResponse acceptInvite(AcceptInviteRequest request) {
        HouseInvite invite = houseInviteRepository.findByToken(request.getToken())
                .orElseThrow(() -> new IllegalArgumentException("Invite not found"));

        if (invite.isAccepted()) {
            return new MessageResponse("Invite already accepted");
        }
        if (invite.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("Invite has expired");
        }

        User user = userRepository.findByEmail(invite.getEmail())
                .orElse(null);

        if (user == null) {
            return new MessageResponse("Please sign up with " + invite.getEmail() + " before accepting this invite");
        }
        if (!user.isEmailVerified()) {
            return new MessageResponse("Please verify your email before accepting this invite");
        }

        houseMemberService.addMember(invite.getHouse(), user, "ACTIVE");
        invite.setAccepted(true);
        houseInviteRepository.save(invite);
        return new MessageResponse("Invite accepted");
    }
}
