package com.aisamrat.examhub.dto;

public record CandidateImportRowDto(
        int rowNumber,
        String fullName,
        String email,
        String department,
        String designation,
        String phone,
        String error
) {}
