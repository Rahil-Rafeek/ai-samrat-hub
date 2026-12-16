package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.*;
import com.aisamrat.examhub.entity.AuditLog;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.ExaminationAttempt;
import com.aisamrat.examhub.entity.User;
import com.aisamrat.examhub.enums.AccountStatus;
import com.aisamrat.examhub.enums.ExamEligibility;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.AuditLogRepository;
import com.aisamrat.examhub.repository.CertificateRepository;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.ExaminationAttemptRepository;
import com.aisamrat.examhub.repository.IntegrityEventRepository;
import com.aisamrat.examhub.repository.SubmissionRepository;
import com.aisamrat.examhub.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

@Service
public class EmployeeOnboardingService {

    private static final Logger log = LoggerFactory.getLogger(EmployeeOnboardingService.class);
    private static final String PWD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final AuditLogRepository auditLogRepository;
    private final ExaminationAttemptRepository attemptRepository;
    private final SubmissionRepository submissionRepository;
    private final CertificateRepository certificateRepository;
    private final IntegrityEventRepository integrityEventRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private final SecureRandom secureRandom = new SecureRandom();
    private volatile List<Map<String, String>> lastBulkAssignedCredentials = List.of();

    @Value("${examhub.app.base-url:http://localhost}")
    private String clientBaseUrl;

    public EmployeeOnboardingService(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            AuditLogRepository auditLogRepository,
            ExaminationAttemptRepository attemptRepository,
            SubmissionRepository submissionRepository,
            CertificateRepository certificateRepository,
            IntegrityEventRepository integrityEventRepository,
            PasswordEncoder passwordEncoder,
            EmailService emailService) {
        this.userRepository = userRepository;
        this.employeeRepository = employeeRepository;
        this.auditLogRepository = auditLogRepository;
        this.attemptRepository = attemptRepository;
        this.submissionRepository = submissionRepository;
        this.certificateRepository = certificateRepository;
        this.integrityEventRepository = integrityEventRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
    }

    public CandidateImportPreviewDto previewCandidateImport(MultipartFile file) {
        List<String[]> rawRows = readImportRows(file);
        if (rawRows.isEmpty()) throw new IllegalArgumentException("The uploaded file does not contain candidate rows.");

        int headerRow = findHeaderRow(rawRows);
        Map<String, Integer> columns = new HashMap<>();
        if (headerRow >= 0) {
            for (int i = 0; i < rawRows.get(headerRow).length; i++) {
                String normalized = normalizeHeader(rawRows.get(headerRow)[i]);
                if (!normalized.isBlank()) columns.put(normalized, i);
            }
        }
        int nameColumn = findColumn(columns, "fullname", "name", "studentname", "candidatename", "applicantname", "participantname", "nameofcandidate", "nameofstudent");
        int emailColumn = findColumn(columns, "email", "emailaddress", "emailid", "mail", "mailid", "studentemail", "candidateemail", "emailofcandidate", "emailofstudent");
        if (nameColumn < 0) nameColumn = inferNameColumn(rawRows, headerRow);
        if (emailColumn < 0) emailColumn = inferEmailColumn(rawRows, headerRow);
        if (nameColumn < 0 || emailColumn < 0 || nameColumn == emailColumn) {
            throw new IllegalArgumentException("Could not identify candidate name and email columns. Include a name field and an email address; other fields are optional.");
        }
        int departmentColumn = findColumn(columns, "department", "branch", "stream", "college");
        int designationColumn = findColumn(columns, "designation", "cohort", "group", "course", "semester");
        int phoneColumn = findColumn(columns, "phone", "phonenumber", "mobile");

        List<CandidateImportRowDto> rows = new ArrayList<>();
        Set<String> seenEmails = new HashSet<>();
        int firstDataRow = headerRow >= 0 ? headerRow + 1 : 0;
        for (int i = firstDataRow; i < rawRows.size(); i++) {
            String[] cells = rawRows.get(i);
            String fullName = cell(cells, nameColumn).trim();
            String email = cell(cells, emailColumn).trim().toLowerCase(Locale.ROOT);
            String department = cell(cells, departmentColumn).trim();
            String designation = cell(cells, designationColumn).trim();
            String phone = cell(cells, phoneColumn).trim();
            if (fullName.isBlank() && email.isBlank() && department.isBlank() && designation.isBlank() && phone.isBlank()) continue;

            List<String> errors = new ArrayList<>();
            if (fullName.isBlank()) errors.add("Full name is required");
            if (!EMAIL_PATTERN.matcher(email).matches()) errors.add("A valid email is required");
            if (!email.isBlank() && !seenEmails.add(email)) errors.add("Email is duplicated in this file");
            if (!email.isBlank() && userRepository.findByEmailIgnoreCase(email).isPresent()) errors.add("An account with this email already exists");
            rows.add(new CandidateImportRowDto(i + 1, fullName, email, department, designation, phone, String.join("; ", errors)));
            if (rows.size() > 1000) throw new IllegalArgumentException("A single import is limited to 1,000 candidate rows.");
        }

        int errors = (int) rows.stream().filter(row -> !row.error().isBlank()).count();
        return new CandidateImportPreviewDto(rows.size(), rows.size() - errors, errors, !rows.isEmpty() && errors == 0, rows);
    }

    @Transactional
    public Map<String, Object> importCandidates(MultipartFile file, String adminUsername) {
        CandidateImportPreviewDto preview = previewCandidateImport(file);
        if (!preview.canImport()) {
            throw new IllegalArgumentException("Resolve all import errors before provisioning candidate accounts.");
        }
        for (CandidateImportRowDto row : preview.rows()) {
            registerNewEmployee(new NewEmployeeRegistrationRequest(
                    row.fullName(), row.email(), row.department(), row.designation(), row.phone(),
                    null, ExamEligibility.ELIGIBLE, "ALL"), adminUsername);
        }
        return Map.of("importedCount", preview.validRows(), "message", "Candidate accounts created and activation invitations sent.");
    }

    private List<String[]> readImportRows(MultipartFile file) {
        if (file == null || file.isEmpty()) throw new IllegalArgumentException("Choose a CSV or XLSX file to upload.");
        if (file.getSize() > 5 * 1024 * 1024) throw new IllegalArgumentException("The import file must be 5 MB or smaller.");
        String filename = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        try {
            if (filename.endsWith(".csv")) {
                List<String[]> rows = new ArrayList<>();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) rows.add(parseCsvLine(line));
                }
                return rows;
            }
            if (filename.endsWith(".xlsx")) {
                try (Workbook workbook = WorkbookFactory.create(file.getInputStream())) {
                    Sheet sheet = workbook.getNumberOfSheets() > 0 ? workbook.getSheetAt(0) : null;
                    if (sheet == null) return List.of();
                    DataFormatter formatter = new DataFormatter();
                    List<String[]> rows = new ArrayList<>();
                    int lastColumn = 0;
                    Row header = sheet.getRow(sheet.getFirstRowNum());
                    if (header != null) lastColumn = Math.max(1, header.getLastCellNum());
                    for (int i = sheet.getFirstRowNum(); i <= sheet.getLastRowNum(); i++) {
                        Row row = sheet.getRow(i);
                        String[] cells = new String[Math.max(lastColumn, row == null ? 0 : row.getLastCellNum())];
                        for (int c = 0; c < cells.length; c++) cells[c] = row == null ? "" : formatter.formatCellValue(row.getCell(c));
                        rows.add(cells);
                    }
                    return rows;
                }
            }
            throw new IllegalArgumentException("Only .csv and .xlsx files are supported.");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("The file could not be read. Check that it is a valid CSV or XLSX file.", e);
        }
    }

    private String[] parseCsvLine(String line) {
        List<String> cells = new ArrayList<>();
        StringBuilder value = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (quoted && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    value.append('"');
                    i++;
                } else quoted = !quoted;
            } else if (c == ',' && !quoted) {
                cells.add(value.toString());
                value.setLength(0);
            } else value.append(c);
        }
        cells.add(value.toString());
        return cells.toArray(String[]::new);
    }

    private int findHeaderRow(List<String[]> rows) {
        int partialHeaderCandidate = -1;
        for (int rowIndex = 0; rowIndex < Math.min(rows.size(), 15); rowIndex++) {
            boolean hasName = false;
            boolean hasEmail = false;
            for (String cell : rows.get(rowIndex)) {
                String header = normalizeHeader(cell);
                hasEmail |= header.contains("email") || header.equals("mail") || header.contains("mailid");
                hasName |= header.equals("name") || header.contains("fullname") || header.contains("studentname")
                        || header.contains("candidatename") || header.contains("applicantname") || header.contains("participantname");
            }
            if (hasName && hasEmail) return rowIndex;
            if (partialHeaderCandidate < 0 && (hasName || hasEmail)) partialHeaderCandidate = rowIndex;
        }
        return partialHeaderCandidate;
    }

    private int inferEmailColumn(List<String[]> rows, int headerRow) {
        Map<Integer, Integer> matches = new HashMap<>();
        for (int r = Math.max(0, headerRow + 1); r < rows.size(); r++) {
            String[] row = rows.get(r);
            for (int c = 0; c < row.length; c++) {
                String value = row[c] == null ? "" : row[c].trim();
                if (EMAIL_PATTERN.matcher(value).matches()) matches.merge(c, 1, Integer::sum);
            }
        }
        return matches.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(-1);
    }

    private int inferNameColumn(List<String[]> rows, int headerRow) {
        Map<Integer, Integer> matches = new HashMap<>();
        for (int r = Math.max(0, headerRow + 1); r < rows.size(); r++) {
            String[] row = rows.get(r);
            for (int c = 0; c < row.length; c++) {
                String value = row[c] == null ? "" : row[c].trim();
                if (value.length() >= 2 && value.matches(".*[A-Za-z].*") && !EMAIL_PATTERN.matcher(value).matches()
                        && !value.matches(".*\\d{5,}.*")) matches.merge(c, 1, Integer::sum);
            }
        }
        return matches.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(-1);
    }

    private String normalizeHeader(String header) {
        return header == null ? "" : header.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private int findColumn(Map<String, Integer> columns, String... names) {
        for (String name : names) if (columns.containsKey(name)) return columns.get(name);
        for (Map.Entry<String, Integer> column : columns.entrySet()) {
            String header = column.getKey();
            for (String name : names) if (name.length() >= 4 && header.contains(name)) return column.getValue();
        }
        return -1;
    }

    private String cell(String[] row, int index) {
        return index < 0 || index >= row.length || row[index] == null ? "" : row[index];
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
            employee.setAssignedExamIds("NONE");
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
        employee.setAssignedExamIds(req.assignedExamIds() != null ? req.assignedExamIds() : "NONE");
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
    public void deleteEmployee(Long employeeId, String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));
        User user = employee.getUser();
        List<ExaminationAttempt> attempts = attemptRepository.findByEmployeeIdOrderByCreatedAtDesc(employeeId);
        certificateRepository.findByEmployeeIdOrderByIssueDateDesc(employeeId).forEach(certificateRepository::delete);
        certificateRepository.flush();
        for (ExaminationAttempt attempt : attempts) {
            Long attemptId = attempt.getId();
            submissionRepository.findByAttemptId(attemptId).ifPresent(submissionRepository::delete);
            integrityEventRepository.deleteByAttemptId(attemptId);
            attemptRepository.delete(attempt);
        }
        attemptRepository.flush();
        auditLogRepository.save(new AuditLog(adminUsername, "CANDIDATE_DELETED", "DELETED",
                "Permanently deleted candidate " + employee.getEmployeeCode() + " and assessment history", null));
        employeeRepository.delete(employee);
        if (user != null) userRepository.delete(user);
    }

    @Transactional
    public EmployeeDetailDto assignExaminations(Long employeeId, String examIds, String adminUsername) {
        return assignOrReassignExaminations(employeeId, examIds, false, false, adminUsername);
    }

    @Transactional
    public List<EmployeeDetailDto> bulkAssignExaminations(List<Long> employeeIds, String examIds,
            boolean resetAttempts, boolean unlockLogin, String adminUsername) {
        if (employeeIds == null || employeeIds.isEmpty() || employeeIds.size() > 1000) {
            throw new IllegalArgumentException("Select between 1 and 1,000 candidates.");
        }
        List<Long> uniqueIds = employeeIds.stream().filter(Objects::nonNull).distinct().toList();
        if (uniqueIds.size() != employeeIds.size()) {
            throw new IllegalArgumentException("Candidate selection contains an invalid or duplicate ID.");
        }
        List<Employee> matchedEmployees = employeeRepository.findAllById(uniqueIds);
        if (matchedEmployees.size() != uniqueIds.size()) {
            throw new IllegalArgumentException("One or more selected candidates no longer exist. Refresh the roster and try again.");
        }
        List<EmployeeDetailDto> results = new ArrayList<>(uniqueIds.size());
        for (Long employeeId : uniqueIds) {
            results.add(assignOrReassignExaminations(employeeId, examIds, resetAttempts, unlockLogin, adminUsername));
        }
        return results;
    }

    @Transactional
    public List<EmployeeDetailDto> assignExamToCandidates(List<Long> employeeIds, Long examId,
            boolean replaceAssignments, String adminUsername) {
        if (employeeIds == null || employeeIds.isEmpty() || employeeIds.size() > 1000) {
            throw new IllegalArgumentException("Select between 1 and 1,000 candidates.");
        }
        List<Long> uniqueIds = employeeIds.stream().filter(Objects::nonNull).distinct().toList();
        if (uniqueIds.size() != employeeIds.size()) {
            throw new IllegalArgumentException("Candidate selection contains an invalid or duplicate ID.");
        }
        List<Employee> matchedEmployees = employeeRepository.findAllById(uniqueIds);
        if (matchedEmployees.size() != uniqueIds.size()) {
            throw new IllegalArgumentException("One or more selected candidates no longer exist. Refresh the roster and try again.");
        }

        List<EmployeeDetailDto> results = new ArrayList<>(uniqueIds.size());
        for (Employee employee : matchedEmployees) {
            String current = employee.getAssignedExamIds();
            if (!replaceAssignments && current != null && current.equalsIgnoreCase("ALL")) {
                results.add(toDto(employee));
                continue;
            }
            Set<Long> assignedIds = new java.util.LinkedHashSet<>();
            if (!replaceAssignments && current != null && !current.isBlank() && !current.equalsIgnoreCase("NONE")) {
                for (String value : current.split(",")) {
                    try { assignedIds.add(Long.parseLong(value.trim())); } catch (NumberFormatException ignored) {}
                }
            }
            assignedIds.add(examId);
            results.add(assignOrReassignExaminations(employee.getId(),
                    assignedIds.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(",")),
                    false, false, adminUsername));
        }
        return results;
    }

    /**
     * Assigns or reassigns examinations for a candidate.
     * When resetAttempts is true, clears previous/missed/expired/terminated attempts (and any linked submissions/certificates)
     * for the assigned exam(s) so the candidate can take the exam fresh, and unlocks 1-time login if unlockLogin is true.
     */
    @Transactional
    public EmployeeDetailDto assignOrReassignExaminations(
            Long employeeId,
            String examIds,
            boolean resetAttempts,
            boolean unlockLogin,
            String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));

        String normalizedExamIds = (examIds != null && !examIds.isBlank()) ? examIds.trim() : "ALL";
        employee.setAssignedExamIds(normalizedExamIds);

        int clearedAttempts = 0;
        if (resetAttempts && !"NONE".equalsIgnoreCase(normalizedExamIds)) {
            boolean resetAll = "ALL".equalsIgnoreCase(normalizedExamIds);
            Set<Long> targetExamIds = new HashSet<>();
            if (!resetAll) {
                for (String token : normalizedExamIds.split(",")) {
                    try {
                        targetExamIds.add(Long.parseLong(token.trim()));
                    } catch (NumberFormatException ignored) {}
                }
            }

            List<ExaminationAttempt> attempts = attemptRepository.findByEmployeeIdOrderByCreatedAtDesc(employee.getId());
            for (ExaminationAttempt attempt : attempts) {
                Long attemptExamId = attempt.getExamination() != null ? attempt.getExamination().getId() : null;
                boolean matches = resetAll || (attemptExamId != null && targetExamIds.contains(attemptExamId));
                if (!matches) continue;

                Long attemptId = attempt.getId();
                submissionRepository.findByAttemptId(attemptId).ifPresent(sub -> {
                    certificateRepository.findBySubmissionId(sub.getId()).ifPresent(certificateRepository::delete);
                    certificateRepository.findByAttemptId(attemptId).ifPresent(certificateRepository::delete);
                    certificateRepository.flush();
                    submissionRepository.delete(sub);
                    submissionRepository.flush();
                });
                certificateRepository.findByAttemptId(attemptId).ifPresent(cert -> {
                    certificateRepository.delete(cert);
                    certificateRepository.flush();
                });

                integrityEventRepository.deleteByAttemptId(attemptId);
                attemptRepository.deleteById(attemptId);
                clearedAttempts++;
            }
            employee.setAccountStatus(AccountStatus.ACTIVE);
            employee.setExamEligibility(ExamEligibility.ELIGIBLE);
        }

        if (unlockLogin || resetAttempts) {
            User user = employee.getUser();
            if (user != null) {
                user.setHasLoggedIn(false);
                user.setLastLoginAt(null);
                user.setEnabled(true);
                userRepository.save(user);
            }
        }

        employee = employeeRepository.save(employee);

        auditLogRepository.save(new AuditLog(
                adminUsername,
                resetAttempts ? "EXAM_REASSIGNMENT" : "EXAM_ASSIGNMENT",
                "UPDATED",
                (resetAttempts ? "Reassigned exams (cleared " + clearedAttempts + " prior attempt(s), loginUnlocked=" + (unlockLogin || resetAttempts) + ")"
                        : "Updated examination assignments")
                        + " for " + employee.getEmployeeCode() + ": " + employee.getAssignedExamIds(),
                null));

        return toDto(employee);
    }

    /**
     * Resets a candidate's login credentials (unlocking 1-time login and/or issuing a new password).
     */
    @Transactional
    public Map<String, Object> resetCredentials(
            Long employeeId,
            String requestedPassword,
            boolean generatePassword,
            boolean unlockLogin,
            String adminUsername) {
        Employee employee = employeeRepository.findById(employeeId)
                .orElseThrow(() -> new IllegalArgumentException("Employee not found: " + employeeId));
        User user = employee.getUser();
        if (user == null) {
            throw new IllegalStateException("No login account found for employee: " + employee.getEmployeeCode());
        }

        String finalPlainPassword = null;
        boolean passwordChanged = false;
        if (requestedPassword != null && !requestedPassword.isBlank()) {
            String trimmed = requestedPassword.trim();
            if (trimmed.length() < 6) {
                throw new IllegalArgumentException("New password must be at least 6 characters.");
            }
            finalPlainPassword = trimmed;
            user.setPassword(passwordEncoder.encode(finalPlainPassword));
            passwordChanged = true;
        } else if (generatePassword) {
            finalPlainPassword = generateRandomPassword();
            user.setPassword(passwordEncoder.encode(finalPlainPassword));
            passwordChanged = true;
        }

        if (unlockLogin || passwordChanged) {
            user.setHasLoggedIn(false);
            user.setLastLoginAt(null);
            user.setEnabled(true);
            employee.setAccountStatus(AccountStatus.ACTIVE);
            employee.setExamEligibility(ExamEligibility.ELIGIBLE);
            employee.setActivationToken(null);
            employee.setActivationTokenExpiry(null);
            employeeRepository.save(employee);
        }
        userRepository.save(user);

        auditLogRepository.save(new AuditLog(
                adminUsername,
                "CREDENTIALS_RESET",
                "UPDATED",
                "Reset credentials for " + employee.getEmployeeCode()
                        + " (passwordChanged=" + passwordChanged + ", loginUnlocked=" + (unlockLogin || passwordChanged) + ")",
                null));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("employeeId", employee.getId());
        result.put("employeeCode", employee.getEmployeeCode());
        result.put("fullName", user.getFullName());
        result.put("email", user.getEmail());
        result.put("username", user.getUsername());
        result.put("passwordChanged", passwordChanged);
        result.put("loginUnlocked", unlockLogin || passwordChanged);
        if (passwordChanged) {
            result.put("newPassword", finalPlainPassword);
        }
        result.put("message", passwordChanged
                ? "Password updated and 1-time login unlocked for " + user.getEmail()
                : "1-time login unlocked for " + user.getEmail());
        return result;
    }

    private String generateRandomPassword() {
        StringBuilder sb = new StringBuilder("Samrat@");
        for (int i = 0; i < 6; i++) {
            sb.append(PWD_ALPHABET.charAt(secureRandom.nextInt(PWD_ALPHABET.length())));
        }
        return sb.toString();
    }

    @Transactional
    public Map<String, Object> assignNewPasswordsToAllStudents(
            String mode,
            String customPassword,
            boolean unlockLogin,
            boolean includeTestEmployees,
            String adminUsername) {
        boolean isCustom = "CUSTOM".equalsIgnoreCase(mode);
        String trimmedCustom = customPassword != null ? customPassword.trim() : "";
        if (isCustom && trimmedCustom.length() < 6) {
            throw new IllegalArgumentException("Custom password must be at least 6 characters.");
        }

        List<Employee> allEmployees = employeeRepository.findAll();
        allEmployees.sort(Comparator.comparing(Employee::getId));

        List<User> usersToSave = new ArrayList<>();
        List<Employee> employeesToSave = new ArrayList<>();
        List<Map<String, String>> credentials = new ArrayList<>();

        for (Employee employee : allEmployees) {
            User user = employee.getUser();
            if (user == null || user.getRole() == Role.SUPER_ADMIN) {
                continue;
            }
            if (!includeTestEmployees && "Test Employee".equalsIgnoreCase(employee.getDesignation())) {
                continue;
            }

            String plainPassword = isCustom ? trimmedCustom : generateRandomPassword();
            user.setPassword(passwordEncoder.encode(plainPassword));
            if (unlockLogin) {
                user.setHasLoggedIn(false);
                user.setLastLoginAt(null);
                user.setEnabled(true);
                employee.setAccountStatus(AccountStatus.ACTIVE);
                employee.setExamEligibility(ExamEligibility.ELIGIBLE);
                employee.setActivationToken(null);
                employee.setActivationTokenExpiry(null);
                employeesToSave.add(employee);
            }
            usersToSave.add(user);

            Map<String, String> row = new LinkedHashMap<>();
            row.put("employeeCode", employee.getEmployeeCode() != null ? employee.getEmployeeCode() : "");
            row.put("fullName", user.getFullName() != null ? user.getFullName() : "");
            row.put("department", employee.getDepartment() != null ? employee.getDepartment() : "");
            row.put("email", user.getEmail() != null ? user.getEmail() : "");
            row.put("newPassword", plainPassword);
            credentials.add(row);
        }

        userRepository.saveAll(usersToSave);
        if (!employeesToSave.isEmpty()) {
            employeeRepository.saveAll(employeesToSave);
        }
        this.lastBulkAssignedCredentials = Collections.unmodifiableList(credentials);

        auditLogRepository.save(new AuditLog(
                adminUsername,
                "BULK_PASSWORDS_ASSIGNED",
                "UPDATED",
                "Assigned new passwords to " + credentials.size() + " student(s) (mode="
                        + (isCustom ? "CUSTOM" : "RANDOM") + ", unlockLogin=" + unlockLogin + ")",
                null));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("updatedCount", credentials.size());
        result.put("credentials", credentials);
        result.put("message", "Assigned new passwords to " + credentials.size() + " student(s).");
        return result;
    }

    public byte[] exportLastBulkPasswordsExcel() throws Exception {
        List<Map<String, String>> rows = this.lastBulkAssignedCredentials;
        if (rows == null || rows.isEmpty()) {
            throw new IllegalStateException("No bulk password assignment has been run yet. Click 'Assign New Passwords' first.");
        }
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Student New Passwords");
            CellStyle headerStyle = workbook.createCellStyle();
            Font headerFont = workbook.createFont();
            headerFont.setBold(true);
            headerStyle.setFont(headerFont);

            String[] headers = {"S.No", "USN / Code", "Student Name", "Department", "Email ID (Login)", "New Password"};
            Row headerRow = sheet.createRow(0);
            for (int c = 0; c < headers.length; c++) {
                Cell cell = headerRow.createCell(c);
                cell.setCellValue(headers[c]);
                cell.setCellStyle(headerStyle);
            }

            int r = 1;
            for (Map<String, String> item : rows) {
                Row row = sheet.createRow(r);
                row.createCell(0).setCellValue(r);
                row.createCell(1).setCellValue(item.getOrDefault("employeeCode", ""));
                row.createCell(2).setCellValue(item.getOrDefault("fullName", ""));
                row.createCell(3).setCellValue(item.getOrDefault("department", ""));
                row.createCell(4).setCellValue(item.getOrDefault("email", ""));
                row.createCell(5).setCellValue(item.getOrDefault("newPassword", ""));
                r++;
            }

            int[] colWidths = {8, 18, 34, 16, 36, 20};
            for (int c = 0; c < headers.length; c++) {
                sheet.setColumnWidth(c, colWidths[c] * 256);
            }
            workbook.write(baos);
            return baos.toByteArray();
        }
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
                emp.getAssignedExamIds() != null ? emp.getAssignedExamIds() : "ALL",
                emp.getProfileDataJson(),
                emp.getCreatedAt().toString());
    }
}
