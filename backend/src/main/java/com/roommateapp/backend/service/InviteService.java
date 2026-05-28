package com.roommateapp.backend.service;

import com.roommateapp.backend.dto.InviteResponse;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.model.HouseInvite;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.HouseInviteRepository;
import java.time.LocalDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class InviteService {

    private final HouseInviteRepository houseInviteRepository;
    private final HouseMemberService houseMemberService;
    private final CurrentUserService currentUserService;

    public List<InviteResponse> getCurrentUserInvites() {
        User user = currentUserService.getCurrentUser();
        return houseInviteRepository.findByEmailAndAcceptedFalse(user.getEmail().trim().toLowerCase())
                .stream()
                .filter(invite -> invite.getExpiresAt() == null || invite.getExpiresAt().isAfter(LocalDateTime.now()))
                .map(InviteResponse::from)
                .toList();
    }

    public MessageResponse acceptInvite(Long inviteId) {
        User user = currentUserService.getCurrentUser();
        HouseInvite invite = getCurrentUserInvite(inviteId, user);

        if (invite.isAccepted()) {
            return new MessageResponse("Invite already accepted");
        }
        if (invite.getExpiresAt() != null && invite.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("Invite has expired");
        }

        houseMemberService.addMember(invite.getHouse(), user, "ACTIVE");
        invite.setAccepted(true);
        houseInviteRepository.save(invite);
        return new MessageResponse("Invite accepted");
    }

    public MessageResponse declineInvite(Long inviteId) {
        User user = currentUserService.getCurrentUser();
        HouseInvite invite = getCurrentUserInvite(inviteId, user);
        houseInviteRepository.delete(invite);
        return new MessageResponse("Invite declined");
    }

    private HouseInvite getCurrentUserInvite(Long inviteId, User user) {
        return houseInviteRepository.findByIdAndEmail(inviteId, user.getEmail().trim().toLowerCase())
                .orElseThrow(() -> new IllegalArgumentException("Invite not found"));
    }
}
