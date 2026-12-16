package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.CandidateIntakeSubmission;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface CandidateIntakeSubmissionRepository extends JpaRepository<CandidateIntakeSubmission, Long> {
    List<CandidateIntakeSubmission> findByStatusOrderBySubmittedAtDesc(String status);
    boolean existsByFormIdAndEmailIgnoreCaseAndStatus(Long formId, String email, String status);
}
