package com.aisamrat.examhub.controller;

import com.aisamrat.examhub.enums.AttemptStatus;
import com.aisamrat.examhub.repository.ExaminationAttemptRepository;
import com.aisamrat.examhub.service.ProctoringSnapshotService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/proctoring")
@CrossOrigin(origins = "*")
public class ProctoringController {

    private final ProctoringSnapshotService snapshotService;
    private final ExaminationAttemptRepository attemptRepository;

    public ProctoringController(
            ProctoringSnapshotService snapshotService,
            ExaminationAttemptRepository attemptRepository) {
        this.snapshotService = snapshotService;
        this.attemptRepository = attemptRepository;
    }

    @PostMapping("/snapshot")
    public ResponseEntity<Map<String, Object>> uploadSnapshot(@RequestBody Map<String, Object> payload) {
        String attemptUuid = payload.get("attemptUuid") != null ? payload.get("attemptUuid").toString() : "";
        String employeeCode = payload.get("employeeCode") != null ? payload.get("employeeCode").toString() : "";
        String employeeName = payload.get("employeeName") != null ? payload.get("employeeName").toString() : "";
        String examTitle = payload.get("examTitle") != null ? payload.get("examTitle").toString() : "";
        String imageBase64 = payload.get("imageBase64") != null ? payload.get("imageBase64").toString() : "";
        String headPosition = payload.get("headPosition") != null ? payload.get("headPosition").toString() : "Center • Focused";
        String trackingState = payload.get("trackingState") != null ? payload.get("trackingState").toString() : "FOCUSED";
        int warnings = payload.get("warnings") instanceof Number n ? n.intValue() : 0;

        snapshotService.saveSnapshot(
                attemptUuid, employeeCode, employeeName, examTitle,
                imageBase64, headPosition, trackingState, warnings
        );

        if (!attemptUuid.isBlank()) {
            attemptRepository.findByAttemptUuid(attemptUuid).ifPresent(attempt -> {
                if (attempt.getStatus() == AttemptStatus.IN_PROGRESS && attempt.getTabSwitchViolations() != warnings) {
                    attempt.setTabSwitchViolations(warnings);
                    attempt.setIntegrityScore(Math.max(0.0, 100.0 - warnings * 20.0));
                    attemptRepository.save(attempt);
                }
            });
        }

        return ResponseEntity.ok(Map.of("success", true));
    }
}
