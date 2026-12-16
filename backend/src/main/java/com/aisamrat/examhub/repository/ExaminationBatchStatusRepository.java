package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.ExaminationBatchStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ExaminationBatchStatusRepository extends JpaRepository<ExaminationBatchStatus, Long> {
    List<ExaminationBatchStatus> findByExaminationIdOrderByBatchKeyAsc(Long examinationId);
    Optional<ExaminationBatchStatus> findByExaminationIdAndBatchKey(Long examinationId, String batchKey);
}
