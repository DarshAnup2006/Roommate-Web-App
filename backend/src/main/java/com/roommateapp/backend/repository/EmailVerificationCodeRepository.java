package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.EmailVerificationCode;
import com.roommateapp.backend.model.User;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmailVerificationCodeRepository extends JpaRepository<EmailVerificationCode, Long> {
    Optional<EmailVerificationCode> findTopByUserAndUsedFalseOrderByExpiresAtDesc(User user);

    List<EmailVerificationCode> findByUserAndUsedFalse(User user);
}
