package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.CandidateIntakeForm;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface CandidateIntakeFormRepository extends JpaRepository<CandidateIntakeForm, Long> {
    Optional<CandidateIntakeForm> findFirstByOrderByIdAsc();
    Optional<CandidateIntakeForm> findByPublicToken(String publicToken);
}
