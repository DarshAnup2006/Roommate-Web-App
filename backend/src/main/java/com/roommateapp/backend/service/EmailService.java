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

    private final RestClient restClient = RestClient.create("https://api.brevo.com/v3");

    @Value("${brevo.api-key:}")
    private String brevoApiKey;

    @Value("${app.email.from:}")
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
        if (!StringUtils.hasText(brevoApiKey)) {
            throw new MailSendException("BREVO_API_KEY is not configured");
        }
        Sender sender = parseSender();
        if (!StringUtils.hasText(sender.email())) {
            throw new MailSendException("EMAIL_FROM is not configured");
        }

        try {
            restClient.post()
                    .uri("/smtp/email")
                    .header("api-key", brevoApiKey)
                    .body(Map.of(
                            "sender", Map.of("name", sender.name(), "email", sender.email()),
                            "to", Arrays.stream(message.getTo())
                                    .map(email -> Map.of("email", email))
                                    .toList(),
                            "subject", message.getSubject(),
                            "textContent", message.getText()
                    ))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException ex) {
            throw new MailSendException("Brevo email API request failed", ex);
        }
    }

    private Sender parseSender() {
        String value = fromEmail.trim();
        int open = value.lastIndexOf('<');
        int close = value.lastIndexOf('>');
        if (open >= 0 && close > open) {
            String name = value.substring(0, open).trim();
            String email = value.substring(open + 1, close).trim();
            return new Sender(StringUtils.hasText(name) ? name : "Nest", email);
        }
        return new Sender("Nest", value);
    }

    private record Sender(String name, String email) {}
}
