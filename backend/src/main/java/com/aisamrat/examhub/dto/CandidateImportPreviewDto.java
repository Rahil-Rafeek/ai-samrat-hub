package com.aisamrat.examhub.dto;

import java.util.List;

public record CandidateImportPreviewDto(
        int totalRows,
        int validRows,
        int errorRows,
        boolean canImport,
        List<CandidateImportRowDto> rows
) {}
