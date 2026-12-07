package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.Difficulty;
import com.aisamrat.examhub.enums.ProctoringMode;

import java.util.List;

public record CreatePseudocodeExamRequest(
        String title,
        String subject,
        Integer durationMinutes,
        Double passingPercentage,
        ProctoringMode proctoringMode,
        String instructions,
        List<PseudocodeQuestionInput> questions
) {
    public record PseudocodeQuestionInput(
            String questionText,
            String topic,
            Difficulty difficulty,
            Double marks,
            String starterTemplate,
            String referenceSolution
    ) {}
}
