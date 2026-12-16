package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.Role;
import com.aisamrat.examhub.enums.FeaturePermission;
import java.util.Set;

public record AuthResponse(
        String token,
        String username,
        String fullName,
        Role role,
        Long userId,
        Long employeeId,
        String employeeCode,
        String department,
        String designation,
        Set<FeaturePermission> permissions
) {}

