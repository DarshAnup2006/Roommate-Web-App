package com.roommateapp.backend.service;

import com.roommateapp.backend.config.JwtUtil;
import com.roommateapp.backend.dto.AuthRequest;
import com.roommateapp.backend.dto.AuthResponse;
import com.roommateapp.backend.dto.MessageResponse;
import com.roommateapp.backend.dto.ResendVerificationRequest;
import com.roommateapp.backend.dto.SignupRequest;
import com.roommateapp.backend.dto.UserResponse;
import com.roommateapp.backend.dto.VerifyEmailRequest;
import com.roommateapp.backend.model.EmailVerificationCode;
import com.roommateapp.backend.model.User;
import com.roommateapp.backend.repository.EmailVerificationCodeRepository;
import com.roommateapp.backend.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.Random;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtUtil jwtUtil;
    private final EmailVerificationCodeRepository verificationCodeRepository;
    private final EmailService emailService;
    private final Random random = new Random();

    public AuthResponse signup(SignupRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new IllegalArgumentException("Email is already registered");
        }

        User user = User.builder()
                .name(request.getName())
                .email(request.getEmail())
                .password(passwordEncoder.encode(request.getPassword()))
                .emailVerified(true)
                .build();

        User savedUser = userRepository.save(user);
        String token = jwtUtil.generateToken(savedUser.getEmail());
        return new AuthResponse(token, UserResponse.from(savedUser));
    }

    public AuthResponse login(AuthRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
        );

        User user = userRepository.findByEmail(request.getEmail())
                .orElseThrow(() -> new IllegalArgumentException("Invalid email or password"));
        if (!user.isEmailVerified()) {
            throw new IllegalArgumentException("Email verification required");
        }
        String token = jwtUtil.generateToken(user.getEmail());
        return new AuthResponse(token, UserResponse.from(user));
    }

    public AuthResponse verifyEmail(VerifyEmailRequest request) {
        User user = userRepository.findByEmail(request.getEmail())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        EmailVerificationCode verificationCode = verificationCodeRepository
                .findTopByUserAndUsedFalseOrderByExpiresAtDesc(user)
                .orElseThrow(() -> new IllegalArgumentException("No active verification code found"));

        if (verificationCode.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("Verification code has expired");
        }
        if (!verificationCode.getCode().equals(request.getCode())) {
            throw new IllegalArgumentException("Invalid verification code");
        }

        verificationCode.setUsed(true);
        verificationCodeRepository.save(verificationCode);

        user.setEmailVerified(true);
        User savedUser = userRepository.save(user);

        String token = jwtUtil.generateToken(savedUser.getEmail());
        return new AuthResponse(token, UserResponse.from(savedUser));
    }

    public MessageResponse resendVerification(ResendVerificationRequest request) {
        User user = userRepository.findByEmail(request.getEmail())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (user.isEmailVerified()) {
            return new MessageResponse("Email is already verified");
        }

        verificationCodeRepository.findByUserAndUsedFalse(user).forEach(code -> {
            code.setUsed(true);
            verificationCodeRepository.save(code);
        });
        createAndSendVerificationCode(user);
        return new MessageResponse("Verification code sent");
    }

    private void createAndSendVerificationCode(User user) {
        String code = String.format("%06d", random.nextInt(1_000_000));
        verificationCodeRepository.save(EmailVerificationCode.builder()
                .user(user)
                .code(code)
                .expiresAt(LocalDateTime.now().plusMinutes(10))
                .used(false)
                .build());
        emailService.sendVerificationEmail(user.getEmail(), code);
    }
}
