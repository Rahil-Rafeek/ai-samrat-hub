package com.aisamrat.examhub;

import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.UserRepository;
import com.aisamrat.examhub.service.CandidateIntakeService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class CandidateIntakeTest {

    @Autowired
    private CandidateIntakeService intakeService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    @Test
    @DisplayName("Bulk intake form creation, public submission, pending isolation, and admin approval/rejection")
    @Transactional
    void testBulkIntakeFlow() {
        // 1. Admin creates and saves a customizable form
        Map<String, Object> saved = intakeService.saveForm(Map.of(
                "title", "Campus Intake 2026",
                "description", "Submit your details for approval",
                "active", true,
                "fields", List.of(
                        Map.of("key", "fullName", "label", "Full Name", "type", "text", "required", true),
                        Map.of("key", "email", "label", "Email Address", "type", "email", "required", true),
                        Map.of("key", "department", "label", "Department", "type", "text", "required", false),
                        Map.of("key", "college", "label", "College", "type", "text", "required", false)
                )
        ));

        @SuppressWarnings("unchecked")
        Map<String, Object> form = (Map<String, Object>) saved.get("form");
        String token = (String) form.get("publicToken");
        assertNotNull(token);
        assertFalse(token.isBlank());

        // 2. Public loads form via token
        Map<String, Object> publicForm = intakeService.getPublicForm(token);
        assertEquals("Campus Intake 2026", publicForm.get("title"));

        // 3. Individuals submit responses
        intakeService.submit(token, Map.of("answers", Map.of(
                "fullName", "Deepak Candidate",
                "email", "deepak.intake@example.com",
                "department", "AIML",
                "college", "ABC Institute"
        )));
        intakeService.submit(token, Map.of("answers", Map.of(
                "fullName", "Sravya Candidate",
                "email", "sravya.intake@example.com",
                "department", "AIML",
                "college", "XYZ Institute"
        )));

        // Verify NOT yet stored in user/employee roster database before admin approval
        assertTrue(userRepository.findByEmailIgnoreCase("deepak.intake@example.com").isEmpty());
        assertTrue(userRepository.findByEmailIgnoreCase("sravya.intake@example.com").isEmpty());

        // 4. Admin views pending submissions
        List<Map<String, Object>> pending = intakeService.getPendingSubmissions();
        assertEquals(2, pending.size());

        Long deepakId = pending.stream()
                .filter(item -> "deepak.intake@example.com".equals(item.get("email")))
                .map(item -> ((Number) item.get("id")).longValue())
                .findFirst()
                .orElseThrow();

        Long sravyaId = pending.stream()
                .filter(item -> "sravya.intake@example.com".equals(item.get("email")))
                .map(item -> ((Number) item.get("id")).longValue())
                .findFirst()
                .orElseThrow();

        // 5. Admin approves Deepak -> stored in users & employees database
        Map<String, Object> approveRes = intakeService.approve(List.of(deepakId), "admin");
        assertEquals(1, approveRes.get("approvedCount"));
        assertTrue(userRepository.findByEmailIgnoreCase("deepak.intake@example.com").isPresent());
        var deepakEmp = employeeRepository.findAll().stream()
                .filter(e -> "deepak.intake@example.com".equalsIgnoreCase(e.getUser().getEmail()))
                .findFirst()
                .orElseThrow();
        assertEquals("AIML", deepakEmp.getDepartment());
        assertNotNull(deepakEmp.getProfileDataJson());
        assertTrue(deepakEmp.getProfileDataJson().contains("ABC Institute"));

        // 6. Admin rejects Sravya -> removed from pending and NOT stored in users/employees
        Map<String, Object> rejectRes = intakeService.reject(List.of(sravyaId), "admin");
        assertEquals(1, rejectRes.get("rejectedCount"));
        assertTrue(userRepository.findByEmailIgnoreCase("sravya.intake@example.com").isEmpty());
        assertTrue(intakeService.getPendingSubmissions().isEmpty());
    }
}
