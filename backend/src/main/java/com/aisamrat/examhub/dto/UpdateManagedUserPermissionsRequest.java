package com.aisamrat.examhub.dto;

import com.aisamrat.examhub.enums.FeaturePermission;
import java.util.Set;

public record UpdateManagedUserPermissionsRequest(Set<FeaturePermission> permissions) {}
