package com.roommateapp.backend.controller;

import com.roommateapp.backend.dto.AcceptInviteRequest;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.service.InviteService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/invites")
@RequiredArgsConstructor
public class InviteController {

    private final InviteService inviteService;

    @PostMapping("/accept")
    public ResponseEntity<MessageResponse> acceptInvite(@RequestBody AcceptInviteRequest request) {
        return ResponseEntity.ok(inviteService.acceptInvite(request));
    }
}
