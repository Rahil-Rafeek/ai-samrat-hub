package com.aisamrat.examhub.dto;

public record ExaminationBatchStatusDto(
        String batchKey,
        String batchName,
        boolean active,
        int assignedCandidateCount
) {}
