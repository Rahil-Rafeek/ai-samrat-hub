package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.FeaturePermission;
import com.aisamrat.examhub.enums.Role;
import java.time.Instant;
import java.util.Set;

public record ManagedUserDto(
        Long userId,
        String username,
        String fullName,
        String email,
        Role role,
        boolean enabled,
        Set<FeaturePermission> permissions,
        Instant createdAt
) {}
