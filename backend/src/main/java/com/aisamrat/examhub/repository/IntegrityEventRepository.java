package com.aisamrat.examhub.repository;

import com.aisamrat.examhub.entity.IntegrityEvent;
import com.aisamrat.examhub.enums.IntegrityEventType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface IntegrityEventRepository extends JpaRepository<IntegrityEvent, Long> {
    List<IntegrityEvent> findByAttemptIdOrderByTimestampAsc(Long attemptId);
    List<IntegrityEvent> findByAttemptIdAndIdGreaterThanAndEventTypeInOrderByIdAsc(Long attemptId, Long id, List<IntegrityEventType> eventTypes);
    long countByAttemptIdAndEventType(Long attemptId, IntegrityEventType eventType);
    void deleteByAttemptId(Long attemptId);
}

