package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.CodingProblemEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CodingProblemRepository extends JpaRepository<CodingProblemEntity, Long> {
    Optional<CodingProblemEntity> findBySlug(String slug);
    List<CodingProblemEntity> findByActiveTrueOrderByIdDesc();
    List<CodingProblemEntity> findAllByOrderByIdDesc();
}
