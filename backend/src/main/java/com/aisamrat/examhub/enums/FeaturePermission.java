package com.aisamrat.examhub.enums;

import com.aisamrat.examhub.entity.User;

import java.util.EnumSet;
import java.util.Set;

/** Feature-level authorities assigned to assessment staff accounts. */
public enum FeaturePermission {
    DASHBOARD_VIEW,
    CANDIDATES_MANAGE,
    EXAMS_MANAGE,
    PROCTORING_VIEW,
    SUBMISSIONS_REVIEW,
    CODING_ASSESSMENT,
    QUESTION_BANK_MANAGE,
    CERTIFICATES_MANAGE,
    AUDIT_LOGS_VIEW,
    REPORTS_EXPORT,
    CREDENTIAL_VERIFY,
    CANDIDATE_PORTAL;

    public static Set<FeaturePermission> effectiveFor(User user) {
        if (user.getRole() == Role.SUPER_ADMIN) {
            return EnumSet.allOf(FeaturePermission.class);
        }
        if (!user.getPermissions().isEmpty()) {
            return Set.copyOf(user.getPermissions());
        }
        if (user.getRole() == Role.EVALUATOR) {
            return EnumSet.of(SUBMISSIONS_REVIEW, CODING_ASSESSMENT, CREDENTIAL_VERIFY);
        }
        return EnumSet.of(CANDIDATE_PORTAL, CODING_ASSESSMENT, CREDENTIAL_VERIFY);
    }
}
