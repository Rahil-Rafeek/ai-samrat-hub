package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.Examination;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ExaminationRepository extends JpaRepository<Examination, Long> {
    Optional<Examination> findByCode(String code);
    List<Examination> findByIsActiveTrue();
    List<Examination> findBySubject(String subject);
}

