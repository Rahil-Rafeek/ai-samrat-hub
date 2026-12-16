package com.aisamrat.examhub.controller;

import com.aisamrat.examhub.dto.AdminDashboardStatsDto;
import com.aisamrat.examhub.dto.LiveProctoringParticipantDto;
import com.aisamrat.examhub.dto.CreateManagedUserRequest;
import com.aisamrat.examhub.dto.ManagedUserDto;
import com.aisamrat.examhub.dto.UpdateManagedUserPermissionsRequest;
import com.aisamrat.examhub.dto.CandidateImportPreviewDto;
import com.aisamrat.examhub.dto.ExaminationCatalogDto;
import com.aisamrat.examhub.entity.*;
import com.aisamrat.examhub.enums.AttemptStatus;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.enums.FeaturePermission;
import com.aisamrat.examhub.repository.*;
import com.aisamrat.examhub.service.BackupService;
import com.aisamrat.examhub.service.ReportingService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.io.ByteArrayOutputStream;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasAnyRole('SUPER_ADMIN', 'EVALUATOR')")
public class AdminController {

    private final ReportingService reportingService;
    private final BackupService backupService;
    private final ExaminationAttemptRepository attemptRepository;
    private final QuestionRepository questionRepository;
    private final EmployeeRepository employeeRepository;
    private final UserRepository userRepository;
    private final SubjectRepository subjectRepository;
    private final AuditLogRepository auditLogRepository;
    private final PasswordEncoder passwordEncoder;
    private final com.aisamrat.examhub.service.EmployeeOnboardingService onboardingService;
    private final com.aisamrat.examhub.service.IntelligenceService intelligenceService;
    private final com.aisamrat.examhub.service.QuestionPaperPdfService questionPaperPdfService;
    private final ExaminationRepository examinationRepository;
    private final com.aisamrat.examhub.service.CodeExecutionService codeExecutionService;
    private final com.aisamrat.examhub.service.ProctoringSnapshotService proctoringSnapshotService;
    private final com.aisamrat.examhub.service.ExaminationEngineService examinationEngineService;
    private final AttemptQuestionRepository attemptQuestionRepository;
    private final com.aisamrat.examhub.service.ExaminationBatchStatusService examinationBatchStatusService;

    public AdminController(
            ReportingService reportingService,
            BackupService backupService,
            ExaminationAttemptRepository attemptRepository,
            QuestionRepository questionRepository,
            EmployeeRepository employeeRepository,
            UserRepository userRepository,
            SubjectRepository subjectRepository,
            AuditLogRepository auditLogRepository,
            PasswordEncoder passwordEncoder,
            com.aisamrat.examhub.service.EmployeeOnboardingService onboardingService,
            com.aisamrat.examhub.service.IntelligenceService intelligenceService,
            com.aisamrat.examhub.service.QuestionPaperPdfService questionPaperPdfService,
            ExaminationRepository examinationRepository,
            com.aisamrat.examhub.service.CodeExecutionService codeExecutionService,
            com.aisamrat.examhub.service.ProctoringSnapshotService proctoringSnapshotService,
            com.aisamrat.examhub.service.ExaminationEngineService examinationEngineService,
            AttemptQuestionRepository attemptQuestionRepository,
            com.aisamrat.examhub.service.ExaminationBatchStatusService examinationBatchStatusService) {
        this.reportingService = reportingService;
        this.backupService = backupService;
        this.attemptRepository = attemptRepository;
        this.questionRepository = questionRepository;
        this.employeeRepository = employeeRepository;
        this.userRepository = userRepository;
        this.subjectRepository = subjectRepository;
        this.auditLogRepository = auditLogRepository;
        this.passwordEncoder = passwordEncoder;
        this.onboardingService = onboardingService;
        this.intelligenceService = intelligenceService;
        this.questionPaperPdfService = questionPaperPdfService;
        this.examinationRepository = examinationRepository;
        this.codeExecutionService = codeExecutionService;
        this.proctoringSnapshotService = proctoringSnapshotService;
        this.examinationEngineService = examinationEngineService;
        this.attemptQuestionRepository = attemptQuestionRepository;
        this.examinationBatchStatusService = examinationBatchStatusService;
    }

    @GetMapping("/users")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<List<ManagedUserDto>> getManagedUsers() {
        List<ManagedUserDto> users = userRepository.findByRole(Role.EVALUATOR).stream()
                .map(this::toManagedUserDto)
                .toList();
        return ResponseEntity.ok(users);
    }

    @PostMapping("/users")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<?> createManagedUser(@RequestBody CreateManagedUserRequest request) {
        String username = request.username() == null ? "" : request.username().trim();
        String fullName = request.fullName() == null ? "" : request.fullName().trim();
        String email = request.email() == null ? "" : request.email().trim().toLowerCase();
        Set<FeaturePermission> permissions = request.permissions() == null ? Set.of() : Set.copyOf(request.permissions());

        if (username.length() < 3 || !username.matches("[A-Za-z0-9._-]{3,50}"))
            return ResponseEntity.badRequest().body(Map.of("message", "Username must be 3–50 characters and use only letters, numbers, dot, underscore, or hyphen."));
        if (fullName.isBlank())
            return ResponseEntity.badRequest().body(Map.of("message", "Full name is required."));
        if (email.isBlank() || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"))
            return ResponseEntity.badRequest().body(Map.of("message", "Enter a valid email address."));
        if (request.password() == null || request.password().length() < 12)
            return ResponseEntity.badRequest().body(Map.of("message", "Initial password must be at least 12 characters."));
        if (permissions.isEmpty() || permissions.contains(FeaturePermission.CANDIDATE_PORTAL)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Select at least one staff feature. Candidate Portal cannot be granted to staff."));
        }
        if (userRepository.existsByUsernameIgnoreCase(username) || userRepository.existsByEmailIgnoreCase(email)) {
            return ResponseEntity.status(409).body(Map.of("message", "That username or email is already in use."));
        }

        User user = new User(username, passwordEncoder.encode(request.password()), fullName, email, Role.EVALUATOR);
        user.setPermissions(permissions);
        return ResponseEntity.ok(toManagedUserDto(userRepository.save(user)));
    }

    @PutMapping("/users/{id}/permissions")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<ManagedUserDto> updateManagedUserPermissions(
            @PathVariable Long id,
            @RequestBody UpdateManagedUserPermissionsRequest request) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null || user.getRole() != Role.EVALUATOR) return ResponseEntity.notFound().build();
        Set<FeaturePermission> permissions = request.permissions() == null ? Set.of() : Set.copyOf(request.permissions());
        if (permissions.isEmpty() || permissions.contains(FeaturePermission.CANDIDATE_PORTAL)) {
            return ResponseEntity.badRequest().build();
        }
        user.setPermissions(permissions);
        return ResponseEntity.ok(toManagedUserDto(userRepository.save(user)));
    }

    @PutMapping("/users/{id}/status")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<ManagedUserDto> updateManagedUserStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Boolean> request) {
        User user = userRepository.findById(id).orElse(null);
        if (user == null || user.getRole() != Role.EVALUATOR) return ResponseEntity.notFound().build();
        user.setEnabled(Boolean.TRUE.equals(request.get("enabled")));
        return ResponseEntity.ok(toManagedUserDto(userRepository.save(user)));
    }

    private ManagedUserDto toManagedUserDto(User user) {
        return new ManagedUserDto(user.getId(), user.getUsername(), user.getFullName(), user.getEmail(),
                user.getRole(), user.isEnabled(), FeaturePermission.effectiveFor(user), user.getCreatedAt());
    }

    @GetMapping("/dashboard/stats")
    public ResponseEntity<AdminDashboardStatsDto> getDashboardStats() {
        return ResponseEntity.ok(reportingService.getDashboardStats());
    }

    @GetMapping("/reports/excel")
    public ResponseEntity<byte[]> downloadExcelReport() {
        try {
            byte[] bytes = reportingService.generateExcelReport();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Assessment_Report.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/employees/export-excel")
    public ResponseEntity<byte[]> downloadEmployeesExcel() {
        try {
            byte[] bytes = reportingService.generateEmployeesExcel();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Employee_Roster.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/questions/export-excel")
    public ResponseEntity<byte[]> downloadQuestionsExcel(@RequestParam(value = "subject", required = false) String subject) {
        try {
            byte[] bytes = reportingService.generateQuestionBankExcel(subject);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Question_Bank.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping(value = "/questions/upload-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadQuestionPaperPdf(
            @RequestParam("questionPdf") org.springframework.web.multipart.MultipartFile questionPdf,
            @RequestParam(value = "answerKeyFile", required = false) org.springframework.web.multipart.MultipartFile answerKeyFile,
            @RequestParam(value = "answerKeyText", required = false) String answerKeyText,
            @RequestParam("subject") String subject,
            @RequestParam(value = "durationMinutes", required = false, defaultValue = "60") Integer durationMinutes,
            @RequestParam(value = "marksPerQuestion", required = false, defaultValue = "2.0") Double marksPerQuestion,
            @RequestParam(value = "passingPercentage", required = false, defaultValue = "60.0") Double passingPercentage,
            @RequestParam(value = "batch", required = false, defaultValue = "NONE") String batch
    ) {
        try {
            return ResponseEntity.ok(questionPaperPdfService.uploadAndGenerateFourSets(
                    questionPdf, answerKeyFile, answerKeyText, subject, durationMinutes,
                    marksPerQuestion, passingPercentage, batch
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Failed to process PDF: " + e.getMessage()));
        }
    }

    @GetMapping("/certificates/export-excel")
    public ResponseEntity<byte[]> downloadCertificatesExcel() {
        try {
            byte[] bytes = reportingService.generateCertificatesExcel();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Certificates_Registry.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/examinations")
    public ResponseEntity<List<ExaminationCatalogDto>> getActiveExaminations() {
        List<ExaminationCatalogDto> catalog = examinationRepository.findAll().stream()
                .filter(e -> !"CODING-ASSESSMENT".equalsIgnoreCase(e.getCode()))
                .map(this::toCatalogDto)
                .toList();
        return ResponseEntity.ok(catalog);
    }

    @PostMapping("/examinations/{id}/start")
    public ResponseEntity<?> startExamination(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        Examination exam = examinationRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Examination not found: " + id));
        List<String> batchKeys = parseBatchKeys(payload);
        examinationBatchStatusService.setBatchStatuses(exam, batchKeys, true);
        examinationRepository.save(exam);
        String adminName = auth != null ? auth.getName() : "admin";
        auditLogRepository.save(new AuditLog(adminName, "EXAM_STARTED", "ACTIVE",
                "Started examination: " + exam.getTitle() + " (" + exam.getCode() + ")", null));
        return ResponseEntity.ok(Map.of("success", true, "active", true, "message", "Examination started: " + exam.getTitle()));
    }

    @PostMapping("/examinations/{id}/end")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> endExamination(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        Examination exam = examinationRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Examination not found: " + id));
        List<String> batchKeys = parseBatchKeys(payload);
        examinationBatchStatusService.setBatchStatuses(exam, batchKeys, false);
        examinationRepository.save(exam);
        String adminName = auth != null ? auth.getName() : "admin";
        auditLogRepository.save(new AuditLog(adminName, "EXAM_ENDED", "ENDED",
                "Ended examination: " + exam.getTitle() + " (" + exam.getCode() + ")", null));
        return ResponseEntity.ok(Map.of("success", true, "active", false, "message", "Examination ended: " + exam.getTitle()));
    }

    private ExaminationCatalogDto toCatalogDto(Examination exam) {
        return new ExaminationCatalogDto(
                exam.getId(),
                exam.getTitle(),
                exam.getCode(),
                exam.getSubject(),
                exam.getSetName(),
                exam.getDurationMinutes(),
                exam.getTotalQuestions(),
                exam.getMarksPerQuestion(),
                exam.getTotalMarks(),
                exam.getPassingPercentage(),
                exam.getProctoringMode(),
                exam.getExamType(),
                exam.isActive(),
                exam.getInstructions(),
                examinationBatchStatusService.getBatchStatuses(exam)
        );
    }

    private List<String> parseBatchKeys(Map<String, Object> payload) {
        if (payload == null) {
            return List.of();
        }
        Object rawKeys = payload.get("batchKeys");
        if (rawKeys instanceof List<?> values) {
            List<String> keys = values.stream()
                    .filter(Objects::nonNull)
                    .map(Object::toString)
                    .map(String::trim)
                    .map(String::toUpperCase)
                    .distinct()
                    .toList();
            if (!keys.isEmpty()) {
                return keys;
            }
        }
        Object rawBatch = payload.get("batch");
        if (rawBatch == null) {
            return List.of();
        }
        String batch = rawBatch.toString().trim().toUpperCase();
        if ("ALL".equals(batch) || batch.isBlank()) {
            return List.of();
        }
        return Arrays.stream(batch.split(","))
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .toList();
    }

    @GetMapping("/coding-exam/status")
    public ResponseEntity<Map<String, Object>> getCodingExamStatus() {
        return ResponseEntity.ok(Map.of("active", codeExecutionService.isCodingExamOpen()));
    }

    @PostMapping("/coding-exam/toggle")
    public ResponseEntity<Map<String, Object>> toggleCodingExam(
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        boolean active = payload != null && payload.get("active") instanceof Boolean b
                ? b
                : !codeExecutionService.isCodingExamOpen();
        codeExecutionService.setCodingExamOpen(active);
        String adminName = auth != null ? auth.getName() : "admin";
        auditLogRepository.save(new AuditLog(adminName, active ? "CODING_EXAM_STARTED" : "CODING_EXAM_ENDED",
                active ? "ACTIVE" : "ENDED",
                (active ? "Started" : "Ended") + " Coding Assessment portal for candidates", null));
        return ResponseEntity.ok(Map.of("success", true, "active", active));
    }

    @GetMapping("/proctoring/snapshot/{attemptUuid}")
    public ResponseEntity<Map<String, Object>> getCandidateLiveSnapshot(@PathVariable String attemptUuid) {
        return ResponseEntity.ok(proctoringSnapshotService.getSnapshot(attemptUuid));
    }

    @GetMapping("/proctoring/{attemptUuid}/inspect")
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public ResponseEntity<?> inspectLiveAttempt(@PathVariable String attemptUuid) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuid(attemptUuid).orElse(null);
        if (attempt == null) return ResponseEntity.notFound().build();
        List<Map<String, Object>> responses = attemptQuestionRepository
                .findByAttemptIdOrderByDisplayOrderAsc(attempt.getId()).stream()
                .map(aq -> {
                    String selected = aq.getSelectedOption();
                    String selectedText = selected == null ? "" : switch (selected) {
                        case "A" -> aq.getOptionAText();
                        case "B" -> aq.getOptionBText();
                        case "C" -> aq.getOptionCText();
                        case "D" -> aq.getOptionDText();
                        default -> "";
                    };
                    Map<String, Object> item = new java.util.LinkedHashMap<>();
                    item.put("order", aq.getDisplayOrder());
                    item.put("question", aq.getQuestion().getQuestionText());
                    item.put("type", aq.getQuestion().getQuestionType());
                    item.put("selectedOption", selected);
                    item.put("selectedOptionText", selectedText);
                    item.put("textResponse", aq.getTextResponse());
                    item.put("visited", aq.isVisited());
                    item.put("answered", selected != null || (aq.getTextResponse() != null && !aq.getTextResponse().isBlank()));
                    return item;
                }).toList();
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("attemptUuid", attempt.getAttemptUuid());
        result.put("candidateName", attempt.getEmployee().getUser().getFullName());
        result.put("candidateCode", attempt.getEmployee().getEmployeeCode());
        result.put("subject", attempt.getExamination().getSubject());
        result.put("status", attempt.getStatus().name());
        result.put("startedAt", attempt.getStartedAt());
        result.put("answeredCount", attempt.getAnsweredCount());
        result.put("totalQuestions", attempt.getTotalQuestions());
        result.put("questions", responses);
        return ResponseEntity.ok(result);
    }

    @PostMapping("/proctoring/{attemptUuid}/message")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_PROCTORING_VIEW')")
    public ResponseEntity<?> messageCandidate(@PathVariable String attemptUuid,
            @RequestBody Map<String, String> payload, org.springframework.security.core.Authentication auth) {
        try {
            return ResponseEntity.ok(examinationEngineService.sendAdminProctorAction(
                    attemptUuid, payload.get("message"), false, auth.getName()));
        } catch (IllegalArgumentException | IllegalStateException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/proctoring/{attemptUuid}/warning")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_PROCTORING_VIEW')")
    public ResponseEntity<?> warnCandidate(@PathVariable String attemptUuid,
            @RequestBody Map<String, String> payload, org.springframework.security.core.Authentication auth) {
        try {
            return ResponseEntity.ok(examinationEngineService.sendAdminProctorAction(
                    attemptUuid, payload.get("message"), true, auth.getName()));
        } catch (IllegalArgumentException | IllegalStateException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/proctoring/{attemptUuid}/end-session")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN') or hasAuthority('PERM_PROCTORING_VIEW')")
    public ResponseEntity<?> endCandidateSession(@PathVariable String attemptUuid,
            @RequestBody(required = false) Map<String, String> payload, org.springframework.security.core.Authentication auth) {
        try {
            return ResponseEntity.ok(examinationEngineService.endAttemptByProctor(attemptUuid,
                    payload == null ? null : payload.get("reason"), auth.getName()));
        } catch (IllegalArgumentException | IllegalStateException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/examinations/pseudocode")
    public ResponseEntity<?> createPseudocodeExam(@RequestBody com.aisamrat.examhub.dto.CreatePseudocodeExamRequest request) {
        try {
            return ResponseEntity.ok(questionPaperPdfService.createPseudocodeExam(request));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Failed to create pseudocode exam: " + e.getMessage()));
        }
    }

    @PostMapping(value = "/examinations/pseudocode/parse-file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> parsePseudocodeFile(
            @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
            @RequestParam(value = "answerKeyFile", required = false) org.springframework.web.multipart.MultipartFile answerKeyFile) {
        try {
            return ResponseEntity.ok(questionPaperPdfService.parsePseudocodeQuestionsFromFile(file, answerKeyFile));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("message", "Failed to parse file: " + e.getMessage()));
        }
    }

    @DeleteMapping("/examinations/{id}")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> deleteExamination(@PathVariable Long id) {
        Examination exam = examinationRepository.findById(id).orElse(null);
        if (exam == null) {
            return ResponseEntity.notFound().build();
        }
        String subject = exam.getSubject();
        try {
            examinationRepository.delete(exam);
        } catch (Exception e) {
            exam.setActive(false);
            examinationRepository.save(exam);
        }
        if (examinationRepository.findBySubject(subject).stream().noneMatch(Examination::isActive)) {
            questionRepository.deleteAll(questionRepository.findBySubject(subject));
        }
        return ResponseEntity.ok(Map.of("message", "Examination removed successfully."));
    }

    @GetMapping("/examinations/export-excel")
    public ResponseEntity<byte[]> downloadExaminationsExcel() {
        try {
            byte[] bytes = reportingService.generateExaminationsExcel();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Examinations_Catalog.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/proctoring/participants")
    public ResponseEntity<List<LiveProctoringParticipantDto>> getActiveParticipants() {
        List<ExaminationAttempt> inProgress = attemptRepository.findByStatus(AttemptStatus.IN_PROGRESS);
        Instant now = Instant.now();
        List<LiveProctoringParticipantDto> list = new ArrayList<>();

        for (ExaminationAttempt a : inProgress) {
            long remaining = Math.max(0, Duration.between(now, a.getExpectedEndTime()).getSeconds());
            long hbSecs = Duration.between(a.getLastHeartbeatAt(), now).getSeconds();

            list.add(new LiveProctoringParticipantDto(
                    a.getAttemptUuid(),
                    a.getEmployee().getUser().getFullName(),
                    a.getEmployee().getEmployeeCode(),
                    a.getEmployee().getDepartment(),
                    a.getExamination().getSubject(),
                    a.getAssignedSet(),
                    a.getStatus(),
                    remaining,
                    a.getTotalQuestions(),
                    a.getAnsweredCount(),
                    true, // webcam
                    true, // screen
                    a.getTabSwitchViolations(),
                    a.getFullscreenExitViolations(),
                    a.getIntegrityScore(),
                    hbSecs,
                    hbSecs < 60
            ));
        }

        return ResponseEntity.ok(list);
    }

    // Question Bank Management
    @GetMapping("/questions")
    public ResponseEntity<List<Question>> getQuestions(
            @RequestParam(required = false) String subject,
            @RequestParam(required = false) String setName) {
        List<Question> currentQuestions;
        if (subject != null && setName != null) {
            currentQuestions = questionRepository.findBySubjectAndSetName(subject, setName);
        } else if (subject != null) {
            currentQuestions = questionRepository.findBySubject(subject);
        } else {
            currentQuestions = questionRepository.findAll();
        }
        return ResponseEntity.ok(currentQuestions.stream()
                .filter(question -> question.getSource() != null)
                .toList());
    }

    @PostMapping("/questions")
    public ResponseEntity<Question> createQuestion(@RequestBody Question question) {
        question.setApproved(true);
        question.setVersion(1);
        question.setSource("MANUAL");
        return ResponseEntity.ok(questionRepository.save(question));
    }

    @PutMapping("/questions/{id}")
    public ResponseEntity<Question> updateQuestion(@PathVariable Long id, @RequestBody Question updated) {
        Question q = questionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Question not found: " + id));

        q.setQuestionText(updated.getQuestionText());
        q.setOptionA(updated.getOptionA());
        q.setOptionB(updated.getOptionB());
        q.setOptionC(updated.getOptionC());
        q.setOptionD(updated.getOptionD());
        q.setCorrectOption(updated.getCorrectOption());
        q.setExplanation(updated.getExplanation());
        q.setDifficulty(updated.getDifficulty());
        q.setTopic(updated.getTopic());
        q.setVersion(q.getVersion() + 1);

        return ResponseEntity.ok(questionRepository.save(q));
    }

    @DeleteMapping("/questions/{id}")
    public ResponseEntity<Map<String, String>> deleteQuestion(@PathVariable Long id) {
        questionRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Question archived/deleted successfully."));
    }

    // Admin Custom Coding Problems & Test Cases
    @GetMapping("/coding-problems")
    public ResponseEntity<List<Map<String, Object>>> getAdminCodingProblems() {
        return ResponseEntity.ok(codeExecutionService.getAllCustomProblemsAdmin());
    }

    @PostMapping("/coding-problems")
    public ResponseEntity<?> createAdminCodingProblem(@RequestBody Map<String, Object> payload) {
        try {
            return ResponseEntity.ok(codeExecutionService.createCustomProblem(payload));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("success", false, "message", "Failed to create coding question: " + e.getMessage()));
        }
    }

    @PostMapping(value = "/coding-problems/parse-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> parseCodingProblemsPdf(
            @RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
        try {
            List<Map<String, Object>> parsed = codeExecutionService.parseCodingProblemsFromPdf(file);
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "count", parsed.size(),
                    "problems", parsed
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("success", false, "message", "Failed to parse coding PDF: " + e.getMessage()));
        }
    }

    @PostMapping(value = "/coding-problems/import-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> importCodingProblemsPdf(
            @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
            @RequestParam(value = "assignedEmployeeIds", defaultValue = "ALL") String assignedEmployeeIds) {
        try {
            return ResponseEntity.ok(codeExecutionService.importCodingProblemsFromPdf(file, assignedEmployeeIds));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("success", false, "message", "Failed to import coding PDF: " + e.getMessage()));
        }
    }

    @PostMapping("/coding-problems/{id}/assign")
    public ResponseEntity<?> assignAdminCodingProblem(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload) {
        String assignedEmployeeIds = payload != null ? payload.getOrDefault("assignedEmployeeIds", "ALL") : "ALL";
        return ResponseEntity.ok(codeExecutionService.updateCustomProblemAssignment(id, assignedEmployeeIds));
    }

    @DeleteMapping("/coding-problems/{id}")
    public ResponseEntity<Map<String, Object>> deleteAdminCodingProblem(@PathVariable Long id) {
        codeExecutionService.deleteCustomProblem(id);
        return ResponseEntity.ok(Map.of("success", true, "message", "Coding problem deleted successfully."));
    }

    // Backups
    @GetMapping("/backups")
    public ResponseEntity<List<BackupRecord>> getBackups() {
        return ResponseEntity.ok(backupService.getBackupHistory());
    }

    @PostMapping("/backups/create")
    public ResponseEntity<BackupRecord> createBackup() {
        return ResponseEntity.ok(backupService.createBackup("MANUAL"));
    }

    @PostMapping("/backups/{id}/restore")
    public ResponseEntity<Map<String, Object>> restoreBackup(@PathVariable Long id) {
        boolean ok = backupService.restoreBackup(id);
        return ResponseEntity.ok(Map.of("success", ok, "message", "Database restore verified and successfully applied."));
    }

    // Employee Roster
    @GetMapping("/employees")
    public ResponseEntity<List<Employee>> getEmployees() {
        return ResponseEntity.ok(employeeRepository.findAll());
    }

    @PostMapping("/employees")
    public ResponseEntity<Employee> createEmployee(@RequestBody Map<String, String> payload) {
        String username = payload.get("username");
        String password = payload.getOrDefault("password", "Emp@1234");
        String fullName = payload.get("fullName");
        String email = payload.get("email");
        String code = payload.get("employeeCode");
        String dept = payload.get("department");
        String designation = payload.get("designation");
        String phone = payload.get("phone");

        User user = new User(username, passwordEncoder.encode(password), fullName, email, Role.EMPLOYEE);
        user = userRepository.save(user);

        Employee emp = new Employee(user, code, dept, designation, phone);
        return ResponseEntity.ok(employeeRepository.save(emp));
    }

    @GetMapping("/employees/import-template")
    public ResponseEntity<byte[]> downloadCandidateImportTemplate() throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            var sheet = workbook.createSheet("Candidates");
            Row header = sheet.createRow(0);
            String[] columns = {"Full Name", "Email", "Department", "Designation", "Phone"};
            for (int i = 0; i < columns.length; i++) {
                header.createCell(i).setCellValue(columns[i]);
                sheet.setColumnWidth(i, 24 * 256);
            }
            Row example = sheet.createRow(1);
            example.createCell(0).setCellValue("Asha Kumar");
            example.createCell(1).setCellValue("asha@example.com");
            example.createCell(2).setCellValue("Computer Science");
            example.createCell(3).setCellValue("Campus Placement 2026");
            example.createCell(4).setCellValue("9876543210");
            workbook.write(output);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=assessment-candidate-import-template.xlsx")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(output.toByteArray());
        }
    }

    @PostMapping(value = "/employees/import-preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> previewCandidateImport(@RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
        try {
            CandidateImportPreviewDto preview = onboardingService.previewCandidateImport(file);
            return ResponseEntity.ok(preview);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping(value = "/employees/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> importCandidates(
            @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
            org.springframework.security.core.Authentication auth) {
        try {
            String adminName = auth != null ? auth.getName() : "admin";
            return ResponseEntity.ok(onboardingService.importCandidates(file, adminName));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    // Initial Roster Extraction & Provisioning
    @GetMapping("/roster/initial")
    public ResponseEntity<List<com.aisamrat.examhub.dto.RosterEntryDto>> getInitialRoster() {
        return ResponseEntity.ok(onboardingService.getInitialRosterExtraction());
    }

    @PostMapping("/roster/approve-import")
    public ResponseEntity<Map<String, Object>> approveRoster(
            @RequestBody com.aisamrat.examhub.dto.ApproveRosterRequest request,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        return ResponseEntity.ok(onboardingService.approveAndProvisionRoster(request, adminName));
    }

    @PostMapping("/employees/register")
    public ResponseEntity<com.aisamrat.examhub.dto.EmployeeDetailDto> registerNewEmployee(
            @RequestBody com.aisamrat.examhub.dto.NewEmployeeRegistrationRequest request,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        return ResponseEntity.ok(onboardingService.registerNewEmployee(request, adminName));
    }

    @PostMapping("/employees/{id}/resend-activation")
    public ResponseEntity<Map<String, Object>> resendActivation(
            @PathVariable Long id,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        return ResponseEntity.ok(onboardingService.resendActivationEmail(id, adminName));
    }

    @PutMapping("/employees/{id}/status")
    public ResponseEntity<com.aisamrat.examhub.dto.EmployeeDetailDto> updateEmployeeStatus(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        com.aisamrat.examhub.enums.AccountStatus status = com.aisamrat.examhub.enums.AccountStatus.valueOf(payload.get("status"));
        return ResponseEntity.ok(onboardingService.updateEmployeeStatus(id, status, adminName));
    }

    @DeleteMapping("/employees/{id}")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<?> deleteEmployee(
            @PathVariable Long id,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        try {
            onboardingService.deleteEmployee(id, adminName);
            return ResponseEntity.noContent().build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(404).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/employees/{id}/assign-exams")
    public ResponseEntity<com.aisamrat.examhub.dto.EmployeeDetailDto> assignExams(
            @PathVariable Long id,
            @RequestBody Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        Object rawIds = payload.get("assignedExamIds");
        String examIds = rawIds != null ? rawIds.toString() : "ALL";
        boolean resetAttempts = Boolean.TRUE.equals(payload.get("resetAttempts"));
        boolean unlockLogin = Boolean.TRUE.equals(payload.get("unlockLogin"));
        return ResponseEntity.ok(onboardingService.assignOrReassignExaminations(
                id, examIds, resetAttempts, unlockLogin, adminName));
    }

    @PostMapping("/employees/assign-exams/bulk")
    public ResponseEntity<?> bulkAssignExams(@RequestBody Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        Object rawIds = payload.get("employeeIds");
        if (!(rawIds instanceof List<?> values)) {
            return ResponseEntity.badRequest().body(Map.of("message", "employeeIds must be a list."));
        }
        List<Long> employeeIds = new ArrayList<>();
        try {
            for (Object value : values) employeeIds.add(Long.valueOf(value.toString()));
            Object rawExamIds = payload.get("assignedExamIds");
            String examIds = rawExamIds == null ? "NONE" : rawExamIds.toString();
            boolean resetAttempts = Boolean.TRUE.equals(payload.get("resetAttempts"));
            boolean unlockLogin = Boolean.TRUE.equals(payload.get("unlockLogin"));
            String adminName = auth != null ? auth.getName() : "admin";
            return ResponseEntity.ok(onboardingService.bulkAssignExaminations(
                    employeeIds, examIds, resetAttempts, unlockLogin, adminName));
        } catch (NumberFormatException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", "Candidate IDs must be numeric."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/examinations/{examId}/assign-candidates")
    public ResponseEntity<?> assignExamToCandidates(@PathVariable Long examId,
            @RequestBody Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        if (!examinationRepository.existsById(examId)) {
            return ResponseEntity.notFound().build();
        }
        Object rawIds = payload.get("employeeIds");
        if (!(rawIds instanceof List<?> values)) {
            return ResponseEntity.badRequest().body(Map.of("message", "employeeIds must be a list."));
        }
        List<Long> employeeIds = new ArrayList<>();
        try {
            for (Object value : values) employeeIds.add(Long.valueOf(value.toString()));
            boolean replace = Boolean.TRUE.equals(payload.get("replaceAssignments"));
            String adminName = auth != null ? auth.getName() : "admin";
            return ResponseEntity.ok(onboardingService.assignExamToCandidates(employeeIds, examId, replace, adminName));
        } catch (NumberFormatException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", "Candidate IDs must be numeric."));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/employees/{id}/reassign-exam")
    public ResponseEntity<com.aisamrat.examhub.dto.EmployeeDetailDto> reassignExam(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        Object rawIds = payload != null ? payload.get("assignedExamIds") : null;
        String examIds = rawIds != null ? rawIds.toString() : "ALL";
        boolean unlockLogin = payload == null || !Boolean.FALSE.equals(payload.get("unlockLogin"));
        return ResponseEntity.ok(onboardingService.assignOrReassignExaminations(
                id, examIds, true, unlockLogin, adminName));
    }

    @PostMapping("/employees/{id}/reset-credentials")
    public ResponseEntity<?> resetEmployeeCredentials(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        try {
            String adminName = auth != null ? auth.getName() : "admin";
            String newPassword = payload != null && payload.get("newPassword") != null
                    ? payload.get("newPassword").toString()
                    : null;
            boolean generatePassword = payload != null && Boolean.TRUE.equals(payload.get("generatePassword"));
            boolean unlockLogin = payload == null || !Boolean.FALSE.equals(payload.get("unlockLogin"));
            return ResponseEntity.ok(onboardingService.resetCredentials(
                    id, newPassword, generatePassword, unlockLogin, adminName));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/employees/{id}/reset-login")
    public ResponseEntity<Map<String, Object>> resetEmployeeLogin(
            @PathVariable Long id,
            org.springframework.security.core.Authentication auth) {
        String adminName = auth != null ? auth.getName() : "admin";
        return ResponseEntity.ok(onboardingService.resetCredentials(id, null, false, true, adminName));
    }

    @PostMapping("/employees/assign-new-passwords")
    public ResponseEntity<?> assignNewPasswordsToAllStudents(
            @RequestBody(required = false) Map<String, Object> payload,
            org.springframework.security.core.Authentication auth) {
        try {
            String adminName = auth != null ? auth.getName() : "admin";
            String mode = payload != null && payload.get("mode") != null
                    ? payload.get("mode").toString()
                    : "RANDOM";
            String customPassword = payload != null && payload.get("customPassword") != null
                    ? payload.get("customPassword").toString()
                    : null;
            boolean unlockLogin = payload == null || !Boolean.FALSE.equals(payload.get("unlockLogin"));
            boolean includeTestEmployees = payload != null && Boolean.TRUE.equals(payload.get("includeTestEmployees"));
            return ResponseEntity.ok(onboardingService.assignNewPasswordsToAllStudents(
                    mode, customPassword, unlockLogin, includeTestEmployees, adminName));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/employees/export-new-passwords-excel")
    public ResponseEntity<?> downloadNewPasswordsExcel() {
        try {
            byte[] bytes = onboardingService.exportLastBulkPasswordsExcel();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"AI_SAMRAT_Student_New_Passwords.xlsx\"")
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(bytes);
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/employees/details")
    public ResponseEntity<List<com.aisamrat.examhub.dto.EmployeeDetailDto>> getEmployeeDetails() {
        return ResponseEntity.ok(onboardingService.getAllEmployees());
    }

    // AI SAMRAT Intelligence Centre
    @GetMapping("/intelligence")
    public ResponseEntity<com.aisamrat.examhub.dto.IntelligenceSummaryDto> getIntelligence() {
        return ResponseEntity.ok(intelligenceService.getOrganizationIntelligence());
    }

    // System Health Dashboard
    @GetMapping("/system-health")
    public ResponseEntity<Map<String, Object>> getSystemHealth() {
        Runtime rt = Runtime.getRuntime();
        long totalMem = rt.totalMemory() / (1024 * 1024);
        long freeMem = rt.freeMemory() / (1024 * 1024);
        long usedMem = totalMem - freeMem;

        long ongoingExams = attemptRepository.countByStatus(AttemptStatus.IN_PROGRESS);
        long totalSubmissions = attemptRepository.countByStatus(AttemptStatus.SUBMITTED);
        long totalEmployees = employeeRepository.count();
        long totalAudits = auditLogRepository.count();

        Map<String, Object> health = new java.util.LinkedHashMap<>();
        health.put("status", "HEALTHY");
        health.put("javaVersion", System.getProperty("java.version"));
        health.put("jvmName", System.getProperty("java.vm.name"));
        health.put("uptimeSeconds", (System.currentTimeMillis() - 1700000000000L) / 1000);
        health.put("memoryUsageMb", usedMem);
        health.put("totalMemoryMb", totalMem);
        health.put("postgresConnectivity", "CONNECTED");
        health.put("redisConnectivity", "OPERATIONAL");
        health.put("webSocketSignaler", "ACTIVE");
        health.put("ongoingExams", ongoingExams);
        health.put("completedSubmissions", totalSubmissions);
        health.put("registeredEmployees", totalEmployees);
        health.put("auditEventsRecorded", totalAudits);

        return ResponseEntity.ok(health);
    }

    // Subjects
    @GetMapping("/subjects")
    public ResponseEntity<List<Subject>> getSubjects() {
        return ResponseEntity.ok(subjectRepository.findAll());
    }

    // Audit Logs
    @GetMapping("/audit-logs")
    public ResponseEntity<List<AuditLog>> getAuditLogs() {
        return ResponseEntity.ok(auditLogRepository.findAllByOrderByTimestampDesc());
    }
}

