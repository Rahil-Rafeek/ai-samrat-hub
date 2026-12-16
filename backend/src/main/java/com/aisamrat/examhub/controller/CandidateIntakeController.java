package com.aisamrat.examhub.controller;

import com.aisamrat.examhub.service.CandidateIntakeService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
public class CandidateIntakeController {

    private final CandidateIntakeService intakeService;

    public CandidateIntakeController(CandidateIntakeService intakeService) {
        this.intakeService = intakeService;
    }

    @GetMapping("/api/admin/intake/form")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<Map<String, Object>> getAdminForm() {
        return ResponseEntity.ok(intakeService.getAdminForm());
    }

    @PutMapping("/api/admin/intake/form")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<?> saveForm(@RequestBody Map<String, Object> payload) {
        try {
            return ResponseEntity.ok(intakeService.saveForm(payload));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/api/admin/intake/form/regenerate-token")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<?> regenerateToken() {
        try {
            return ResponseEntity.ok(intakeService.regenerateToken());
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/api/admin/intake/submissions")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<List<Map<String, Object>>> getPendingSubmissions() {
        return ResponseEntity.ok(intakeService.getPendingSubmissions());
    }

    @PostMapping("/api/admin/intake/submissions/approve")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<?> approveSubmissions(@RequestBody Map<String, Object> payload, Authentication auth) {
        try {
            List<Long> ids = parseIds(payload.get("ids"));
            String adminName = auth != null ? auth.getName() : "admin";
            return ResponseEntity.ok(intakeService.approve(ids, adminName));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/api/admin/intake/submissions/reject")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_CANDIDATES_MANAGE')")
    public ResponseEntity<?> rejectSubmissions(@RequestBody Map<String, Object> payload, Authentication auth) {
        try {
            List<Long> ids = parseIds(payload.get("ids"));
            String adminName = auth != null ? auth.getName() : "admin";
            return ResponseEntity.ok(intakeService.reject(ids, adminName));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/api/public/intake/{token}")
    public ResponseEntity<?> getPublicForm(@PathVariable String token) {
        try {
            return ResponseEntity.ok(intakeService.getPublicForm(token));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(404).body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/api/public/intake/{token}/submit")
    public ResponseEntity<?> submitPublicForm(@PathVariable String token, @RequestBody Map<String, Object> payload) {
        try {
            return ResponseEntity.ok(intakeService.submit(token, payload));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    private List<Long> parseIds(Object raw) {
        if (!(raw instanceof List<?> list)) {
            throw new IllegalArgumentException("Submission IDs must be provided as a list.");
        }
        List<Long> ids = new ArrayList<>();
        for (Object item : list) {
            if (item == null) continue;
            try {
                ids.add(Long.valueOf(item.toString()));
            } catch (NumberFormatException ex) {
                throw new IllegalArgumentException("Submission IDs must be numeric.");
            }
        }
        return ids;
    }
}
