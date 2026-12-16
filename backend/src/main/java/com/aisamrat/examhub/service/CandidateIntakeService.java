package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.EmployeeDetailDto;
import com.aisamrat.examhub.dto.NewEmployeeRegistrationRequest;
import com.aisamrat.examhub.entity.AuditLog;
import com.aisamrat.examhub.entity.CandidateIntakeForm;
import com.aisamrat.examhub.entity.CandidateIntakeSubmission;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.enums.ExamEligibility;
import com.aisamrat.examhub.repository.AuditLogRepository;
import com.aisamrat.examhub.repository.CandidateIntakeFormRepository;
import com.aisamrat.examhub.repository.CandidateIntakeSubmissionRepository;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.UserRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.regex.Pattern;

@Service
public class CandidateIntakeService {
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Set<String> FIELD_TYPES = Set.of("text", "email", "tel", "number", "textarea", "select", "date");
    private static final TypeReference<List<Map<String, Object>>> FIELD_LIST = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> OBJECT_MAP = new TypeReference<>() {};

    private final CandidateIntakeFormRepository formRepository;
    private final CandidateIntakeSubmissionRepository submissionRepository;
    private final EmployeeRepository employeeRepository;
    private final UserRepository userRepository;
    private final AuditLogRepository auditLogRepository;
    private final EmployeeOnboardingService onboardingService;
    private final ObjectMapper objectMapper;

    public CandidateIntakeService(CandidateIntakeFormRepository formRepository,
            CandidateIntakeSubmissionRepository submissionRepository,
            EmployeeRepository employeeRepository, UserRepository userRepository,
            AuditLogRepository auditLogRepository,
            EmployeeOnboardingService onboardingService, ObjectMapper objectMapper) {
        this.formRepository = formRepository;
        this.submissionRepository = submissionRepository;
        this.employeeRepository = employeeRepository;
        this.userRepository = userRepository;
        this.auditLogRepository = auditLogRepository;
        this.onboardingService = onboardingService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getAdminForm() {
        CandidateIntakeForm form = formRepository.findFirstByOrderByIdAsc().orElse(null);
        return form == null ? Map.of("form", Map.of(), "hasForm", false)
                : Map.of("form", formData(form), "hasForm", true);
    }

    @Transactional
    public Map<String, Object> saveForm(Map<String, Object> payload) {
        String title = text(payload.get("title")).trim();
        String description = text(payload.get("description")).trim();
        Object rawFields = payload.get("fields");
        if (title.isBlank() || title.length() > 160) throw new IllegalArgumentException("Form title is required and must be 160 characters or fewer.");
        if (!(rawFields instanceof List<?> values) || values.size() < 2 || values.size() > 25) {
            throw new IllegalArgumentException("Add between 2 and 25 form fields, including name and email.");
        }
        List<Map<String, Object>> fields = new ArrayList<>();
        Set<String> keys = new HashSet<>();
        boolean hasName = false, hasEmail = false;
        for (Object value : values) {
            if (!(value instanceof Map<?, ?> raw)) continue;
            String key = text(raw.get("key")).trim();
            String label = text(raw.get("label")).trim();
            String type = text(raw.get("type")).trim().toLowerCase(Locale.ROOT);
            boolean required = Boolean.TRUE.equals(raw.get("required"));
            if (!key.matches("[A-Za-z][A-Za-z0-9_]{1,39}") || !keys.add(key)) throw new IllegalArgumentException("Each field needs a unique valid field key.");
            if (label.isBlank() || label.length() > 100) throw new IllegalArgumentException("Field labels are required and must be 100 characters or fewer.");
            if (!FIELD_TYPES.contains(type)) throw new IllegalArgumentException("Unsupported field type: " + type);
            if (key.equals("fullName")) { hasName = true; required = true; }
            if (key.equals("email")) { hasEmail = true; required = true; type = "email"; }
            Map<String, Object> field = new LinkedHashMap<>();
            field.put("key", key);
            field.put("label", label);
            field.put("type", type);
            field.put("required", required);
            if (type.equals("select")) field.put("options", parseOptions(raw.get("options")));
            fields.add(field);
        }
        if (!hasName || !hasEmail) throw new IllegalArgumentException("Keep the required Full name and Email fields in the form.");

        CandidateIntakeForm form = formRepository.findFirstByOrderByIdAsc().orElseGet(() -> {
            CandidateIntakeForm created = new CandidateIntakeForm();
            created.setPublicToken(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
            return created;
        });
        form.setTitle(title);
        form.setDescription(description.length() > 1000 ? description.substring(0, 1000) : description);
        form.setFieldsJson(writeJson(fields));
        form.setActive(Boolean.TRUE.equals(payload.get("active")));
        return Map.of("form", formData(formRepository.save(form)), "hasForm", true);
    }

    @Transactional
    public Map<String, Object> regenerateToken() {
        CandidateIntakeForm form = formRepository.findFirstByOrderByIdAsc()
                .orElseThrow(() -> new IllegalArgumentException("Save the form first before regenerating its share link."));
        form.setPublicToken(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
        return Map.of("form", formData(formRepository.save(form)), "hasForm", true);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getPublicForm(String token) {
        CandidateIntakeForm form = formRepository.findByPublicToken(token).filter(CandidateIntakeForm::isActive)
                .orElseThrow(() -> new IllegalArgumentException("This registration form is unavailable."));
        return Map.of("title", form.getTitle(), "description", form.getDescription() == null ? "" : form.getDescription(), "fields", fields(form));
    }

    @Transactional
    public Map<String, Object> submit(String token, Map<String, Object> payload) {
        CandidateIntakeForm form = formRepository.findByPublicToken(token).filter(CandidateIntakeForm::isActive)
                .orElseThrow(() -> new IllegalArgumentException("This registration form is unavailable."));
        Object rawAnswers = payload.get("answers");
        if (!(rawAnswers instanceof Map<?, ?> rawMap)) throw new IllegalArgumentException("Form answers are required.");
        Map<String, Object> submitted = new LinkedHashMap<>();
        String fullName = "", email = "";
        for (Map<String, Object> field : fields(form)) {
            String key = field.get("key").toString();
            String value = text(rawMap.get(key)).trim();
            if (Boolean.TRUE.equals(field.get("required")) && value.isBlank()) {
                throw new IllegalArgumentException(field.get("label") + " is required.");
            }
            if (value.length() > 3000) throw new IllegalArgumentException(field.get("label") + " is too long.");
            if (key.equals("email")) {
                email = value.toLowerCase(Locale.ROOT);
                if (!EMAIL.matcher(email).matches()) throw new IllegalArgumentException("Enter a valid email address.");
                value = email;
            }
            if (key.equals("fullName")) fullName = value;
            if ("select".equals(field.get("type")) && !value.isBlank()) {
                @SuppressWarnings("unchecked") List<String> options = (List<String>) field.getOrDefault("options", List.of());
                if (!options.contains(value)) throw new IllegalArgumentException("Select a valid option for " + field.get("label") + ".");
            }
            submitted.put(key, value);
        }
        if (fullName.isBlank()) throw new IllegalArgumentException("Full name is required.");
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) throw new IllegalArgumentException("An account with this email already exists.");
        if (submissionRepository.existsByFormIdAndEmailIgnoreCaseAndStatus(form.getId(), email, "PENDING")) {
            throw new IllegalArgumentException("A pending application with this email has already been received.");
        }
        if (writeJson(submitted).length() > 24000) throw new IllegalArgumentException("Submitted form data is too large.");
        CandidateIntakeSubmission submission = new CandidateIntakeSubmission();
        submission.setForm(form);
        submission.setFullName(fullName);
        submission.setEmail(email);
        submission.setDataJson(writeJson(submitted));
        submissionRepository.save(submission);
        return Map.of("success", true, "message", "Your details were submitted for administrator review.");
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getPendingSubmissions() {
        List<CandidateIntakeSubmission> pending = submissionRepository.findByStatusOrderBySubmittedAtDesc("PENDING");
        Map<String, Long> emailCounts = new HashMap<>();
        for (CandidateIntakeSubmission item : pending) {
            emailCounts.merge(item.getEmail().toLowerCase(Locale.ROOT), 1L, Long::sum);
        }
        return pending.stream().map(item -> {
            String lowerEmail = item.getEmail().toLowerCase(Locale.ROOT);
            String issue = "";
            if (userRepository.findByEmailIgnoreCase(lowerEmail).isPresent()) {
                issue = "Email already registered";
            } else if (emailCounts.getOrDefault(lowerEmail, 0L) > 1) {
                issue = "Possible duplicate";
            }
            return submissionData(item, issue);
        }).toList();
    }

    @Transactional
    public Map<String, Object> approve(List<Long> ids, String adminUsername) {
        List<CandidateIntakeSubmission> selected = selectedPending(ids);
        Set<String> selectedEmails = new HashSet<>();
        for (CandidateIntakeSubmission item : selected) {
            if (!selectedEmails.add(item.getEmail().toLowerCase(Locale.ROOT)) || userRepository.findByEmailIgnoreCase(item.getEmail()).isPresent()) {
                throw new IllegalArgumentException("One or more selected email addresses already have an account. Remove them from this approval and refresh the list.");
            }
        }
        for (CandidateIntakeSubmission item : selected) {
            Map<String, Object> answers = readAnswers(item.getDataJson());
            String department = answer(answers, "department", "Engineering");
            String designation = answer(answers, "designation", "Candidate");
            String phone = answer(answers, "phone", "");
            EmployeeDetailDto created = onboardingService.registerNewEmployee(new NewEmployeeRegistrationRequest(
                    item.getFullName(), item.getEmail(), department, designation, phone,
                    null, ExamEligibility.ELIGIBLE, "NONE"), adminUsername);
            Employee employee = employeeRepository.findById(created.id()).orElseThrow();
            employee.setProfileDataJson(item.getDataJson());
            employeeRepository.save(employee);
            item.setStatus("APPROVED");
            submissionRepository.save(item);
        }
        auditLogRepository.save(new AuditLog(
                adminUsername != null ? adminUsername : "admin",
                "BULK_INTAKE_APPROVED",
                "APPROVED",
                "Approved " + selected.size() + " candidate intake submission(s).",
                null));
        return Map.of("approvedCount", selected.size(), "message", selected.size() + " candidate account(s) created. Activation invitations have been sent.");
    }

    @Transactional
    public Map<String, Object> reject(List<Long> ids, String adminUsername) {
        List<CandidateIntakeSubmission> selected = selectedPending(ids);
        selected.forEach(item -> item.setStatus("REJECTED"));
        submissionRepository.saveAll(selected);
        auditLogRepository.save(new AuditLog(
                adminUsername != null ? adminUsername : "admin",
                "BULK_INTAKE_REJECTED",
                "REJECTED",
                "Rejected " + selected.size() + " candidate intake submission(s).",
                null));
        return Map.of("rejectedCount", selected.size(), "message", selected.size() + " submission(s) rejected.");
    }

    private List<CandidateIntakeSubmission> selectedPending(List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 500) throw new IllegalArgumentException("Select between 1 and 500 submissions.");
        List<Long> unique = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (unique.size() != ids.size()) throw new IllegalArgumentException("Selection contains duplicate submission IDs.");
        List<CandidateIntakeSubmission> selected = submissionRepository.findAllById(unique);
        if (selected.size() != unique.size() || selected.stream().anyMatch(item -> !"PENDING".equals(item.getStatus()))) {
            throw new IllegalArgumentException("One or more applications are no longer pending. Refresh the list.");
        }
        return selected;
    }

    private Map<String, Object> formData(CandidateIntakeForm form) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", form.getId());
        data.put("publicToken", form.getPublicToken());
        data.put("title", form.getTitle());
        data.put("description", form.getDescription() == null ? "" : form.getDescription());
        data.put("fields", fields(form));
        data.put("active", form.isActive());
        return data;
    }

    private Map<String, Object> submissionData(CandidateIntakeSubmission submission, String issue) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", submission.getId());
        result.put("fullName", submission.getFullName());
        result.put("email", submission.getEmail());
        result.put("answers", readAnswers(submission.getDataJson()));
        result.put("submittedAt", submission.getSubmittedAt());
        result.put("status", submission.getStatus());
        result.put("formTitle", submission.getForm() != null ? submission.getForm().getTitle() : "Intake form");
        result.put("issue", issue == null ? "" : issue);
        return result;
    }

    private List<Map<String, Object>> fields(CandidateIntakeForm form) {
        try { return objectMapper.readValue(form.getFieldsJson(), FIELD_LIST); }
        catch (Exception ex) { throw new IllegalStateException("The saved registration form could not be read.", ex); }
    }

    private Map<String, Object> readAnswers(String json) {
        try { return objectMapper.readValue(json, OBJECT_MAP); }
        catch (Exception ex) { throw new IllegalStateException("A saved application could not be read.", ex); }
    }

    private String writeJson(Object value) {
        try { return objectMapper.writeValueAsString(value); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Form data could not be saved.", ex); }
    }

    private List<String> parseOptions(Object raw) {
        if (raw instanceof List<?> list) return list.stream().map(this::text).map(String::trim).filter(s -> !s.isBlank()).distinct().limit(50).toList();
        return Arrays.stream(text(raw).split("[,\\n]")).map(String::trim).filter(s -> !s.isBlank()).distinct().limit(50).toList();
    }

    private String answer(Map<String, Object> answers, String key, String fallback) {
        String value = text(answers.get(key)).trim();
        return value.isBlank() ? fallback : value;
    }

    private String text(Object value) { return value == null ? "" : value.toString(); }
}
