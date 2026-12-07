package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.AttemptStatus;
import com.aisamrat.examhub.enums.CertificateGrade;
import com.aisamrat.examhub.enums.EvaluationStatus;

import java.util.List;

public record SubmitExamResponse(
        String attemptUuid,
        AttemptStatus status,
        EvaluationStatus evaluationStatus,
        String examType,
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
