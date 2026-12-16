package com.aisamrat.examhub.controller;

import com.aisamrat.examhub.dto.CodeExecutionRequest;
import com.aisamrat.examhub.dto.CodeExecutionResponse;
import com.aisamrat.examhub.service.CodeExecutionService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/coding")
@CrossOrigin(origins = "*")
public class CodeExecutionController {

    private final CodeExecutionService codeExecutionService;

    public CodeExecutionController(CodeExecutionService codeExecutionService) {
        this.codeExecutionService = codeExecutionService;
    }

    @GetMapping("/problems")
    public ResponseEntity<List<CodeExecutionService.CodingProblem>> getCodingProblems(Authentication authentication) {
        String username = authentication != null ? authentication.getName() : null;
        boolean isAdmin = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().contains("SUPER_ADMIN") || a.getAuthority().contains("EVALUATOR"));
        if (!isAdmin && !codeExecutionService.isCodingExamOpen()) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(codeExecutionService.getProblemsForUser(username, isAdmin));
    }

    @GetMapping("/status")
    public ResponseEntity<java.util.Map<String, Object>> getCodingExamStatus() {
        return ResponseEntity.ok(java.util.Map.of("active", codeExecutionService.isCodingExamOpen()));
    }

    @PostMapping("/start")
    public ResponseEntity<?> startCodingAssessment(Authentication authentication) {
        try {
            String username = authentication != null ? authentication.getName() : "guest";
            return ResponseEntity.ok(codeExecutionService.startCodingAssessment(username));
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/violation")
    public ResponseEntity<?> recordCodingViolation(
            @RequestBody java.util.Map<String, String> payload,
            Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(401).build();
        }
        try {
            String attemptUuid = payload.get("attemptUuid");
            if (attemptUuid == null || attemptUuid.isBlank()) {
                return ResponseEntity.badRequest().body(java.util.Map.of("message", "No active coding attempt was found. Return to the assessment dashboard and start the exam again."));
            }
            com.aisamrat.examhub.enums.IntegrityEventType eventType =
                    com.aisamrat.examhub.enums.IntegrityEventType.valueOf(payload.getOrDefault("eventType", ""));
            return ResponseEntity.ok(codeExecutionService.recordCodingViolation(authentication.getName(), attemptUuid, eventType));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/drafts")
    public ResponseEntity<?> saveCodingDrafts(@RequestBody java.util.Map<String, Object> payload,
            Authentication authentication) {
        if (authentication == null || authentication.getName() == null) return ResponseEntity.status(401).build();
        String attemptUuid = payload.get("attemptUuid") == null ? "" : payload.get("attemptUuid").toString();
        java.util.Map<String, String> drafts = new java.util.HashMap<>();
        if (payload.get("drafts") instanceof java.util.Map<?, ?> rawDrafts) {
            rawDrafts.forEach((key, value) -> {
                if (key != null && value != null) drafts.put(key.toString(), value.toString());
            });
        }
        try {
            return ResponseEntity.ok(codeExecutionService.saveCodingDrafts(authentication.getName(), attemptUuid, drafts));
        } catch (IllegalArgumentException | IllegalStateException ex) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/problems/{id}")
    public ResponseEntity<CodeExecutionService.CodingProblem> getProblemById(@PathVariable String id) {
        CodeExecutionService.CodingProblem problem = codeExecutionService.getProblem(id);
        if (problem == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(problem);
    }

    @PostMapping("/execute")
    public ResponseEntity<CodeExecutionResponse> executeCode(
            @RequestBody CodeExecutionRequest request,
            Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "guest";
        return ResponseEntity.ok(codeExecutionService.executeCode(request, username));
    }

    @GetMapping("/submissions")
    public ResponseEntity<List<CodeExecutionService.CodingSubmissionRecord>> getSubmissions(
            @RequestParam(required = false) String problemId,
            Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "guest";
        return ResponseEntity.ok(codeExecutionService.getSubmissions(username, problemId));
    }

    @PostMapping("/finalize")
    public ResponseEntity<?> finalizeCodingAssessment(
            @RequestBody(required = false) java.util.Map<String, Object> payload,
            Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "guest";
        return ResponseEntity.ok(codeExecutionService.finalizeCodingAssessment(username, payload));
    }
}
