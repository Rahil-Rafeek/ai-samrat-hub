package com.aisamrat.examhub.dto;

public record AutosaveAnswerRequest(
        Integer displayOrder, // 1 to 50
        String selectedOption, // "A", "B", "C", "D" or null to clear
        Boolean isMarkedForReview,
        Boolean isVisited,
        String textResponse
) {
    public AutosaveAnswerRequest(Integer displayOrder, String selectedOption, Boolean isMarkedForReview, Boolean isVisited) {
        this(displayOrder, selectedOption, isMarkedForReview, isVisited, null);
    }
}

