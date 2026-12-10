package com.aisamrat.examhub.service;

import com.aisamrat.examhub.entity.*;
import com.aisamrat.examhub.enums.AccountStatus;
import com.aisamrat.examhub.enums.Difficulty;
import com.aisamrat.examhub.enums.ExamEligibility;
import com.aisamrat.examhub.enums.ProctoringMode;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.InputStream;
import java.util.*;

@Service
public class DataInitializerService implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataInitializerService.class);

    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
    private final SubjectRepository subjectRepository;
    private final QuestionRepository questionRepository;
    private final ExaminationRepository examinationRepository;
    private final CertificateRepository certificateRepository;
    private final ExaminationAttemptRepository examinationAttemptRepository;
    private final SubmissionRepository submissionRepository;
    private final PasswordEncoder passwordEncoder;
    private final ObjectMapper objectMapper;
    private final JdbcTemplate jdbcTemplate;
    private final Environment environment;
    private final CodeExecutionService codeExecutionService;

    public DataInitializerService(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            DepartmentRepository departmentRepository,
            SubjectRepository subjectRepository,
            QuestionRepository questionRepository,
            ExaminationRepository examinationRepository,
            CertificateRepository certificateRepository,
            ExaminationAttemptRepository examinationAttemptRepository,
            SubmissionRepository submissionRepository,
            PasswordEncoder passwordEncoder,
            ObjectMapper objectMapper,
            JdbcTemplate jdbcTemplate,
            Environment environment,
            CodeExecutionService codeExecutionService) {
        this.userRepository = userRepository;
        this.employeeRepository = employeeRepository;
        this.departmentRepository = departmentRepository;
        this.subjectRepository = subjectRepository;
        this.questionRepository = questionRepository;
        this.examinationRepository = examinationRepository;
        this.certificateRepository = certificateRepository;
        this.examinationAttemptRepository = examinationAttemptRepository;
        this.submissionRepository = submissionRepository;
        this.passwordEncoder = passwordEncoder;
        this.objectMapper = objectMapper;
        this.jdbcTemplate = jdbcTemplate;
        this.environment = environment;
        this.codeExecutionService = codeExecutionService;
    }

    @Override
    @Transactional
    public void run(String... args) throws Exception {
        log.info("Starting AI SAMRAT Assessment Hub seed data initialization...");

        // 0. Ensure schema compatibility for H2/PostgreSQL
        ensureSchemaCompatibility();

        // 1. Seed Departments
        seedDepartments();

        boolean isTestProfile = environment != null
                && Arrays.asList(environment.getActiveProfiles()).contains("test");

        // 2. Seed Admin account (and demo employee only for JUnit 'test' profile)
        seedUsersAndEmployees(isTestProfile);

        // 2B. Seed Shortlisted Coding Round Students from classpath JSON if missing
        if (!isTestProfile) {
            seedShortlistedCodingStudents();
            seedCodingProblems();
        }

        // 3. Seed Subjects
        seedSubjects();

        log.info("AI SAMRAT Assessment Hub seed data initialization complete.");
    }

    private void ensureSchemaCompatibility() {
        if (jdbcTemplate == null) return;
        try {
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS account_status VARCHAR(30) DEFAULT 'ACTIVE'");
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS exam_eligibility VARCHAR(30) DEFAULT 'ELIGIBLE'");
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS activation_token VARCHAR(128)");
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS activation_token_expiry TIMESTAMP");
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS joining_date VARCHAR(30)");
            jdbcTemplate.execute("ALTER TABLE employees ADD COLUMN IF NOT EXISTS assigned_exam_ids VARCHAR(500) DEFAULT 'ALL'");
            jdbcTemplate.execute("UPDATE employees SET account_status = 'ACTIVE' WHERE account_status IS NULL");
            jdbcTemplate.execute("UPDATE employees SET exam_eligibility = 'ELIGIBLE' WHERE exam_eligibility IS NULL");
            jdbcTemplate.execute("UPDATE employees SET assigned_exam_ids = 'ALL' WHERE assigned_exam_ids IS NULL");

            // Certificates table compatibility
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS exam_date DATE");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revocation_reason VARCHAR(500)");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revoked_by VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS signatory_name VARCHAR(100) DEFAULT 'Deepak Ganer'");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS signatory_title VARCHAR(150) DEFAULT 'Director & Authorised Signatory'");
            jdbcTemplate.execute("UPDATE certificates SET signatory_name = 'Deepak Ganer' WHERE signatory_name IS NULL");
            jdbcTemplate.execute("UPDATE certificates SET signatory_title = 'Director & Authorised Signatory' WHERE signatory_title IS NULL");
            // Pseudocode test schema compatibility
            jdbcTemplate.execute("ALTER TABLE examinations ADD COLUMN IF NOT EXISTS exam_type VARCHAR(30) DEFAULT 'MCQ'");
            jdbcTemplate.execute("UPDATE examinations SET exam_type = 'MCQ' WHERE exam_type IS NULL");
            jdbcTemplate.execute("ALTER TABLE attempt_questions ADD COLUMN IF NOT EXISTS text_response TEXT");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS has_logged_in BOOLEAN NOT NULL DEFAULT FALSE");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP");
            log.info("Schema compatibility verified successfully for employees and certificates tables.");
        } catch (Exception e) {
            log.warn("Schema compatibility notice: {}", e.getMessage());
        }
    }

    private void seedDepartments() {
        if (departmentRepository.count() == 0) {
            departmentRepository.save(new Department("AI_LAB", "Artificial Intelligence & Robotics", "Core AI Research and Neural Architectures"));
            departmentRepository.save(new Department("DATA_SCI", "Data Science & Analytics", "Big Data Engineering and Statistical Modeling"));
            departmentRepository.save(new Department("ENTERPRISE", "Enterprise Software Engineering", "Cloud-native Java, Distributed Systems & Backend"));
            departmentRepository.save(new Department("DEVOPS", "DevOps & Infrastructure", "Site Reliability, Shell Scripting & Cloud Automation"));
            departmentRepository.save(new Department("FRONTEND", "Web & Interactive Media", "Frontend Engineering, React & UI/UX Systems"));
            log.info("Seeded 5 enterprise departments.");
        }
    }

    private void seedUsersAndEmployees(boolean includeTestDemoEmployee) {
        if (!userRepository.existsByUsername("admin")) {
            User admin = new User("admin", passwordEncoder.encode("Admin@1234"), "System Administrator", "admin@aisamrat.com", Role.SUPER_ADMIN);
            userRepository.save(admin);
            log.info("Seeded Admin user: admin@aisamrat.com");
        }

        if (includeTestDemoEmployee && !userRepository.existsByUsername("emp001")) {
            User empUser = new User("emp001", passwordEncoder.encode("Emp@1234"), "Test Employee", "employee@aisamrat.com", Role.EMPLOYEE);
            empUser.setEnabled(true);
            empUser = userRepository.save(empUser);

            Employee emp = new Employee(empUser, "EMP-2026-001", "Engineering", "Software Engineer", "+91-9000000001");
            emp.setAccountStatus(com.aisamrat.examhub.enums.AccountStatus.ACTIVE);
            emp.setExamEligibility(com.aisamrat.examhub.enums.ExamEligibility.ELIGIBLE);
            emp.setAssignedExamIds("ALL");
            employeeRepository.save(emp);
            log.info("Seeded single example Employee: employee@aisamrat.com");
        }
    }

    private void seedShortlistedCodingStudents() {
        try {
            ClassPathResource res = new ClassPathResource("seed/coding_round_students.json");
            if (!res.exists()) return;
            try (InputStream is = res.getInputStream()) {
                List<Map<String, Object>> list = objectMapper.readValue(is, new TypeReference<>() {});
                int created = 0;
                for (Map<String, Object> item : list) {
                    String email = asString(item.get("email"));
                    String code = asString(item.get("employeeCode"));
                    String fullName = asString(item.get("fullName"));
                    String password = asString(item.get("password"));
                    if (email == null || email.isBlank() || password == null || password.isBlank()) continue;
                    if (userRepository.findByEmail(email).isPresent()) continue;

                    String username = (code != null && !code.isBlank() ? code : email.split("@")[0])
                            .toLowerCase().replaceAll("[^a-z0-9]", "");
                    if (userRepository.existsByUsername(username)) {
                        username = username + "_" + (created + 1);
                    }

                    User u = new User(username, passwordEncoder.encode(password), fullName != null ? fullName : email, email, Role.EMPLOYEE);
                    u.setEnabled(true);
                    u = userRepository.save(u);

                    Employee emp = new Employee(
                            u,
                            code != null && !code.isBlank() ? code : username.toUpperCase(),
                            asStringOrDefault(item.get("department"), "CSE & Allied"),
                            asStringOrDefault(item.get("designation"), "Candidate"),
                            asStringOrDefault(item.get("phone"), "")
                    );
                    emp.setAccountStatus(AccountStatus.ACTIVE);
                    emp.setExamEligibility(ExamEligibility.ELIGIBLE);
                    emp.setAssignedExamIds("ALL");
                    employeeRepository.save(emp);
                    created++;
                }
                if (created > 0) {
                    log.info("Seeded {} shortlisted coding round student(s) from seed/coding_round_students.json.", created);
                }
            }
        } catch (Exception e) {
            log.warn("Notice seeding shortlisted coding students: {}", e.getMessage());
        }
    }

    private void seedSubjects() {
        createSubjectIfMissing("AI", "Artificial Intelligence", "Foundational AI, heuristic search, agent architectures, knowledge representation, game playing, and neural systems.", "BrainCircuit");
        createSubjectIfMissing("ML", "Machine Learning", "Supervised, unsupervised, deep learning, loss optimization, feature engineering, and ensemble methods.", "Cpu");
        createSubjectIfMissing("DS", "Data Science", "Statistical inference, hypothesis testing, Pandas, NumPy, time series, PCA, and high-dimensional analytics.", "BarChart3");
        createSubjectIfMissing("JAVA", "Java Programming", "Java 21 LTS, OOP, Collections, Concurrency, Virtual Threads, JVM internals, memory models, and Streams.", "Coffee");
        createSubjectIfMissing("WEB", "Web Development", "HTML5/CSS3, ES6+, React, DOM, event loops, WebSockets, WebRTC, security headers, and browser APIs.", "Globe");
        createSubjectIfMissing("SHELL", "Shell Scripting", "Bash programming, POSIX utilities, AWK, SED, process management, signals, and automation pipelines.", "Terminal");
    }

    private void createSubjectIfMissing(String code, String name, String description, String icon) {
        if (!subjectRepository.existsByCode(code)) {
            subjectRepository.save(new Subject(code, name, description, icon));
        }
    }

    private void seedExaminationsAndQuestions() {
        try {
            ClassPathResource examResource = new ClassPathResource("seed/examinations.json");
            if (examResource.exists()) {
                try (InputStream is = examResource.getInputStream()) {
                    List<Map<String, Object>> exams = objectMapper.readValue(is, new TypeReference<>() {});
                    int createdExams = 0;
                    for (Map<String, Object> item : exams) {
                        String code = asString(item.get("code"));
                        if (code == null || code.isBlank() || examinationRepository.findByCode(code).isPresent()) {
                            continue;
                        }
                        Examination exam = new Examination();
                        exam.setTitle(asString(item.get("title")));
                        exam.setCode(code);
                        exam.setSubject(asString(item.get("subject")));
                        exam.setSetName(asStringOrDefault(item.get("setName"), "RANDOM"));
                        exam.setDurationMinutes(asInt(item.get("durationMinutes"), 60));
                        exam.setTotalQuestions(asInt(item.get("totalQuestions"), 50));
                        exam.setMarksPerQuestion(asDouble(item.get("marksPerQuestion"), 1.0));
                        exam.setTotalMarks(asDouble(item.get("totalMarks"), 50.0));
                        exam.setPassingPercentage(asDouble(item.get("passingPercentage"), 60.0));
                        String proctoring = asStringOrDefault(item.get("proctoringMode"), "CALIBRATED");
                        exam.setProctoringMode(ProctoringMode.valueOf(proctoring));
                        exam.setAllowReconnectionGraceSeconds(asInt(item.get("allowReconnectionGraceSeconds"), 120));
                        exam.setTabSwitchLimit(asInt(item.get("tabSwitchLimit"), 3));
                        exam.setFullscreenExitLimit(asInt(item.get("fullscreenExitLimit"), 3));
                        exam.setActive(asBoolean(item.get("active"), true));
                        exam.setExamType(asStringOrDefault(item.get("examType"), "MCQ"));
                        exam.setInstructions(asString(item.get("instructions")));
                        examinationRepository.save(exam);
                        createdExams++;
                    }
                    if (createdExams > 0) {
                        log.info("Seeded {} examination(s) from classpath seed/examinations.json.", createdExams);
                    }
                }
            }

            ClassPathResource questionResource = new ClassPathResource("seed/questions.json");
            if (questionResource.exists()) {
                try (InputStream is = questionResource.getInputStream()) {
                    List<Map<String, Object>> questions = objectMapper.readValue(is, new TypeReference<>() {});
                    Set<String> existingCodes = new HashSet<>();
                    for (Question q : questionRepository.findAll()) {
                        if (q.getQuestionCode() != null) {
                            existingCodes.add(q.getQuestionCode());
                        }
                    }

                    List<Question> toInsert = new ArrayList<>();
                    for (Map<String, Object> item : questions) {
                        String qCode = asString(item.get("questionCode"));
                        if (qCode == null || qCode.isBlank() || existingCodes.contains(qCode)) {
                            continue;
                        }
                        Question q = new Question();
                        q.setQuestionCode(qCode);
                        q.setSubject(asString(item.get("subject")));
                        q.setSetName(asStringOrDefault(item.get("setName"), "A"));
                        String diff = asStringOrDefault(item.get("difficulty"), "INTERMEDIATE");
                        q.setDifficulty(Difficulty.valueOf(diff));
                        q.setTopic(asStringOrDefault(item.get("topic"), q.getSubject()));
                        q.setQuestionText(asString(item.get("questionText")));
                        q.setOptionA(asStringOrDefault(item.get("optionA"), "-"));
                        q.setOptionB(asStringOrDefault(item.get("optionB"), "-"));
                        q.setOptionC(asStringOrDefault(item.get("optionC"), "-"));
                        q.setOptionD(asStringOrDefault(item.get("optionD"), "-"));
                        q.setCorrectOption(asStringOrDefault(item.get("correctOption"), "A"));
                        q.setExplanation(asString(item.get("explanation")));
                        q.setMarks(asDouble(item.get("marks"), 1.0));
                        q.setApproved(asBoolean(item.get("approved"), true));
                        q.setVersion(asInt(item.get("version"), 1));
                        q.setQuestionType(asStringOrDefault(item.get("questionType"), "MCQ"));
                        toInsert.add(q);
                        existingCodes.add(qCode);
                    }
                    if (!toInsert.isEmpty()) {
                        questionRepository.saveAll(toInsert);
                        log.info("Seeded {} question(s) from classpath seed/questions.json.", toInsert.size());
                    }
                }
            }
        } catch (Exception e) {
            log.error("Failed to seed examinations/questions from classpath: {}", e.getMessage(), e);
        }
    }

    private void seedCandidatesAndTestEmployees() {
        try {
            ClassPathResource candidatesResource = new ClassPathResource("seed/candidates.json");
            if (!candidatesResource.exists()) {
                return;
            }

            Map<String, Long> examCodeToId = new HashMap<>();
            for (Examination exam : examinationRepository.findAll()) {
                if (exam.getCode() != null && exam.getId() != null) {
                    examCodeToId.put(exam.getCode(), exam.getId());
                }
            }

            Set<String> existingUsernames = new HashSet<>();
            Set<String> existingEmails = new HashSet<>();
            for (User u : userRepository.findAll()) {
                if (u.getUsername() != null) existingUsernames.add(u.getUsername().toLowerCase());
                if (u.getEmail() != null) existingEmails.add(u.getEmail().toLowerCase());
            }

            Set<String> existingEmpCodes = new HashSet<>();
            Map<String, Employee> employeeByEmail = new HashMap<>();
            for (Employee emp : employeeRepository.findAll()) {
                if (emp.getEmployeeCode() != null) existingEmpCodes.add(emp.getEmployeeCode().toUpperCase());
                if (emp.getUser() != null && emp.getUser().getEmail() != null) {
                    employeeByEmail.put(emp.getUser().getEmail().toLowerCase(), emp);
                }
            }

            try (InputStream is = candidatesResource.getInputStream()) {
                List<Map<String, Object>> candidates = objectMapper.readValue(is, new TypeReference<>() {});
                int createdCount = 0;
                int updatedCount = 0;

                for (Map<String, Object> item : candidates) {
                    String username = asString(item.get("username"));
                    String email = asString(item.get("email"));
                    String empCode = asString(item.get("employeeCode"));
                    if (username == null || email == null || empCode == null) {
                        continue;
                    }

                    String resolvedAssignedIds = resolveAssignedExamIds(item.get("assignedExamCodes"), examCodeToId);

                    String lowerUser = username.toLowerCase();
                    String lowerEmail = email.toLowerCase();
                    String upperCode = empCode.toUpperCase();

                    if (existingUsernames.contains(lowerUser)
                            || existingEmails.contains(lowerEmail)
                            || existingEmpCodes.contains(upperCode)) {
                        Employee existingEmp = employeeByEmail.get(lowerEmail);
                        if (existingEmp != null && (existingEmp.getAssignedExamIds() == null
                                || existingEmp.getAssignedExamIds().isBlank()
                                || "NONE".equalsIgnoreCase(existingEmp.getAssignedExamIds()))) {
                            existingEmp.setAssignedExamIds(resolvedAssignedIds);
                            employeeRepository.save(existingEmp);
                            updatedCount++;
                        }
                        continue;
                    }

                    String passwordHash = asString(item.get("passwordHash"));
                    if (passwordHash == null || passwordHash.isBlank()) {
                        continue;
                    }

                    User user = new User(
                            username,
                            passwordHash,
                            asStringOrDefault(item.get("fullName"), email),
                            email,
                            Role.EMPLOYEE
                    );
                    user.setEnabled(asBoolean(item.get("enabled"), true));
                    user = userRepository.save(user);

                    Employee emp = new Employee(
                            user,
                            empCode,
                            asStringOrDefault(item.get("department"), "General"),
                            asStringOrDefault(item.get("designation"), "Student"),
                            asString(item.get("phone"))
                    );
                    emp.setAccountStatus(AccountStatus.valueOf(asStringOrDefault(item.get("accountStatus"), "ACTIVE")));
                    emp.setExamEligibility(ExamEligibility.valueOf(asStringOrDefault(item.get("examEligibility"), "ELIGIBLE")));
                    emp.setJoiningDate(asString(item.get("joiningDate")));
                    emp.setAssignedExamIds(resolvedAssignedIds);
                    employeeRepository.save(emp);

                    existingUsernames.add(lowerUser);
                    existingEmails.add(lowerEmail);
                    existingEmpCodes.add(upperCode);
                    createdCount++;
                }

                if (createdCount > 0 || updatedCount > 0) {
                    log.info("Seeded {} candidate/test-employee accounts (updated {} exam assignments) from classpath seed/candidates.json.",
                            createdCount, updatedCount);
                }
            }
        } catch (Exception e) {
            log.error("Failed to seed candidates from classpath: {}", e.getMessage(), e);
        }
    }

    @SuppressWarnings("unchecked")
    private String resolveAssignedExamIds(Object rawCodes, Map<String, Long> examCodeToId) {
        if (!(rawCodes instanceof List<?> list) || list.isEmpty()) {
            return "ALL";
        }
        List<String> resolved = new ArrayList<>();
        for (Object obj : list) {
            if (obj == null) continue;
            String code = obj.toString().trim();
            if ("ALL".equalsIgnoreCase(code) || "NONE".equalsIgnoreCase(code)) {
                return code.toUpperCase();
            }
            Long examId = examCodeToId.get(code);
            if (examId != null) {
                resolved.add(String.valueOf(examId));
            }
        }
        return resolved.isEmpty() ? "ALL" : String.join(",", resolved);
    }

    private String asString(Object val) {
        return val != null ? val.toString() : null;
    }

    private String asStringOrDefault(Object val, String fallback) {
        if (val == null) return fallback;
        String s = val.toString();
        return s.isBlank() ? fallback : s;
    }

    private int asInt(Object val, int fallback) {
        return val instanceof Number n ? n.intValue() : fallback;
    }

    private double asDouble(Object val, double fallback) {
        return val instanceof Number n ? n.doubleValue() : fallback;
    }

    private boolean asBoolean(Object val, boolean fallback) {
        return val instanceof Boolean b ? b : fallback;
    }

    private void seedCodingProblems() {
        try {
            ClassPathResource resource = new ClassPathResource("seed/coding_problems.json");
            if (!resource.exists()) {
                log.info("No seed/coding_problems.json found on classpath; skipping coding problems seed.");
                return;
            }
            List<Map<String, Object>> problems;
            try (InputStream is = resource.getInputStream()) {
                problems = objectMapper.readValue(is, new TypeReference<>() {});
            }
            if (problems == null || problems.isEmpty()) {
                return;
            }

            Set<String> existingTitles = new HashSet<>();
            for (Map<String, Object> existing : codeExecutionService.getAllCustomProblemsAdmin()) {
                String t = asString(existing.get("title"));
                if (t != null) {
                    existingTitles.add(t.trim().toLowerCase(Locale.ROOT));
                }
            }

            int created = 0;
            for (Map<String, Object> problem : problems) {
                String title = asString(problem.get("title"));
                if (title == null || title.isBlank()) {
                    continue;
                }
                if (existingTitles.contains(title.trim().toLowerCase(Locale.ROOT))) {
                    continue;
                }
                codeExecutionService.createCustomProblem(problem);
                existingTitles.add(title.trim().toLowerCase(Locale.ROOT));
                created++;
            }
            if (created > 0) {
                log.info("Seeded {} coding problems from classpath JSON.", created);
            }
        } catch (Exception e) {
            log.warn("Failed to seed coding problems from classpath JSON: {}", e.getMessage());
        }
    }
}
