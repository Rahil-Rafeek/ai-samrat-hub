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
        int integrity = Math.max(0, 100 - rec.warnings() * 20);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("available", true);
        out.put("attemptUuid", rec.attemptUuid());
        out.put("employeeCode", rec.employeeCode());
        out.put("employeeName", rec.employeeName());
        out.put("examTitle", rec.examTitle());
        out.put("imageBase64", rec.imageBase64());
        out.put("headPosition", rec.headPosition());
        out.put("trackingState", rec.trackingState());
        out.put("warnings", rec.warnings());
        out.put("integrityScore", integrity);
        out.put("updatedAt", rec.updatedAt().toString());
        return out;
    }

    public void removeSnapshot(String attemptUuid) {
        if (attemptUuid != null) {
            snapshotsByAttempt.remove(attemptUuid);
        }
    }
}
