package com.aisamrat.examhub.service;

import com.aisamrat.examhub.entity.*;
import com.aisamrat.examhub.enums.Difficulty;
import com.aisamrat.examhub.enums.ProctoringMode;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.InputStream;
import java.util.List;
import java.util.Map;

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
            JdbcTemplate jdbcTemplate) {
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
    }

    @Override
    @Transactional
    public void run(String... args) throws Exception {
        log.info("Starting AI SAMRAT Assessment Hub seed data initialization...");

        // 0. Ensure schema compatibility for H2/PostgreSQL
        ensureSchemaCompatibility();

        // 1. Seed Departments
        seedDepartments();

        // 2. Seed Users & Demo Accounts
        seedUsersAndEmployees();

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

    private void seedUsersAndEmployees() {
        if (!userRepository.existsByUsername("admin")) {
            User admin = new User("admin", passwordEncoder.encode("Admin@1234"), "System Administrator", "admin@aisamrat.com", Role.SUPER_ADMIN);
            userRepository.save(admin);
            log.info("Seeded Admin user: admin@aisamrat.com");
        }

        if (!userRepository.existsByUsername("emp001")) {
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
}
