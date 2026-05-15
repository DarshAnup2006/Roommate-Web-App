package com.roommateapp.backend.service;

import java.util.Arrays;
import java.util.Map;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.MailSendException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class EmailService {

    private final RestClient restClient = RestClient.create("https://api.resend.com");

    @Value("${resend.api-key:}")
    private String resendApiKey;

    @Value("${app.email.from:Nest <onboarding@resend.dev>}")
    private String fromEmail;

    public void sendVerificationEmail(String to, String code) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(to);
        message.setSubject("Your Nest verification code");
        message.setText("""
                Your Nest verification code is %s.

                This code expires in 10 minutes.
                """.formatted(code));
        send(message);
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
        send(message);
    }

    private void send(SimpleMailMessage message) {
        if (!StringUtils.hasText(resendApiKey)) {
            throw new MailSendException("RESEND_API_KEY is not configured");
        }

        try {
            restClient.post()
                    .uri("/emails")
                    .header("Authorization", "Bearer " + resendApiKey)
                    .body(Map.of(
                            "from", fromEmail,
                            "to", Arrays.asList(message.getTo()),
                            "subject", message.getSubject(),
                            "text", message.getText()
                    ))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException ex) {
            throw new MailSendException("Resend email API request failed", ex);
        }
    }
}
