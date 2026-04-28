package com.roommateapp.backend.service;

import lombok.RequiredArgsConstructor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class EmailService {

    private final JavaMailSender mailSender;

    public void sendVerificationEmail(String to, String code) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(to);
        message.setSubject("Your Nest verification code");
        message.setText("""
                Your Nest verification code is %s.

                This code expires in 10 minutes.
                """.formatted(code));
        mailSender.send(message);
    }

    public void sendHouseInviteEmail(String to, String houseName, String inviteLink) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(to);
        message.setSubject("You were invited to join " + houseName + " on Nest");
        message.setText("""
                You were invited to join %s on Nest.

                Accept the invitation here:
                %s

                This invite expires in 7 days.
                """.formatted(houseName, inviteLink));
        mailSender.send(message);
    }
}
