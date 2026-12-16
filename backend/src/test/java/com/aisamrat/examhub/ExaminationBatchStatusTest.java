package com.aisamrat.examhub;

import com.aisamrat.examhub.dto.ExaminationBatchStatusDto;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.Examination;
import com.aisamrat.examhub.entity.User;
import com.aisamrat.examhub.enums.ProctoringMode;
import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.ExaminationRepository;
import com.aisamrat.examhub.repository.UserRepository;
import com.aisamrat.examhub.service.ExaminationBatchStatusService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class ExaminationBatchStatusTest {

    @Autowired
    private ExaminationBatchStatusService batchStatusService;

    @Autowired
    private ExaminationRepository examinationRepository;

    @Autowired
    private EmployeeRepository employeeRepository;

    @Autowired
    private UserRepository userRepository;

    @Test
    @Transactional
    void maintainsIndependentBatchStatusAndDirectExamStatus() {
        Examination exam = createExam("BATCH_STATUS_TEST");
        exam = examinationRepository.save(exam);

        User groupTwoUser = userRepository.save(
                new User("batch-status-group2", "x", "Batch Two", "batch-status-group2@example.com", Role.EMPLOYEE)
        );
        Employee groupTwo = new Employee(groupTwoUser, "BATCH-STATUS-G2", "VVIT", "Student", "");
        groupTwo.setAssignedExamIds(String.valueOf(exam.getId()));
        employeeRepository.save(groupTwo);

        List<ExaminationBatchStatusDto> statuses = batchStatusService.getBatchStatuses(exam);
        assertEquals(2, statuses.size());
        assertTrue(statuses.stream().anyMatch(status -> status.batchKey().equals("GROUP_1")));
        assertTrue(statuses.stream().anyMatch(status -> status.batchKey().equals("GROUP_2")));

        batchStatusService.setBatchStatuses(exam, List.of("GROUP_1"), true);
        assertTrue(examinationRepository.findById(exam.getId()).orElseThrow().isActive());

        batchStatusService.setBatchStatuses(exam, List.of("GROUP_1"), false);
        assertFalse(examinationRepository.findById(exam.getId()).orElseThrow().isActive());

        batchStatusService.setBatchStatuses(exam, List.of("GROUP_2"), true);
        assertTrue(examinationRepository.findById(exam.getId()).orElseThrow().isActive());
        assertTrue(batchStatusService.getBatchStatuses(exam).stream()
                .filter(status -> status.batchKey().equals("GROUP_2"))
                .allMatch(ExaminationBatchStatusDto::active));

        Examination directExam = examinationRepository.save(createExam("DIRECT_STATUS_TEST"));
        batchStatusService.setBatchStatuses(directExam, List.of(), true);
        examinationRepository.save(directExam);
        assertTrue(examinationRepository.findById(directExam.getId()).orElseThrow().isActive());

        batchStatusService.setBatchStatuses(directExam, List.of(), false);
        examinationRepository.save(directExam);
        assertFalse(examinationRepository.findById(directExam.getId()).orElseThrow().isActive());
    }

    private Examination createExam(String code) {
        Examination exam = new Examination();
        exam.setTitle(code);
        exam.setCode(code);
        exam.setSubject("Test");
        exam.setSetName("A");
        exam.setDurationMinutes(60);
        exam.setTotalQuestions(1);
        exam.setMarksPerQuestion(2.0);
        exam.setTotalMarks(2.0);
        exam.setPassingPercentage(60.0);
        exam.setProctoringMode(ProctoringMode.CALIBRATED);
        exam.setActive(false);
        exam.setExamType("MCQ");
        return exam;
    }
}
