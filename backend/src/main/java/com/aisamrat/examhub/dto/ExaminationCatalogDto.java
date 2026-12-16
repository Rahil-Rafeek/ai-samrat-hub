package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.ProctoringMode;

import java.util.List;

public record ExaminationCatalogDto(
        Long id,
        String title,
        String code,
        String subject,
        String setName,
        Integer durationMinutes,
        Integer totalQuestions,
        Double marksPerQuestion,
        Double totalMarks,
        Double passingPercentage,
        ProctoringMode proctoringMode,
        String examType,
        boolean isActive,
        String instructions,
        List<ExaminationBatchStatusDto> batchStatuses
) {}
