package com.aisamrat.examhub.dto;

import java.util.Map;

public record AnswerComparisonDto(
        int displayOrder,
        String questionType,
        String questionText,
        Map<String, String> options,
        String selectedOption,
        String selectedOptionText,
        String textResponse,
        String correctOption,
        String correctOptionText,
        boolean isCorrect,
        double marksAwarded
) {}
