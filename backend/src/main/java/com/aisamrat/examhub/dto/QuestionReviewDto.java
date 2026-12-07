package com.aisamrat.examhub.dto;

import java.util.Map;

public record QuestionReviewDto(
        Integer displayOrder,
        String questionCode,
        String subject,
        String topic,
        String difficulty,
        String questionType,
        String questionText,
        Map<String, String> options,
        String selectedOption, // What the employee picked
        String textResponse,   // Written pseudocode response
        String correctOption,  // What the correct answer was
        boolean isCorrect,
        Double marksAwarded,
        Double maxMarks,
        String explanation
) {}

