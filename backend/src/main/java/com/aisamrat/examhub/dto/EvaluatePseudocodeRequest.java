package com.aisamrat.examhub.dto;

import java.util.List;

public record EvaluatePseudocodeRequest(
        List<QuestionMarkInput> questionMarks,
        String remarks
) {
    public record QuestionMarkInput(
            Integer displayOrder,
            Double marksAwarded
    ) {}
}
