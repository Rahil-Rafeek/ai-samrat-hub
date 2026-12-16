package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.*;
import com.aisamrat.examhub.entity.*;
import com.aisamrat.examhub.enums.*;
import com.aisamrat.examhub.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class ExaminationEngineService {
    private static final int PROCTORING_WARNING_LIMIT = 5;

    private static final Logger log = LoggerFactory.getLogger(ExaminationEngineService.class);

    private final ExaminationRepository examinationRepository;
    private final ExaminationAttemptRepository attemptRepository;
    private final AttemptQuestionRepository attemptQuestionRepository;
    private final QuestionRepository questionRepository;
    private final EmployeeRepository employeeRepository;
    private final SubmissionRepository submissionRepository;
    private final IntegrityEventRepository integrityEventRepository;
    private final AuditLogRepository auditLogRepository;
    private final CertificateService certificateService;
    private final SimpMessagingTemplate messagingTemplate;
    private final ExaminationBatchStatusService examinationBatchStatusService;
    private final SecureRandom secureRandom = new SecureRandom();

    public ExaminationEngineService(
            ExaminationRepository examinationRepository,
            ExaminationAttemptRepository attemptRepository,
            AttemptQuestionRepository attemptQuestionRepository,
            QuestionRepository questionRepository,
            EmployeeRepository employeeRepository,
            SubmissionRepository submissionRepository,
            IntegrityEventRepository integrityEventRepository,
            AuditLogRepository auditLogRepository,
            CertificateService certificateService,
            SimpMessagingTemplate messagingTemplate,
            ExaminationBatchStatusService examinationBatchStatusService) {
        this.examinationRepository = examinationRepository;
        this.attemptRepository = attemptRepository;
        this.attemptQuestionRepository = attemptQuestionRepository;
        this.questionRepository = questionRepository;
        this.employeeRepository = employeeRepository;
        this.submissionRepository = submissionRepository;
        this.integrityEventRepository = integrityEventRepository;
        this.auditLogRepository = auditLogRepository;
        this.certificateService = certificateService;
        this.messagingTemplate = messagingTemplate;
        this.examinationBatchStatusService = examinationBatchStatusService;
    }

    /**
     * Starts a new exam or resumes an active exam attempt.
     * IDEMPOTENT: Never regenerates questions/shuffling on refresh!
     */
    @Transactional
    public ActiveExamResponse startOrResumeExam(Long employeeId, StartExamRequest request) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found with ID: " + employeeId));

        Examination exam;
        if (request.examinationId() != null) {
            exam = examinationRepository.findById(request.examinationId())
                    .orElseThrow(() -> new IllegalArgumentException("Examination not found with ID: " + request.examinationId()));
        } else if (request.subject() != null) {
            String setChoice = (request.setName() != null && !request.setName().isBlank()) ? request.setName().toUpperCase() : "A";
            String code = request.subject().replace(" ", "_").toUpperCase() + "_EXAM_" + setChoice;
            exam = examinationRepository.findByCode(code)
                    .orElseGet(() -> examinationRepository.findBySubject(request.subject()).stream()
                            .findFirst()
                            .orElseThrow(() -> new IllegalArgumentException("No examination available for subject: " + request.subject())));
        } else {
            throw new IllegalArgumentException("Either examinationId or subject must be provided");
        }

        if (!exam.isActive()) {
            throw new IllegalStateException("This examination is not live. Ask the administrator to start it.");
        }
        if (!hasExamAccess(employee, exam.getId())) {
            throw new IllegalStateException("This examination has not been assigned to your candidate account.");
        }
        if (!examinationBatchStatusService.isBatchAllowed(exam, employee)) {
            throw new IllegalStateException("This examination is currently live for a different candidate batch.");
        }

        Instant now = Instant.now();

        // 0. Enforce single attempt per candidate per examination
        List<ExaminationAttempt> priorAttempts = attemptRepository.findByEmployeeAndExam(employee.getId(), exam.getId());
        boolean alreadyCompleted = priorAttempts.stream()
                .anyMatch(a -> a.getStatus() != AttemptStatus.IN_PROGRESS);
        if (alreadyCompleted) {
            throw new IllegalStateException("You have already completed this examination. Only one attempt is permitted.");
        }

        // 1. Check for existing active attempt
        Optional<ExaminationAttempt> existingOpt = attemptRepository.findActiveAttempt(employee.getId(), exam.getId());
        if (existingOpt.isPresent()) {
            ExaminationAttempt existing = existingOpt.get();

            // If time expired, auto-submit and deny restart
            if (now.isAfter(existing.getExpectedEndTime())) {
                submitExamInternal(existing, "Auto-submitted: Examination time expired.");
                throw new IllegalStateException("Your examination time has expired and your attempt has been submitted. Only one attempt is permitted.");
            }

            // Update heartbeat and return existing snapshot
            existing.setLastHeartbeatAt(now);
            attemptRepository.save(existing);
            return buildActiveExamResponse(existing, now);
        }

        // 2. Create NEW Attempt with Backend-side Randomization across 4 sets (A, B, C, D)
        String assignedSet = request.setName();
        List<String> validSets = List.of("A", "B", "C", "D");
        if (assignedSet == null || !validSets.contains(assignedSet.toUpperCase())) {
            assignedSet = validSets.get(secureRandom.nextInt(validSets.size()));
        } else {
            assignedSet = assignedSet.toUpperCase();
        }

        List<Question> pool = questionRepository.findBySubjectAndSetName(exam.getSubject(), assignedSet);
        if (pool.isEmpty()) {
            // Fallback to all questions for subject if set-specific is empty
            pool = questionRepository.findBySubject(exam.getSubject());
        }

        if (pool.isEmpty()) {
            throw new IllegalStateException("No questions available for " + exam.getSubject() + ". Please upload a question paper first.");
        }

        int targetCount = (exam.getTotalQuestions() != null && exam.getTotalQuestions() > 0)
                ? Math.min(exam.getTotalQuestions(), pool.size())
                : pool.size();

        // Shuffle Question order independently
        List<Question> randomizedQuestions = new ArrayList<>(pool);
        Collections.shuffle(randomizedQuestions, secureRandom);
        if (randomizedQuestions.size() > targetCount) {
            randomizedQuestions = randomizedQuestions.subList(0, targetCount);
        }

        ExaminationAttempt attempt = new ExaminationAttempt();
        attempt.setAttemptUuid(UUID.randomUUID().toString());
        attempt.setExamination(exam);
        attempt.setEmployee(employee);
        attempt.setAssignedSet(assignedSet);
        attempt.setStatus(AttemptStatus.IN_PROGRESS);
        attempt.setStartedAt(now);
        attempt.setExpectedEndTime(now.plusSeconds((long) exam.getDurationMinutes() * 60));
        attempt.setTotalQuestions(randomizedQuestions.size());
        attempt.setAnsweredCount(0);
        attempt.setTabSwitchViolations(0);
        attempt.setFullscreenExitViolations(0);
        attempt.setIntegrityScore(100.0);
        attempt.setLastHeartbeatAt(now);

        attempt = attemptRepository.save(attempt);

        // Build randomized AttemptQuestions
        List<AttemptQuestion> attemptQuestions = new ArrayList<>();
        int order = 1;
        for (Question q : randomizedQuestions) {
            AttemptQuestion aq = new AttemptQuestion();
            aq.setAttempt(attempt);
            aq.setQuestion(q);
            aq.setDisplayOrder(order++);

            String qType = q.getQuestionType() != null ? q.getQuestionType() : "MCQ";
            if ("PSEUDOCODE".equalsIgnoreCase(qType)) {
                aq.setOptionAText(q.getOptionA() != null ? q.getOptionA() : "");
                aq.setOptionBText("");
                aq.setOptionCText("");
                aq.setOptionDText("");
                aq.setCorrectOptionDisplay("-");
                aq.setSelectedOption(null);
                aq.setTextResponse(null);
            } else {
                // Shuffle Options A, B, C, D independently while preserving correct mapping
                Map<String, String> originalOptions = new LinkedHashMap<>();
                originalOptions.put("A", q.getOptionA());
                originalOptions.put("B", q.getOptionB());
                originalOptions.put("C", q.getOptionC());
                originalOptions.put("D", q.getOptionD());

                String correctText = originalOptions.get(q.getCorrectOption());

                List<String> shuffledTexts = new ArrayList<>(originalOptions.values());
                Collections.shuffle(shuffledTexts, secureRandom);

                aq.setOptionAText(shuffledTexts.get(0));
                aq.setOptionBText(shuffledTexts.get(1));
                aq.setOptionCText(shuffledTexts.get(2));
                aq.setOptionDText(shuffledTexts.get(3));

                // Find which letter corresponds to correctText in shuffled options
                String correctOptionDisplay = "A";
                if (shuffledTexts.get(0).equals(correctText)) correctOptionDisplay = "A";
                else if (shuffledTexts.get(1).equals(correctText)) correctOptionDisplay = "B";
                else if (shuffledTexts.get(2).equals(correctText)) correctOptionDisplay = "C";
                else if (shuffledTexts.get(3).equals(correctText)) correctOptionDisplay = "D";

                aq.setCorrectOptionDisplay(correctOptionDisplay);
                aq.setSelectedOption(null);
                aq.setTextResponse(null);
            }
            aq.setVisited(false);
            aq.setMarkedForReview(false);

            attemptQuestions.add(aq);
        }

        attemptQuestionRepository.saveAll(attemptQuestions);
        attempt.setAttemptQuestions(attemptQuestions);

        // Notify proctors of new participant via WebSocket
        broadcastProctoringUpdate(attempt);

        log.info("Created new randomized attempt {} for employee {} (Exam: {}, Set: {})",
                attempt.getAttemptUuid(), employee.getEmployeeCode(), exam.getCode(), assignedSet);

        return buildActiveExamResponse(attempt, now);
    }

    /**
     * Autosaves answer and interaction state immediately.
     */
    @Transactional
    public void autosaveAnswer(String attemptUuid, AutosaveAnswerRequest request) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuid(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Attempt not found: " + attemptUuid));

        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Attempt is not in progress (Current status: " + attempt.getStatus() + ")");
        }

        AttemptQuestion aq = attemptQuestionRepository.findByAttemptIdAndDisplayOrder(attempt.getId(), request.displayOrder())
                .orElseThrow(() -> new IllegalArgumentException("Question not found at order: " + request.displayOrder()));

        String qType = aq.getQuestion().getQuestionType() != null ? aq.getQuestion().getQuestionType() : "MCQ";
        if ("PSEUDOCODE".equalsIgnoreCase(qType)) {
            if (request.textResponse() != null) {
                String text = request.textResponse();
                if (text.trim().isEmpty()) {
                    aq.setTextResponse(null);
                } else {
                    aq.setTextResponse(text);
                    aq.setAnsweredAt(Instant.now());
                }
            }
        } else {
            if (request.selectedOption() != null) {
                String opt = request.selectedOption().trim().toUpperCase();
                if (opt.matches("^[A-D]$")) {
                    aq.setSelectedOption(opt);
                    aq.setAnsweredAt(Instant.now());
                } else if (opt.isEmpty()) {
                    aq.setSelectedOption(null);
                }
            } else if (Boolean.TRUE.equals(request.isVisited()) && request.selectedOption() == null) {
                // Only visited or cleared
                if (aq.getSelectedOption() != null && request.displayOrder() != null) {
                    // If caller explicitly sent null, clear selection
                    aq.setSelectedOption(null);
                }
            }
        }

        if (request.isMarkedForReview() != null) {
            aq.setMarkedForReview(request.isMarkedForReview());
        }

        if (request.isVisited() != null) {
            aq.setVisited(request.isVisited());
        }

        attemptQuestionRepository.save(aq);

        // Update attempt answered count and heartbeat
        long answeredCount = attemptQuestionRepository.countAnsweredByAttemptId(attempt.getId());
        attempt.setAnsweredCount((int) answeredCount);
        attempt.setLastHeartbeatAt(Instant.now());
        attemptRepository.save(attempt);

        // Update live proctoring wall
        broadcastProctoringUpdate(attempt);
    }

    /**
     * Heartbeat ping to verify connectivity.
     */
    @Transactional
    public Map<String, Object> heartbeat(String attemptUuid) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuid(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Attempt not found: " + attemptUuid));

        Instant now = Instant.now();
        attempt.setLastHeartbeatAt(now);

        long remainingSeconds = Math.max(0, Duration.between(now, attempt.getExpectedEndTime()).getSeconds());
        if (remainingSeconds == 0 && attempt.getStatus() == AttemptStatus.IN_PROGRESS) {
            submitExamInternal(attempt, "Auto-submitted on heartbeat: Timer expired.");
        } else {
            attemptRepository.save(attempt);
        }

        broadcastProctoringUpdate(attempt);

        return Map.of(
                "status", attempt.getStatus().name(),
                "remainingSeconds", remainingSeconds,
                "serverTime", now.toString()
        );
    }

    /**
     * Records violation events (Tab switch, Fullscreen exit, Media disconnections).
     * Implements five warnings and terminates on the sixth distinct event.
     */
    @Transactional
    public Map<String, Object> recordViolation(String attemptUuid, ProctoringEventDto dto, Long employeeId) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuidForUpdate(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Attempt not found: " + attemptUuid));

        if (!attempt.getEmployee().getId().equals(employeeId)) {
            throw new org.springframework.security.access.AccessDeniedException("Attempt does not belong to the authenticated candidate.");
        }
        if (dto == null || (dto.eventType() != IntegrityEventType.TAB_SWITCH && dto.eventType() != IntegrityEventType.FULLSCREEN_EXIT)) {
            throw new IllegalArgumentException("Only explicit tab-hidden and fullscreen-exit events are counted as warnings.");
        }

        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            return Map.of("status", attempt.getStatus().name(), "terminated", true,
                    "isTerminated", true, "violationNumber", attempt.getTabSwitchViolations());
        }

        List<IntegrityEvent> previousEvents = integrityEventRepository.findByAttemptIdOrderByTimestampAsc(attempt.getId());
        if (!previousEvents.isEmpty()) {
            IntegrityEvent latestEvent = previousEvents.get(previousEvents.size() - 1);
            if (latestEvent.getEventType() == dto.eventType()
                    && Duration.between(latestEvent.getTimestamp(), Instant.now()).toMillis() < 2500) {
                return Map.of("ignored", true, "violationNumber", attempt.getTabSwitchViolations(), "isTerminated", false);
            }
        }

        int violationNum = 1;
        boolean shouldTerminate = false;
        String warningMessage = "";

        int limit = PROCTORING_WARNING_LIMIT;

        int current = attempt.getTabSwitchViolations() + 1;
        attempt.setTabSwitchViolations(current);
        violationNum = current;

        double penalty = 8.0;
        String violationDesc = "Security violation";

        switch (dto.eventType()) {
            case TAB_SWITCH -> {
                violationDesc = "Navigated away or switched browser window";
                penalty = 8.0;
            }
            case FULLSCREEN_EXIT -> {
                violationDesc = "Exited full-screen examination mode";
                penalty = 8.0;
                attempt.setFullscreenExitViolations(attempt.getFullscreenExitViolations() + 1);
            }
            case FACE_NOT_DETECTED -> {
                violationDesc = "Candidate face not detected in camera frame";
                penalty = 7.0;
            }
            case UNUSUAL_MOVEMENT -> {
                violationDesc = "Looking away or unusual head movement detected";
                penalty = 6.0;
            }
            case MULTIPLE_FACES_DETECTED -> {
                violationDesc = "Multiple faces detected in camera frame";
                penalty = 10.0;
            }
            default -> {
                violationDesc = dto.message() != null ? dto.message() : "Integrity alert recorded";
                penalty = 5.0;
            }
        }

        attempt.setIntegrityScore(Math.max(0, attempt.getIntegrityScore() - penalty));

        if (current < limit) {
            warningMessage = "WARNING " + current + "/" + limit + ": " + violationDesc + ". Remaining warnings: " + (limit - current) + ".";
        } else if (current == limit) {
            warningMessage = "FINAL WARNING " + limit + "/" + limit + ": " + violationDesc + ". This is your final warning (" + limit + "/" + limit + ")! Any further malpractice will immediately terminate your examination.";
        } else {
            shouldTerminate = true;
            warningMessage = "EXAMINATION TERMINATED: Repeated malpractice violations exceeded maximum limit of " + limit + " warnings (" + violationDesc + ").";
        }

        // Save event to permanent audit log
        IntegrityEvent event = new IntegrityEvent(
                attempt,
                dto.eventType(),
                violationNum,
                warningMessage,
                null
        );
        integrityEventRepository.save(event);

        if (shouldTerminate) {
            attempt.setStatus(AttemptStatus.TERMINATED_VIOLATION);
            attempt.setTerminationReason(warningMessage);
            submitExamInternal(attempt, warningMessage);
        } else {
            attemptRepository.save(attempt);
        }

        // Broadcast alert to admin proctoring wall
        broadcastViolationAlert(attempt, event, warningMessage);

        return Map.of(
                "violationNumber", violationNum,
                "warningMessage", warningMessage,
                "isTerminated", shouldTerminate,
                "currentStatus", attempt.getStatus().name(),
                "integrityScore", attempt.getIntegrityScore()
        );
    }

    @Transactional
    public Map<String, Object> sendAdminProctorAction(String attemptUuid, String text, boolean warning, String adminUsername) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuidForUpdate(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Active exam attempt not found."));
        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("This candidate is no longer in an active exam.");
        }
        String message = text == null ? "" : text.trim();
        if (message.isEmpty() || message.length() > 500) {
            throw new IllegalArgumentException("Enter a message between 1 and 500 characters.");
        }
        int warningNumber = warning ? attempt.getTabSwitchViolations() + 1 : attempt.getTabSwitchViolations();
        if (warning) attempt.setTabSwitchViolations(warningNumber);
        String displayedMessage = warning ? "PROCTOR WARNING " + warningNumber + "/5: " + message : message;
        IntegrityEvent event = integrityEventRepository.save(new IntegrityEvent(attempt,
                warning ? IntegrityEventType.ADMIN_WARNING : IntegrityEventType.ADMIN_MESSAGE,
                warning ? warningNumber : null, displayedMessage, "admin=" + adminUsername));
        if (warning) {
            attempt.setIntegrityScore(Math.max(0, attempt.getIntegrityScore() - 8.0));
            if (warningNumber > PROCTORING_WARNING_LIMIT) {
                String reason = "EXAMINATION TERMINATED by proctor after more than five warnings. " + message;
                attempt.setStatus(AttemptStatus.TERMINATED_VIOLATION);
                attempt.setTerminationReason(reason);
                submitExamInternal(attempt, reason);
                displayedMessage = reason;
            } else if (warningNumber == PROCTORING_WARNING_LIMIT) {
                displayedMessage += " This is the final warning; another warning will end the exam.";
            }
        }
        attemptRepository.save(attempt);
        auditLogRepository.save(new AuditLog(adminUsername, warning ? "PROCTOR_WARNING_SENT" : "CANDIDATE_MESSAGE_SENT",
                warning ? "WARNING " + warningNumber : "MESSAGE", "To candidate " + attempt.getEmployee().getEmployeeCode() + ": " + message, null));
        return Map.of("id", event.getId(), "message", displayedMessage, "warning", warning,
                "warningNumber", warning ? warningNumber : 0, "terminated", attempt.getStatus() != AttemptStatus.IN_PROGRESS);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getAdminProctorActions(String attemptUuid, Long afterId, Long employeeId) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuid(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Exam attempt not found."));
        if (!attempt.getEmployee().getId().equals(employeeId)) {
            throw new org.springframework.security.access.AccessDeniedException("Attempt does not belong to the authenticated candidate.");
        }
        return integrityEventRepository.findByAttemptIdAndIdGreaterThanAndEventTypeInOrderByIdAsc(attempt.getId(),
                        afterId == null ? 0L : afterId, List.of(IntegrityEventType.ADMIN_WARNING, IntegrityEventType.ADMIN_MESSAGE))
                .stream().map(event -> Map.<String, Object>of("id", event.getId(), "message", event.getMessage(),
                        "warning", event.getEventType() == IntegrityEventType.ADMIN_WARNING,
                        "warningNumber", event.getViolationNumber() == null ? 0 : event.getViolationNumber(),
                        "terminated", attempt.getStatus() != AttemptStatus.IN_PROGRESS))
                .toList();
    }

    @Transactional
    public Map<String, Object> endAttemptByProctor(String attemptUuid, String reason, String adminUsername) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuidForUpdate(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Active exam attempt not found."));
        if (attempt.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("This candidate is no longer in an active exam.");
        }
        String note = reason == null || reason.isBlank() ? "Session ended by proctor." : reason.trim();
        if (note.length() > 500) throw new IllegalArgumentException("Reason must be 500 characters or fewer.");
        attempt.setStatus(AttemptStatus.TERMINATED_VIOLATION);
        attempt.setTerminationReason(note);
        integrityEventRepository.save(new IntegrityEvent(attempt, IntegrityEventType.ADMIN_WARNING,
                attempt.getTabSwitchViolations(), "EXAMINATION ENDED BY PROCTOR: " + note, "admin=" + adminUsername));
        submitExamInternal(attempt, "Ended by proctor: " + note);
        attemptRepository.save(attempt);
        auditLogRepository.save(new AuditLog(adminUsername, "CANDIDATE_SESSION_ENDED", "TERMINATED",
                "Ended live attempt for candidate " + attempt.getEmployee().getEmployeeCode() + ": " + note, null));
        return Map.of("ended", true, "attemptUuid", attemptUuid);
    }

    /**
     * Submits examination, computes final score, saves permanent submission,
     * and triggers automated certificate issuance if passing criteria met.
     */
    @Transactional
    public SubmitExamResponse submitExam(String attemptUuid) {
        ExaminationAttempt attempt = attemptRepository.findByAttemptUuid(attemptUuid)
                .orElseThrow(() -> new IllegalArgumentException("Attempt not found: " + attemptUuid));

        if (attempt.getStatus() == AttemptStatus.SUBMITTED || attempt.getStatus() == AttemptStatus.TERMINATED_VIOLATION) {
            Submission existing = submissionRepository.findByAttemptId(attempt.getId()).orElse(null);
            if (existing != null) {
                return buildSubmitExamResponse(attempt, existing);
            }
        }

        Submission submission = submitExamInternal(attempt, "Normal employee submission.");
        return buildSubmitExamResponse(attempt, submission);
    }

    private Submission submitExamInternal(ExaminationAttempt attempt, String remarks) {
        Instant now = Instant.now();
        List<AttemptQuestion> questions = attemptQuestionRepository.findByAttemptIdOrderByDisplayOrderAsc(attempt.getId());

        double totalScore = 0.0;
        int answered = 0;
        boolean hasPseudocode = "PSEUDOCODE".equalsIgnoreCase(attempt.getExamination().getExamType());

        for (AttemptQuestion aq : questions) {
            String qType = aq.getQuestion().getQuestionType() != null ? aq.getQuestion().getQuestionType() : "MCQ";
            if ("PSEUDOCODE".equalsIgnoreCase(qType)) {
                hasPseudocode = true;
                if (aq.getTextResponse() != null && !aq.getTextResponse().isBlank()) {
                    answered++;
                }
                aq.setCorrect(false);
                aq.setMarksAwarded(0.0);
            } else if (aq.getSelectedOption() != null && !aq.getSelectedOption().isBlank()) {
                answered++;
                boolean isCorrect = aq.getSelectedOption().equalsIgnoreCase(aq.getCorrectOptionDisplay());
                aq.setCorrect(isCorrect);
                if (isCorrect) {
                    double marks = aq.getQuestion().getMarks() != null ? aq.getQuestion().getMarks() : 2.0;
                    aq.setMarksAwarded(marks);
                    totalScore += marks;
                } else {
                    aq.setMarksAwarded(0.0);
                }
            } else {
                aq.setCorrect(false);
                aq.setMarksAwarded(0.0);
            }
        }
        attemptQuestionRepository.saveAll(questions);

        double maxScore = attempt.getExamination().getTotalMarks();
        double percentage = maxScore > 0 ? (totalScore / maxScore) * 100.0 : 0.0;
        boolean passed = !hasPseudocode && percentage >= attempt.getExamination().getPassingPercentage();

        if (attempt.getStatus() == AttemptStatus.IN_PROGRESS) {
            attempt.setStatus(AttemptStatus.SUBMITTED);
        }
        attempt.setSubmittedAt(now);
        attempt.setDurationSecondsTaken(Duration.between(attempt.getStartedAt(), now).getSeconds());
        attempt.setMarksAwarded(totalScore);
        attempt.setPercentage(percentage);
        attempt.setPassed(passed);
        attempt.setAnsweredCount(answered);
        attemptRepository.save(attempt);

        // Create or Update Permanent Immutable Submission record
        Submission submission = submissionRepository.findByAttemptId(attempt.getId()).orElseGet(Submission::new);
        submission.setAttempt(attempt);
        submission.setEmployee(attempt.getEmployee());
        submission.setSubject(attempt.getExamination().getSubject());
        submission.setSetName(attempt.getAssignedSet());
        submission.setOriginalScore(totalScore);
        submission.setFinalScore(totalScore);
        submission.setMaxScore(maxScore);
        submission.setPercentage(percentage);
        if (hasPseudocode) {
            submission.setEvaluationStatus(EvaluationStatus.PENDING_REVIEW);
            submission.setReviewedBy("Pending Admin Evaluation");
            submission.setReviewedAt(null);
            submission.setRemarks("Pseudocode test submitted by employee. Awaiting Admin evaluation.");
        } else {
            submission.setEvaluationStatus(EvaluationStatus.APPROVED);
            submission.setReviewedBy("System Automated Evaluator");
            submission.setReviewedAt(now);
            submission.setRemarks(remarks);
        }
        submission = submissionRepository.save(submission);

        // Generate Certificate if passed (auto-graded exams only; pseudocode issues certificate after Admin grading)
        if (passed && !hasPseudocode) {
            try {
                certificateService.generateCertificateForSubmission(submission);
            } catch (Exception e) {
                log.error("Failed to generate certificate for submission {}: {}", submission.getId(), e.getMessage(), e);
            }
        }

        // Broadcast to proctors
        broadcastProctoringUpdate(attempt);

        log.info("Submitted attempt {} - Score: {}/{} ({}%) Passed: {}",
                attempt.getAttemptUuid(), totalScore, maxScore, percentage, passed);

        return submission;
    }

    /**
     * Automatic submission background daemon for expired attempts.
     */
    @Scheduled(fixedRate = 15000)
    @Transactional
    public void autoSubmitExpiredExams() {
        Instant now = Instant.now();
        List<ExaminationAttempt> expired = attemptRepository.findExpiredActiveAttempts(now);
        for (ExaminationAttempt attempt : expired) {
            try {
                log.info("Auto-submitting expired exam attempt: {}", attempt.getAttemptUuid());
                submitExamInternal(attempt, "Automatically submitted by system: 60-minute duration expired.");
            } catch (Exception e) {
                log.error("Error auto-submitting attempt {}: {}", attempt.getAttemptUuid(), e.getMessage());
            }
        }
    }

    private boolean hasExamAccess(Employee employee, Long examId) {
        String assigned = employee.getAssignedExamIds();
        if (assigned == null || assigned.isBlank() || assigned.equalsIgnoreCase("NONE")) {
            return false;
        }
        if (assigned.equalsIgnoreCase("ALL")) {
            return true;
        }
        for (String value : assigned.split(",")) {
            try {
                if (Long.parseLong(value.trim()) == examId) {
                    return true;
                }
            } catch (NumberFormatException ignored) {
            }
        }
        return false;
    }

    private ActiveExamResponse buildActiveExamResponse(ExaminationAttempt attempt, Instant now) {
        long remaining = Math.max(0, Duration.between(now, attempt.getExpectedEndTime()).getSeconds());
        List<AttemptQuestion> questions = attemptQuestionRepository.findByAttemptIdOrderByDisplayOrderAsc(attempt.getId());

        int answered = 0;
        int marked = 0;
        List<QuestionDisplayDto> dtos = new ArrayList<>();

        for (AttemptQuestion aq : questions) {
            String qType = aq.getQuestion().getQuestionType() != null ? aq.getQuestion().getQuestionType() : "MCQ";
            boolean isAnswered = "PSEUDOCODE".equalsIgnoreCase(qType)
                    ? (aq.getTextResponse() != null && !aq.getTextResponse().isBlank())
                    : (aq.getSelectedOption() != null && !aq.getSelectedOption().isBlank());
            if (isAnswered) {
                answered++;
            }
            if (aq.isMarkedForReview()) {
                marked++;
            }

            Map<String, String> opts = new LinkedHashMap<>();
            if ("PSEUDOCODE".equalsIgnoreCase(qType)) {
                if (aq.getOptionAText() != null && !aq.getOptionAText().isBlank()) {
                    opts.put("starter", aq.getOptionAText());
                }
            } else {
                opts.put("A", aq.getOptionAText());
                opts.put("B", aq.getOptionBText());
                opts.put("C", aq.getOptionCText());
                opts.put("D", aq.getOptionDText());
            }

            // STRICT SECURITY: Do NOT expose correctOption or explanation!
            dtos.add(new QuestionDisplayDto(
                    aq.getDisplayOrder(),
                    aq.getQuestion().getQuestionCode(),
                    aq.getQuestion().getSubject(),
                    aq.getQuestion().getTopic(),
                    aq.getQuestion().getDifficulty().name(),
                    qType,
                    aq.getQuestion().getQuestionText(),
                    opts,
                    aq.getSelectedOption(),
                    aq.getTextResponse(),
                    aq.isMarkedForReview(),
                    aq.isVisited()
            ));
        }

        int unanswered = attempt.getTotalQuestions() - answered;
        String examType = attempt.getExamination().getExamType() != null ? attempt.getExamination().getExamType() : "MCQ";

        return new ActiveExamResponse(
                attempt.getAttemptUuid(),
                attempt.getEmployee().getUser().getFullName(),
                attempt.getEmployee().getEmployeeCode(),
                attempt.getExamination().getSubject(),
                examType,
                attempt.getAssignedSet(),
                attempt.getStatus(),
                attempt.getExamination().getDurationMinutes(),
                remaining,
                attempt.getStartedAt(),
                attempt.getExpectedEndTime(),
                attempt.getTotalQuestions(),
                answered,
                marked,
                unanswered,
                attempt.getExamination().getMarksPerQuestion(),
                attempt.getExamination().getTotalMarks(),
                dtos,
                attempt.getExamination().getProctoringMode(),
                PROCTORING_WARNING_LIMIT,
                PROCTORING_WARNING_LIMIT,
                attempt.getTabSwitchViolations(),
                attempt.getFullscreenExitViolations()
        );
    }

    private SubmitExamResponse buildSubmitExamResponse(ExaminationAttempt attempt, Submission submission) {
        CertificateGrade grade = CertificateGrade.fromPercentage(submission.getPercentage());
        String certCode = null;
        if (attempt.getPassed()) {
            certCode = certificateService.getCertificateCodeForAttempt(attempt.getId());
        }

        List<AttemptQuestion> attemptQuestions = attemptQuestionRepository.findByAttemptIdOrderByDisplayOrderAsc(attempt.getId());
        List<AnswerComparisonDto> comparisons = new ArrayList<>();
        int correctCount = 0;

        for (AttemptQuestion aq : attemptQuestions) {
            String qType = aq.getQuestion().getQuestionType() != null ? aq.getQuestion().getQuestionType() : "MCQ";
            Map<String, String> opts = new LinkedHashMap<>();
            if (!"PSEUDOCODE".equalsIgnoreCase(qType)) {
                opts.put("A", aq.getOptionAText());
                opts.put("B", aq.getOptionBText());
                opts.put("C", aq.getOptionCText());
                opts.put("D", aq.getOptionDText());
            }

            String selectedOpt = aq.getSelectedOption();
            String selectedText = selectedOpt != null ? opts.get(selectedOpt) : null;
            String correctOpt = aq.getCorrectOptionDisplay();
            String correctText = correctOpt != null ? opts.get(correctOpt) : null;
            boolean isCorrect = Boolean.TRUE.equals(aq.getCorrect());
            if (isCorrect) correctCount++;

            comparisons.add(new AnswerComparisonDto(
                    aq.getDisplayOrder(),
                    qType,
                    aq.getQuestion().getQuestionText(),
                    opts,
                    selectedOpt,
                    selectedText,
                    aq.getTextResponse(),
                    correctOpt,
                    correctText,
                    isCorrect,
                    aq.getMarksAwarded() != null ? aq.getMarksAwarded() : 0.0
            ));
        }

        String examType = attempt.getExamination().getExamType() != null ? attempt.getExamination().getExamType() : "MCQ";
        String defaultMessage = submission.getEvaluationStatus() == EvaluationStatus.PENDING_REVIEW
                ? "Pseudocode test submitted successfully and projected to Admin for manual evaluation."
                : "Examination submitted successfully.";

        return new SubmitExamResponse(
                attempt.getAttemptUuid(),
                attempt.getStatus(),
                submission.getEvaluationStatus(),
                examType,
                submission.getFinalScore(),
                submission.getMaxScore(),
                submission.getPercentage(),
                attempt.getPassed(),
                grade,
                grade.getDisplayName(),
                certCode,
                attempt.getTerminationReason() != null ? attempt.getTerminationReason() : defaultMessage,
                attempt.getTotalQuestions() != null ? attempt.getTotalQuestions() : comparisons.size(),
                attempt.getAnsweredCount() != null ? attempt.getAnsweredCount() : 0,
                correctCount,
                comparisons
        );
    }

    private void broadcastProctoringUpdate(ExaminationAttempt attempt) {
        try {
            long remaining = Math.max(0, Duration.between(Instant.now(), attempt.getExpectedEndTime()).getSeconds());
            long hbSecsAgo = Duration.between(attempt.getLastHeartbeatAt(), Instant.now()).getSeconds();

            LiveProctoringParticipantDto dto = new LiveProctoringParticipantDto(
                    attempt.getAttemptUuid(),
                    attempt.getEmployee().getUser().getFullName(),
                    attempt.getEmployee().getEmployeeCode(),
                    attempt.getEmployee().getDepartment(),
                    attempt.getExamination().getSubject(),
                    attempt.getAssignedSet(),
                    attempt.getStatus(),
                    remaining,
                    attempt.getTotalQuestions(),
                    attempt.getAnsweredCount(),
                    true, // webcam
                    true, // screen
                    attempt.getTabSwitchViolations(),
                    attempt.getFullscreenExitViolations(),
                    attempt.getIntegrityScore(),
                    hbSecsAgo,
                    hbSecsAgo < 60
            );

            messagingTemplate.convertAndSend("/topic/proctoring/participants", dto);
        } catch (Exception e) {
            log.debug("WebSocket broadcast error: {}", e.getMessage());
        }
    }

    private void broadcastViolationAlert(ExaminationAttempt attempt, IntegrityEvent event, String warning) {
        try {
            Map<String, Object> alert = Map.of(
                    "attemptUuid", attempt.getAttemptUuid(),
                    "employeeName", attempt.getEmployee().getUser().getFullName(),
                    "employeeCode", attempt.getEmployee().getEmployeeCode(),
                    "eventType", event.getEventType().name(),
                    "violationNumber", event.getViolationNumber(),
                    "message", warning,
                    "timestamp", event.getTimestamp().toString(),
                    "integrityScore", attempt.getIntegrityScore(),
                    "status", attempt.getStatus().name()
            );
            messagingTemplate.convertAndSend("/topic/proctoring/alerts", alert);
        } catch (Exception e) {
            log.debug("WebSocket alert error: {}", e.getMessage());
        }
    }
}

