package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.Subject;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SubjectRepository extends JpaRepository<Subject, Long> {
    Optional<Subject> findByCode(String code);
    Optional<Subject> findByName(String name);
    boolean existsByCode(String code);
}

