package com.aisamrat.examhub.service;

import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.User;
import com.aisamrat.examhub.enums.AccountStatus;
import com.aisamrat.examhub.enums.ExamEligibility;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;

@Service
public class DataInitializerService implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataInitializerService.class);

    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;
    private final Environment environment;

    public DataInitializerService(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            PasswordEncoder passwordEncoder,
            JdbcTemplate jdbcTemplate,
            Environment environment) {
        this.userRepository = userRepository;
        this.employeeRepository = employeeRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbcTemplate = jdbcTemplate;
        this.environment = environment;
    }

    @Override
    @Transactional
    public void run(String... args) {
        log.info("Starting AI SAMRAT Assessment Hub initialization...");
        ensureSchemaCompatibility();

        boolean isTestProfile = environment != null
                && Arrays.asList(environment.getActiveProfiles()).contains("test");
        seedBootstrapAdmin(isTestProfile);

        log.info("AI SAMRAT Assessment Hub initialization complete.");
    }

    private void ensureSchemaCompatibility() {
        if (jdbcTemplate == null) {
            return;
        }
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

            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS exam_date DATE");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revocation_reason VARCHAR(500)");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS revoked_by VARCHAR(100)");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS signatory_name VARCHAR(100) DEFAULT 'Deepak Ganer'");
            jdbcTemplate.execute("ALTER TABLE certificates ADD COLUMN IF NOT EXISTS signatory_title VARCHAR(150) DEFAULT 'Director & Authorised Signatory'");
            jdbcTemplate.execute("UPDATE certificates SET signatory_name = 'Deepak Ganer' WHERE signatory_name IS NULL");
            jdbcTemplate.execute("UPDATE certificates SET signatory_title = 'Director & Authorised Signatory' WHERE signatory_title IS NULL");

            jdbcTemplate.execute("ALTER TABLE examinations ADD COLUMN IF NOT EXISTS exam_type VARCHAR(30) DEFAULT 'MCQ'");
            jdbcTemplate.execute("UPDATE examinations SET exam_type = 'MCQ' WHERE exam_type IS NULL");
            jdbcTemplate.execute("ALTER TABLE examinations ADD COLUMN IF NOT EXISTS active_batch_ids VARCHAR(100) DEFAULT ''");
            jdbcTemplate.execute("UPDATE examinations SET active_batch_ids = '' WHERE active_batch_ids IS NULL");
            jdbcTemplate.execute("ALTER TABLE attempt_questions ADD COLUMN IF NOT EXISTS text_response TEXT");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS has_logged_in BOOLEAN NOT NULL DEFAULT FALSE");
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP");
            jdbcTemplate.execute("ALTER TABLE questions ADD COLUMN IF NOT EXISTS source VARCHAR(30) DEFAULT 'MANUAL'");
            jdbcTemplate.execute("UPDATE questions SET source = 'MANUAL' WHERE source IS NULL");
            log.info("Schema compatibility verified successfully.");
        } catch (Exception ex) {
            log.warn("Schema compatibility notice: {}", ex.getMessage());
        }
    }

    private void seedBootstrapAdmin(boolean includeTestDemoEmployee) {
        if (!userRepository.existsByUsername("admin")) {
            User admin = new User(
                    "admin",
                    passwordEncoder.encode("Admin@1234"),
                    "System Administrator",
                    "admin@aisamrat.com",
                    Role.SUPER_ADMIN
            );
            userRepository.save(admin);
            log.info("Seeded bootstrap admin account.");
        }

        if (includeTestDemoEmployee && !userRepository.existsByUsername("emp001")) {
            User employeeUser = new User(
                    "emp001",
                    passwordEncoder.encode("Emp@1234"),
                    "Test Employee",
                    "employee@aisamrat.com",
                    Role.EMPLOYEE
            );
            employeeUser.setEnabled(true);
            employeeUser = userRepository.save(employeeUser);

            Employee employee = new Employee(
                    employeeUser,
                    "EMP-2026-001",
                    "Engineering",
                    "Software Engineer",
                    "+91-9000000001"
            );
            employee.setAccountStatus(AccountStatus.ACTIVE);
            employee.setExamEligibility(ExamEligibility.ELIGIBLE);
            employee.setAssignedExamIds("ALL");
            employeeRepository.save(employee);
        }
    }
}
