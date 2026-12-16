package com.aisamrat.examhub.service;

import com.aisamrat.examhub.dto.ExaminationBatchStatusDto;
import com.aisamrat.examhub.entity.Employee;
import com.aisamrat.examhub.entity.Examination;
import com.aisamrat.examhub.entity.ExaminationBatchStatus;
import com.aisamrat.examhub.repository.EmployeeRepository;
import com.aisamrat.examhub.repository.ExaminationBatchStatusRepository;
import com.aisamrat.examhub.repository.ExaminationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class ExaminationBatchStatusService {

    private static final Map<String, String> BATCH_NAMES = Map.of(
            "GROUP_1", "Group 1 · Shortlisted",
            "GROUP_2", "Group 2 · VVIT & BMSIT"
    );

    private final ExaminationBatchStatusRepository statusRepository;
    private final EmployeeRepository employeeRepository;
    private final ExaminationRepository examinationRepository;

    public ExaminationBatchStatusService(
            ExaminationBatchStatusRepository statusRepository,
            EmployeeRepository employeeRepository,
            ExaminationRepository examinationRepository) {
        this.statusRepository = statusRepository;
        this.employeeRepository = employeeRepository;
        this.examinationRepository = examinationRepository;
    }

    @Transactional
    public List<ExaminationBatchStatusDto> getBatchStatuses(Examination exam) {
        Map<String, Integer> assignedCounts = assignedCandidateCounts(exam.getId());
        List<ExaminationBatchStatus> statuses = statusRepository.findByExaminationIdOrderByBatchKeyAsc(exam.getId());
        Map<String, ExaminationBatchStatus> byKey = new HashMap<>();
        statuses.forEach(status -> byKey.put(status.getBatchKey(), status));

        for (String batchKey : assignedCounts.keySet()) {
            ExaminationBatchStatus status = byKey.get(batchKey);
            if (status == null) {
                status = statusRepository.save(new ExaminationBatchStatus(
                        exam,
                        batchKey,
                        BATCH_NAMES.getOrDefault(batchKey, batchKey)
                ));
                if (exam.isActive() && activeBatchIds(exam).contains(batchKey)) {
                    status.setActive(true);
                    statusRepository.save(status);
                }
            }
            byKey.put(batchKey, status);
        }

        List<ExaminationBatchStatusDto> result = new ArrayList<>();
        for (String batchKey : List.of("GROUP_1", "GROUP_2")) {
            ExaminationBatchStatus status = byKey.get(batchKey);
            if (status != null && assignedCounts.containsKey(batchKey)) {
                result.add(new ExaminationBatchStatusDto(
                        batchKey,
                        status.getBatchName(),
                        status.isActive(),
                        assignedCounts.get(batchKey)
                ));
            }
        }
        synchronizeOverallExamStatus(exam, result);
        examinationRepository.save(exam);
        return result;
    }

    @Transactional
    public void setBatchStatuses(Examination exam, List<String> batchKeys, boolean active) {
        if (batchKeys == null || batchKeys.isEmpty()) {
            exam.setActive(active);
            exam.setActiveBatchIds("");
            return;
        }

        Map<String, Integer> assignedCounts = assignedCandidateCounts(exam.getId());
        for (String batchKey : batchKeys) {
            if (!assignedCounts.containsKey(batchKey)) {
                throw new IllegalArgumentException("Batch is not assigned to this examination: " + batchKey);
            }
            ExaminationBatchStatus status = statusRepository
                    .findByExaminationIdAndBatchKey(exam.getId(), batchKey)
                    .orElseGet(() -> statusRepository.save(new ExaminationBatchStatus(
                            exam,
                            batchKey,
                            BATCH_NAMES.getOrDefault(batchKey, batchKey)
                    )));
            status.setActive(active);
            statusRepository.save(status);
        }

        List<ExaminationBatchStatusDto> statuses = getBatchStatuses(exam);
        synchronizeOverallExamStatus(exam, statuses);
        examinationRepository.save(exam);
    }

    public boolean isBatchAllowed(Examination exam, Employee employee) {
        List<ExaminationBatchStatusDto> statuses = getBatchStatuses(exam);
        if (statuses.isEmpty()) {
            return exam.isActive();
        }
        String batchKey = batchKeyFor(employee);
        return statuses.stream()
                .filter(status -> status.batchKey().equals(batchKey))
                .anyMatch(ExaminationBatchStatusDto::active);
    }

    private Map<String, Integer> assignedCandidateCounts(Long examId) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Employee employee : employeeRepository.findAll()) {
            if (!hasExamAccess(employee, examId)) {
                continue;
            }
            String batchKey = batchKeyFor(employee);
            counts.merge(batchKey, 1, Integer::sum);
        }
        return counts;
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

    private String batchKeyFor(Employee employee) {
        String groupText = ((employee.getDepartment() == null ? "" : employee.getDepartment()) + " "
                + (employee.getDesignation() == null ? "" : employee.getDesignation()));
        return groupText.matches("(?i).*\\b(vvit|bmsit)\\b.*") ? "GROUP_2" : "GROUP_1";
    }

    private Set<String> activeBatchIds(Examination exam) {
        String raw = exam.getActiveBatchIds();
        if (raw == null || raw.isBlank()) {
            return Set.of();
        }
        return Set.of(raw.split(","));
    }

    private void synchronizeOverallExamStatus(Examination exam, List<ExaminationBatchStatusDto> statuses) {
        if (statuses.isEmpty()) {
            return;
        }
        boolean anyActive = statuses.stream().anyMatch(ExaminationBatchStatusDto::active);
        exam.setActive(anyActive);
        exam.setActiveBatchIds(statuses.stream()
                .filter(ExaminationBatchStatusDto::active)
                .map(ExaminationBatchStatusDto::batchKey)
                .sorted()
                .reduce((left, right) -> left + "," + right)
                .orElse(""));
    }
}
