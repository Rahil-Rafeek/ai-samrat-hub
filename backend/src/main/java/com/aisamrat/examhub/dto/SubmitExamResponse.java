package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.AttemptStatus;
import com.aisamrat.examhub.enums.CertificateGrade;

import java.util.List;

public record SubmitExamResponse(
        String attemptUuid,
        AttemptStatus status,
        Double score,
        Double maxScore,
        Double percentage,
        boolean isPassed,
        CertificateGrade grade,
        String gradeDisplayName,
        String certificateCode,
        String message,
        int totalQuestions,
        int answeredCount,
        int correctCount,
        List<AnswerComparisonDto> answerComparisons
) {}
