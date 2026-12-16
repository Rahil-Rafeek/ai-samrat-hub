package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.FeaturePermission;
import java.util.Set;

public record CreateManagedUserRequest(
        String username,
        String fullName,
        String email,
        String password,
        Set<FeaturePermission> permissions
) {}
