package com.roommateapp.backend.controller;

import com.roommateapp.backend.dto.InviteResponse;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.service.InviteService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/invites")
@RequiredArgsConstructor
public class InviteController {

    private final InviteService inviteService;

    @GetMapping
    public ResponseEntity<List<InviteResponse>> getInvites() {
        return ResponseEntity.ok(inviteService.getCurrentUserInvites());
    }

    @PostMapping("/{inviteId}/accept")
    public ResponseEntity<MessageResponse> acceptInvite(@PathVariable Long inviteId) {
        return ResponseEntity.ok(inviteService.acceptInvite(inviteId));
    }

    @PostMapping("/{inviteId}/decline")
    public ResponseEntity<MessageResponse> declineInvite(@PathVariable Long inviteId) {
        return ResponseEntity.ok(inviteService.declineInvite(inviteId));
    }
}
