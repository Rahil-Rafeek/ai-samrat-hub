package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.*;
import com.aisamrat.examhub.entity.AuditLog;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.User;
import com.aisamrat.examhub.enums.AccountStatus;
import com.aisamrat.examhub.enums.ExamEligibility;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.AuditLogRepository;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class EmployeeOnboardingService {

    private static final Logger log = LoggerFactory.getLogger(EmployeeOnboardingService.class);

    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final AuditLogRepository auditLogRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;

    @Value("${examhub.app.base-url:http://localhost}")
    private String clientBaseUrl;

    public EmployeeOnboardingService(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            AuditLogRepository auditLogRepository,
            PasswordEncoder passwordEncoder,
            EmailService emailService) {
        this.userRepository = userRepository;
        this.employeeRepository = employeeRepository;
        this.auditLogRepository = auditLogRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
    }

    /**
     * Returns an empty roster list by default for clean production deployment.
     * Administrators can register or import employees via the UI.
     */
    public List<RosterEntryDto> getInitialRosterExtraction() {
        return new ArrayList<>();
    }

    /**
     * Approves and provisions the verified roster entries into PostgreSQL with
     * unique AIS-EMP-XXXX codes, PENDING_ACTIVATION account status, and 48-hour
     * secure activation tokens.
     */
    @Transactional
    public Map<String, Object> approveAndProvisionRoster(ApproveRosterRequest request, String adminUsername) {
        List<RosterEntryDto> entries = request.approvedEntries() != null && !request.approvedEntries().isEmpty()
                ? request.approvedEntries()
                : getInitialRosterExtraction();

        int importedCount = 0;
        int skippedCount = 0;
        List<String> provisionedCodes = new ArrayList<>();

        for (RosterEntryDto entry : entries) {
            String email = entry.email().trim().toLowerCase();

            // Check duplicate by email
            if (userRepository.findByEmail(email).isPresent()) {
                skippedCount++;
                continue;
            }

            String employeeCode = generateNextEmployeeId();
            String username = email.split("@")[0].replaceAll("[^a-zA-Z0-9]", "");
            if (userRepository.findByUsername(username).isPresent()) {
                username = username + "_" + employeeCode.substring(employeeCode.length() - 4);
            }

            // Create user with temporary locked placeholder hash until employee sets their
            // own password
            String tempHash = passwordEncoder.encode(UUID.randomUUID().toString());
            User user = new User(username, tempHash, entry.fullName(), email, Role.EMPLOYEE);
            user.setEnabled(false); // Locked until activated
            user = userRepository.save(user);

            // Generate single-use secure activation token (valid 48 hours)
            String token = UUID.randomUUID().toString().replace("-", "")
                    + UUID.randomUUID().toString().replace("-", "");
            Instant expiry = Instant.now().plus(3, ChronoUnit.HOURS);

            Employee employee = new Employee(
                    user,
                    employeeCode,
                    entry.department() != null ? entry.department() : "Engineering",
                    entry.designation() != null ? entry.designation() : "Technical Employee",
                    null);
            employee.setAccountStatus(AccountStatus.PENDING_ACTIVATION);
            employee.setExamEligibility(ExamEligibility.ELIGIBLE);
            employee.setActivationToken(token);
            employee.setActivationTokenExpiry(expiry);
            employee.setJoiningDate(Instant.now().toString().substring(0, 10));
            employee.setAssignedExamIds("ALL");
            employeeRepository.save(employee);

            String activationUrl = buildActivationUrl(token);
            emailService.sendActivationEmail(email, entry.fullName(), employeeCode, activationUrl);

            provisionedCodes.add(employeeCode);
            importedCount++;
        }

        auditLogRepository.save(new AuditLog(
                adminUsername != null ? adminUsername : "admin",
                "ROSTER_IMPORT",
                "PROVISIONED",
                "Imported and provisioned " + importedCount + " employee accounts (Skipped " + skippedCount
                        + " duplicates).",
                null));

        log.info("Roster provisioning completed: {} imported, {} skipped", importedCount, skippedCount);

        return Map.of(
                "totalExtracted", entries.size(),
                "importedCount", importedCount,
                "skippedCount", skippedCount,
                "provisionedEmployeeCodes", provisionedCodes,
                "message",
                "Successfully provisioned " + importedCount + " employee accounts with activation invitations.");
    }

    /**
     * Registers a single newly joined employee with AIS-EMP-XXXX generation and
     * activation email token.
     */
    @Transactional
    public EmployeeDetailDto registerNewEmployee(NewEmployeeRegistrationRequest req, String adminUsername) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.findByEmail(email).isPresent()) {
            throw new IllegalArgumentException("An account with email " + email + " already exists.");
        }

        String employeeCode = generateNextEmployeeId();
        String username = email.split("@")[0].replaceAll("[^a-zA-Z0-9]", "");
        if (userRepository.findByUsername(username).isPresent()) {
            username = username + "_" + employeeCode.substring(employeeCode.length() - 4);
        }

        String tempHash = passwordEncoder.encode(UUID.randomUUID().toString());
        User user = new User(username, tempHash, req.fullName().trim(), email, Role.EMPLOYEE);
        user.setEnabled(false);
        user = userRepository.save(user);

        String token = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "");
        Instant expiry = Instant.now().plus(48, ChronoUnit.HOURS);

        Employee employee = new Employee(
                user,
                employeeCode,
                req.department() != null ? req.department().trim() : "Engineering",
                req.designation() != null ? req.designation().trim() : "Technical Employee",
                req.phone());
        employee.setAccountStatus(AccountStatus.PENDING_ACTIVATION);
        employee.setExamEligibility(req.examEligibility() != null ? req.examEligibility() : ExamEligibility.ELIGIBLE);
        employee.setActivationToken(token);
        employee.setActivationTokenExpiry(expiry);
        employee.setJoiningDate(
                req.joiningDate() != null ? req.joiningDate() : Instant.now().toString().substring(0, 10));
        employee.setAssignedExamIds(req.assignedExamIds() != null ? req.assignedExamIds() : "ALL");
        employee = employeeRepository.save(employee);

        String activationUrl = buildActivationUrl(token);
        emailService.sendActivationEmail(email, req.fullName(), employeeCode, activationUrl);

        auditLogRepository.save(new AuditLog(
                adminUsername != null ? adminUsername : "admin",
                "EMPLOYEE_REGISTRATION",
                "SUCCESS",
                "Registered new employee " + employeeCode + " (" + req.fullName() + ", " + email + ").",
                null));

        return toDto(employee);
    }

    /**
     * Completes employee self-activation with password setup.
     */
    @Transactional
    public Map<String, Object> activateEmployeeAccount(AccountActivationRequest req) {
        if (req.token() == null || req.token().trim().isEmpty()) {
            throw new IllegalArgumentException("Activation token is required.");
        }
        if (req.password() == null || req.password().length() < 8) {
            throw new IllegalArgumentException("Password must be at least 8 characters long.");
        }
        if (!req.password().equals(req.confirmPassword())) {
            throw new IllegalArgumentException("Password and confirmation password do not match.");
        }

        Employee employee = employeeRepository.findByActivationToken(req.token().trim())
                .orElseThrow(() -> new IllegalArgumentException("Invalid or expired activation link."));

        if (employee.getActivationTokenExpiry() != null
                && employee.getActivationTokenExpiry().isBefore(Instant.now())) {
            throw new IllegalStateException(
                    "Activation link has expired. Please request a new activation email from your administrator.");
        }

        User user = employee.getUser();
        user.setPassword(passwordEncoder.encode(req.password()));
        user.setEnabled(true);
        userRepository.save(user);

        employee.setAccountStatus(AccountStatus.ACTIVE);
        employee.setActivationToken(null); // Single use - invalidate
        employee.setActivationTokenExpiry(null);
        employeeRepository.save(employee);

        auditLogRepository.save(new AuditLog(
                user.getUsername(),
                "ACCOUNT_ACTIVATION",
                "SUCCESS",
                "Employee account " + employee.getEmployeeCode() + " activated successfully.",
                null));

        log.info("Employee account {} ({}) activated successfully.", employee.getEmployeeCode(), user.getEmail());

        return Map.of(
                "success", true,
                "employeeCode", employee.getEmployeeCode(),
                "fullName", user.getFullName(),
                "username", user.getUsername(),
                "email", user.getEmail(),
                "message", "Account successfully activated! You may now log in to AI SAMRAT Assessment Hub.");
    }

    /**
     * Resends an activation email with a fresh 48-hour token.
     */
    @Transactional
    public Map<String, Object> resendActivationEmail(Long employeeId, String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));

        String newToken = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "");
        employee.setActivationToken(newToken);
        employee.setActivationTokenExpiry(Instant.now().plus(3, ChronoUnit.HOURS));
        employeeRepository.save(employee);

        auditLogRepository.save(new AuditLog(
                adminUsername != null ? adminUsername : "admin",
                "RESEND_ACTIVATION",
                "SENT",
                "Resent activation email to " + employee.getUser().getEmail() + " (" + employee.getEmployeeCode()
                        + ").",
                null));

        String activationUrl = buildActivationUrl(newToken);
        boolean emailSent = emailService.sendActivationEmail(
                employee.getUser().getEmail(),
                employee.getUser().getFullName(),
                employee.getEmployeeCode(),
                activationUrl);

        return Map.of(
                "success", true,
                "emailSent", emailSent,
                "employeeCode", employee.getEmployeeCode(),
                "email", employee.getUser().getEmail(),
                "activationUrl", activationUrl,
                "message", emailSent
                        ? "Activation email sent via SMTP successfully. Token valid for 3 hours."
                        : "Activation token generated (configure SMTP credentials in .env to send emails).");
    }

    @Transactional(readOnly = true)
    public List<EmployeeDetailDto> getAllEmployees() {
        return employeeRepository.findAll().stream().map(this::toDto).toList();
    }

    @Transactional
    public EmployeeDetailDto updateEmployeeStatus(Long employeeId, AccountStatus status, String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));
        employee.setAccountStatus(status);
        if (status == AccountStatus.SUSPENDED || status == AccountStatus.DEACTIVATED) {
            employee.getUser().setEnabled(false);
        } else if (status == AccountStatus.ACTIVE) {
            employee.getUser().setEnabled(true);
        }
        userRepository.save(employee.getUser());
        employee = employeeRepository.save(employee);

        auditLogRepository.save(new AuditLog(
                adminUsername,
                "EMPLOYEE_STATUS_UPDATE",
                status.name(),
                "Updated employee " + employee.getEmployeeCode() + " status to " + status,
                null));

        return toDto(employee);
    }

    @Transactional
    public EmployeeDetailDto assignExaminations(Long employeeId, String examIds, String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));
        employee.setAssignedExamIds(examIds != null ? examIds : "ALL");
        employee = employeeRepository.save(employee);

        auditLogRepository.save(new AuditLog(
                adminUsername,
                "EXAM_ASSIGNMENT",
                "UPDATED",
                "Updated examination assignments for " + employee.getEmployeeCode() + ": "
                        + employee.getAssignedExamIds(),
                null));

        return toDto(employee);
    }

    public synchronized String generateNextEmployeeId() {
        long count = employeeRepository.count();
        long nextNum = count + 1;
        String candidateCode;
        do {
            candidateCode = String.format("AIS-EMP-%04d", nextNum++);
        } while (employeeRepository.existsByEmployeeCode(candidateCode));
        return candidateCode;
    }

    private String buildActivationUrl(String token) {
        String base = clientBaseUrl != null ? clientBaseUrl.trim() : "";
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        if (base.isEmpty() || base.equalsIgnoreCase("http:") || base.equalsIgnoreCase("https:")) {
            base = "http://localhost";
        }
        return base + "/activate-account?token=" + token;
    }

    private EmployeeDetailDto toDto(Employee emp) {
        String token = emp.getActivationToken();
        String activationUrl = token != null ? buildActivationUrl(token) : null;
        return new EmployeeDetailDto(
                emp.getId(),
                emp.getUser().getId(),
                emp.getEmployeeCode(),
                emp.getUser().getFullName(),
                emp.getUser().getEmail(),
                emp.getDepartment(),
                emp.getDesignation(),
                emp.getPhone(),
                emp.getAccountStatus() != null ? emp.getAccountStatus() : AccountStatus.ACTIVE,
                emp.getExamEligibility() != null ? emp.getExamEligibility() : ExamEligibility.ELIGIBLE,
                emp.getJoiningDate(),
                token,
                activationUrl,
                emp.getAccountStatus() == AccountStatus.ACTIVE,
                0,
                0.0,
                emp.getCreatedAt().toString());
    }
}
