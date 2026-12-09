package com.aisamrat.examhub.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class ProctoringSnapshotService {

    public record SnapshotRecord(
            String attemptUuid,
            String employeeCode,
            String employeeName,
            String examTitle,
            String imageBase64,
            String headPosition,
            String trackingState,
            int warnings,
            Instant updatedAt
    ) {}

    private final Map<String, SnapshotRecord> snapshotsByAttempt = new ConcurrentHashMap<>();

    public void saveSnapshot(
            String attemptUuid,
            String employeeCode,
            String employeeName,
            String examTitle,
            String imageBase64,
            String headPosition,
            String trackingState,
            int warnings) {
        if (attemptUuid == null || attemptUuid.isBlank() || imageBase64 == null || imageBase64.isBlank()) {
            return;
        }
        SnapshotRecord rec = new SnapshotRecord(
                attemptUuid,
                employeeCode != null ? employeeCode : "",
                employeeName != null ? employeeName : "",
                examTitle != null ? examTitle : "",
                imageBase64,
                headPosition != null ? headPosition : "Center • Focused",
                trackingState != null ? trackingState : "FOCUSED",
                warnings,
                Instant.now()
        );
        snapshotsByAttempt.put(attemptUuid, rec);
    }

    public Map<String, Object> getSnapshot(String attemptUuid) {
        SnapshotRecord rec = snapshotsByAttempt.get(attemptUuid);
        if (rec == null) {
            return Map.of("available", false);
        }
        return Map.of(
                "available", true,
                "attemptUuid", rec.attemptUuid(),
                "employeeCode", rec.employeeCode(),
                "employeeName", rec.employeeName(),
                "examTitle", rec.examTitle(),
                "imageBase64", rec.imageBase64(),
                "headPosition", rec.headPosition(),
                "trackingState", rec.trackingState(),
                "warnings", rec.warnings(),
                "updatedAt", rec.updatedAt().toString()
        );
    }

    public void removeSnapshot(String attemptUuid) {
        if (attemptUuid != null) {
            snapshotsByAttempt.remove(attemptUuid);
        }
    }
}
