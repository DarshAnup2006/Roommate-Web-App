package com.roommateapp.backend.repository;

import com.roommateapp.backend.model.House;
import org.springframework.data.jpa.repository.JpaRepository;

public interface HouseRepository extends JpaRepository<House, Long> {
}
