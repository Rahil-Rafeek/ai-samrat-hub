package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.EvaluationAudit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EvaluationAuditRepository extends JpaRepository<EvaluationAudit, Long> {
    List<EvaluationAudit> findBySubmissionIdOrderByTimestampDesc(Long submissionId);
}

