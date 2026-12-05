package com.aisamrat.examhub.dto;

import java.util.Map;

public record AnswerComparisonDto(
        int displayOrder,
        String questionText,
        Map<String, String> options,
        String selectedOption,
        String selectedOptionText,
        String correctOption,
        String correctOptionText,
        boolean isCorrect,
        double marksAwarded
) {}
