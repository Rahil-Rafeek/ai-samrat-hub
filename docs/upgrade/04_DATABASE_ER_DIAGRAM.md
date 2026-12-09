# 04 — Database ER Diagram & Schema Specification (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **Database Engine:** PostgreSQL 16 (UTC `TIMESTAMPTZ` stored; IST `Asia/Kolkata` rendered in UI/reports)

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| EMPLOYEES : "has profile"
    USERS ||--o{ USER_ROLES : "assigned"
    ROLES ||--o{ USER_ROLES : "granted to"
    ROLES ||--o{ ROLE_PERMISSIONS : "contains"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "mapped"

    CANDIDATE_GROUPS ||--o{ EMPLOYEES : "groups"
    EXAMINATIONS ||--o{ EXAM_SLOTS : "scheduled in"
    EXAMINATIONS ||--o{ QUESTION_LINKS : "selects"
    QUESTIONS ||--o{ QUESTION_LINKS : "used by"

    EXAM_SLOTS ||--o{ EXAM_SLOT_ASSIGNMENTS : "allocates"
    EMPLOYEES ||--o{ EXAM_SLOT_ASSIGNMENTS : "assigned to"
    CANDIDATE_GROUPS ||--o{ EXAM_SLOT_ASSIGNMENTS : "group batch"
    EMPLOYEES ||--o{ ASSIGNMENT_AUDITS : "reassigned"

    IMPORT_BATCHES ||--o{ IMPORT_ROW_ERRORS : "logs errors"
    EMPLOYEES ||--o{ CANDIDATE_SESSION_LOGS : "session events"

    EXAMINATIONS ||--o{ EXAMINATION_ATTEMPTS : "taken in"
    EXAM_SLOTS ||--o{ EXAMINATION_ATTEMPTS : "windowed by"
    EMPLOYEES ||--o{ EXAMINATION_ATTEMPTS : "attempts"

    EXAMINATION_ATTEMPTS ||--o{ ATTEMPT_QUESTIONS : "snapshot"
    QUESTIONS ||--o{ ATTEMPT_QUESTIONS : "source"
    EXAMINATION_ATTEMPTS ||--o{ INTEGRITY_EVENTS : "violations"
    EXAMINATION_ATTEMPTS ||--o{ ATTEMPT_INTERVENTIONS : "admin actions"
    EXAMINATION_ATTEMPTS ||--o| PROCTORING_RECORDINGS : "video session"
    PROCTORING_RECORDINGS ||--o{ RECORDING_SEGMENTS : "segments"
    PROCTORING_RECORDINGS ||--o{ RECORDING_ACCESS_LOGS : "playback audit"

    EXAMINATION_ATTEMPTS ||--o| SUBMISSIONS : "produces"
    EMPLOYEES ||--o{ SUBMISSIONS : "owns"
    SUBMISSIONS ||--o{ EVALUATION_AUDITS : "score edits"
    SUBMISSIONS ||--o| CERTIFICATES : "issues when published"
    EMPLOYEES ||--o{ CERTIFICATES : "earns"

    BACKUP_RECORDS ||--o{ RESTORE_LOGS : "verified by"
    BACKUP_RECORDS ||--o| BACKUP_JOBS : "produced by"
```

---

## 2. Standardized State Machines

1. **Examination Lifecycle (`examinations.lifecycle_status`)**:
   - `DRAFT → SCHEDULED → PUBLISHED → LIVE → COMPLETED → EVALUATED → APPROVED → RESULTS_PUBLISHED → ARCHIVED`
   - Structural fields (`duration_minutes`, `total_questions`, `marks_per_question`, `question_links`) are locked once `PUBLISHED` or `LIVE`.
2. **Attempt Lifecycle (`examination_attempts.status`)**:
   - `IN_PROGRESS ↔ PAUSED`
   - `IN_PROGRESS → SUBMITTED | TERMINATED_VIOLATION | TERMINATED_ADMIN | EXPIRED`
   - `PAUSED → SUBMITTED | TERMINATED_ADMIN | EXPIRED`
   - Terminal states (`SUBMITTED`, `TERMINATED_VIOLATION`, `TERMINATED_ADMIN`, `EXPIRED`) are immutable to candidate answer writes.
3. **Submission & Result Lifecycle (`submissions.result_status`)**:
   - `SUBMITTED → PENDING_EVALUATION → EVALUATED → APPROVED → PUBLISHED`
   - `SUBMITTED → APPROVED → PUBLISHED` (auto-graded MCQ path)
   - Any non-voided state → `VOIDED` (audited voiding with mandatory reason; revokes any linked certificate) → `ARCHIVED`.
4. **Recording Session Lifecycle (`proctoring_recordings.recording_status` & `recording_segments.status`)**:
   - `RECORDING → UPLOADING → FINALIZING → COMPLETED | INCOMPLETE | FAILED → DELETED_RETENTION`
   - **Rule**: `COMPLETED` is set **only** after server-side finalization verifies all chunks and computes `sha256_checksum`.
5. **Candidate Session Lifecycle (`candidate_session_logs.event_type`)**:
   - `LOGIN → DISCONNECTED → RECONNECTED → LOGOUT | SESSION_EXPIRED | FORCED_LOGOUT`

---

## 3. Identity, RBAC & Reference Tables

### `users`
| Column | Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `PK, IDENTITY` | Immutable surrogate ID |
| `username` | `VARCHAR(50)` | `NOT NULL, UNIQUE` | Login identifier |
| `email` | `VARCHAR(120)` | `NOT NULL, UNIQUE` | Lowercased canonical email |
| `password` | `VARCHAR(255)` | `NOT NULL` | BCrypt hash |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | |
| `role` | `VARCHAR(30)` | `NOT NULL` | Legacy primary role synced with `user_roles` |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | |
| `has_logged_in` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Single-login policy flag |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | |
| `last_logout_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | |

**Indexes:** `idx_users_email (email)`, `idx_users_role (role)`.

### `roles`, `permissions`, `role_permissions`, `user_roles`
- **`roles`**: `id (PK)`, `code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(100) NOT NULL`, `description TEXT`, `is_system BOOLEAN NOT NULL DEFAULT FALSE`, `is_active BOOLEAN NOT NULL DEFAULT FALSE` (only `SUPER_ADMIN` `true` initially), `created_at TIMESTAMPTZ NOT NULL`.
- **`permissions`**: `id (PK)`, `code VARCHAR(100) UNIQUE NOT NULL` (`MODULE:ACTION`), `module VARCHAR(50) NOT NULL`, `action VARCHAR(30) NOT NULL`.
- **`role_permissions`**: `role_id BIGINT FK -> roles(id) ON DELETE CASCADE`, `permission_id BIGINT FK -> permissions(id) ON DELETE CASCADE`, `PRIMARY KEY (role_id, permission_id)`.
- **`user_roles`**: `user_id BIGINT FK -> users(id) ON DELETE CASCADE`, `role_id BIGINT FK -> roles(id) ON DELETE CASCADE`, `assigned_by VARCHAR(100)`, `assigned_at TIMESTAMPTZ NOT NULL`, `PRIMARY KEY (user_id, role_id)`. **Authoritative runtime permission source.**

### `departments` & `subjects`
- **`departments`**: `id (PK)`, `code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(120) NOT NULL`, `description TEXT`, `created_at TIMESTAMPTZ NOT NULL`.
- **`subjects`**: `id (PK)`, `code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(120) NOT NULL`, `description TEXT`, `icon VARCHAR(50)`, `created_at TIMESTAMPTZ NOT NULL`.

---

## 4. Candidate, Group, Import & Slot Tables

### `candidate_groups`
- `id (PK)`, `group_code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(120) NOT NULL`, `description TEXT`, `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `created_at TIMESTAMPTZ NOT NULL`.

### `employees` (Candidates)
- `id (PK)`, `user_id BIGINT UNIQUE NOT NULL FK -> users(id) ON DELETE RESTRICT`, `employee_code VARCHAR(50) UNIQUE NOT NULL`, `department VARCHAR(100) NOT NULL`, `designation VARCHAR(100)`, `phone VARCHAR(20)`, `group_id BIGINT NULL FK -> candidate_groups(id) ON DELETE SET NULL`, `account_status VARCHAR(30) NOT NULL` (`PENDING_ACTIVATION`, `ACTIVE`, `SUSPENDED`, `DEACTIVATED`), `exam_eligibility VARCHAR(30) NOT NULL` (`ELIGIBLE`, `NOT_ASSIGNED`, `TEMPORARILY_RESTRICTED`), `activation_token VARCHAR(128)`, `activation_token_expiry TIMESTAMPTZ`, `joining_date VARCHAR(30)`, `assigned_exam_ids VARCHAR(500)`, `created_at TIMESTAMPTZ NOT NULL`.
- **Indexes:** `idx_employees_group (group_id)`, `idx_employees_status (account_status)`.

### `exam_slots`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `PK, IDENTITY` | |
| `slot_code` | `VARCHAR(30)` | `NOT NULL, UNIQUE` | e.g., `S01`, `S02` |
| `slot_name` | `VARCHAR(100)` | `NOT NULL` | |
| `examination_id` | `BIGINT` | `NOT NULL, FK -> examinations(id) ON DELETE RESTRICT` | |
| `exam_date` | `DATE` | `NOT NULL` | IST date |
| `start_time` | `TIMESTAMPTZ` | `NOT NULL` | UTC |
| `end_time` | `TIMESTAMPTZ` | `NOT NULL` | UTC |
| `capacity` | `INTEGER` | `NOT NULL DEFAULT 100` | `CHECK (capacity > 0)` |
| `assigned_count` | `INTEGER` | `NOT NULL DEFAULT 0` | `CHECK (assigned_count >= 0 AND assigned_count <= capacity)` |
| `early_join_minutes` | `INTEGER` | `NOT NULL DEFAULT 10` | `CHECK (early_join_minutes >= 0)` |
| `status` | `VARCHAR(30)` | `NOT NULL DEFAULT 'SCHEDULED'` | `SCHEDULED`, `OPEN`, `CLOSED`, `CANCELLED` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | |

**Transaction-Safe Slot Capacity Enforcement:**
1. All slot allocations and reassignments run inside `@Transactional`.
2. Acquire pessimistic row lock: `SELECT * FROM exam_slots WHERE id = :slotId FOR UPDATE`.
3. Verify `assigned_count + delta <= capacity`, increment/decrement `assigned_count`, and persist within the same transaction (`CHECK (assigned_count <= capacity)` acts as DB-level safety net).

### `exam_slot_assignments` & `assignment_audits`
- **`exam_slot_assignments`**:
  - `id (PK)`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `examination_id BIGINT NOT NULL FK -> examinations(id) ON DELETE RESTRICT`, `slot_id BIGINT NOT NULL FK -> exam_slots(id) ON DELETE RESTRICT`, `group_id BIGINT NULL FK -> candidate_groups(id) ON DELETE SET NULL`, `assignment_status VARCHAR(30) NOT NULL DEFAULT 'ASSIGNED'` (`ASSIGNED`, `REASSIGNED`, `CANCELLED`), `attendance_status VARCHAR(30) NOT NULL DEFAULT 'PENDING'` (`PENDING`, `PRESENT`, `ABSENT`), `assigned_by VARCHAR(100) NOT NULL`, `assigned_at TIMESTAMPTZ NOT NULL`.
  - **One Active Assignment Per Exam Constraint:**
    `CREATE UNIQUE INDEX uq_active_candidate_exam ON exam_slot_assignments (employee_id, examination_id) WHERE assignment_status = 'ASSIGNED';`
  - **Indexes:** `idx_assign_slot_status (slot_id, assignment_status)`.
- **`assignment_audits`**:
  - `id (PK)`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `previous_exam_id BIGINT NULL`, `new_exam_id BIGINT NOT NULL`, `previous_slot_id BIGINT NULL`, `new_slot_id BIGINT NOT NULL`, `reason VARCHAR(500) NOT NULL`, `changed_by VARCHAR(100) NOT NULL`, `changed_at TIMESTAMPTZ NOT NULL`.

### `import_batches` & `import_row_errors`
- **`import_batches`**: `id (PK)`, `filename VARCHAR(255) NOT NULL`, `file_format VARCHAR(10) NOT NULL`, `file_sha256 VARCHAR(64) NOT NULL`, `uploaded_by VARCHAR(100) NOT NULL`, `total_rows INT NOT NULL`, `valid_rows INT NOT NULL`, `invalid_rows INT NOT NULL`, `duplicate_rows INT NOT NULL`, `imported_rows INT NOT NULL`, `failed_rows INT NOT NULL`, `status VARCHAR(30) NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`.
- **`import_row_errors`**: `id (PK)`, `batch_id BIGINT NOT NULL FK -> import_batches(id) ON DELETE CASCADE`, `row_number INT NOT NULL`, `raw_identifier VARCHAR(150)`, `error_type VARCHAR(30) NOT NULL`, `error_message TEXT NOT NULL`.

---

## 5. Examination, Question, Attempt & Proctoring Tables

### `examinations`, `questions` & `question_links`
- **`examinations`**: `id (PK)`, `title VARCHAR(150) NOT NULL`, `code VARCHAR(50) UNIQUE NOT NULL`, `subject VARCHAR(100) NOT NULL`, `description TEXT`, `set_name VARCHAR(10) NOT NULL`, `duration_minutes INT NOT NULL`, `total_questions INT NOT NULL`, `marks_per_question DOUBLE PRECISION NOT NULL`, `negative_marking_per_wrong DOUBLE PRECISION NOT NULL DEFAULT 0.0`, `total_marks DOUBLE PRECISION NOT NULL`, `passing_percentage DOUBLE PRECISION NOT NULL`, `max_attempts INT NOT NULL DEFAULT 1`, `lifecycle_status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'`, `proctoring_mode VARCHAR(20) NOT NULL`, `require_webcam BOOLEAN NOT NULL DEFAULT TRUE`, `require_recording BOOLEAN NOT NULL DEFAULT TRUE`, `allow_reconnection_grace_seconds INT NOT NULL DEFAULT 120`, `tab_switch_limit INT NOT NULL DEFAULT 3`, `fullscreen_exit_limit INT NOT NULL DEFAULT 3`, `window_start TIMESTAMPTZ`, `window_end TIMESTAMPTZ`, `results_published BOOLEAN NOT NULL DEFAULT FALSE`, `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `exam_type VARCHAR(30) NOT NULL DEFAULT 'MCQ'`, `instructions TEXT`, `created_at TIMESTAMPTZ NOT NULL`.
- **`questions`**: `id (PK)`, `question_code VARCHAR(50) UNIQUE NOT NULL`, `subject VARCHAR(100) NOT NULL`, `set_name VARCHAR(10) NOT NULL`, `difficulty VARCHAR(20) NOT NULL`, `topic VARCHAR(100) NOT NULL`, `question_text TEXT NOT NULL`, `option_a TEXT NOT NULL`, `option_b TEXT NOT NULL`, `option_c TEXT NOT NULL`, `option_d TEXT NOT NULL`, `correct_option VARCHAR(1) NOT NULL`, `explanation TEXT`, `marks DOUBLE PRECISION NOT NULL DEFAULT 2.0`, `is_approved BOOLEAN NOT NULL DEFAULT TRUE`, `version INT NOT NULL DEFAULT 1`, `question_type VARCHAR(30) NOT NULL DEFAULT 'MCQ'`, `created_at TIMESTAMPTZ NOT NULL`.
- **`question_links`**: Explicit exam-to-question mapping replacing subject-string-only lookups:
  - `id (PK)`, `examination_id BIGINT NOT NULL FK -> examinations(id) ON DELETE CASCADE`, `question_id BIGINT NOT NULL FK -> questions(id) ON DELETE RESTRICT`, `set_name VARCHAR(10) NOT NULL`, `display_order INT NOT NULL`, `marks_override DOUBLE PRECISION NULL`, `UNIQUE (examination_id, question_id, set_name)`.

### `examination_attempts` & `attempt_questions`
- **`examination_attempts`**: `id (PK)`, `attempt_uuid VARCHAR(64) UNIQUE NOT NULL`, `examination_id BIGINT NOT NULL FK -> examinations(id) ON DELETE RESTRICT`, `slot_id BIGINT NULL FK -> exam_slots(id) ON DELETE RESTRICT`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `assigned_set VARCHAR(10) NOT NULL`, `status VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS'`, `recording_consent_accepted BOOLEAN NOT NULL DEFAULT FALSE`, `recording_consent_at TIMESTAMPTZ NULL`, `started_at TIMESTAMPTZ NOT NULL`, `expected_end_time TIMESTAMPTZ NOT NULL`, `submitted_at TIMESTAMPTZ`, `duration_seconds_taken BIGINT`, `total_questions INT NOT NULL`, `answered_count INT NOT NULL DEFAULT 0`, `marks_awarded DOUBLE PRECISION`, `percentage DOUBLE PRECISION`, `is_passed BOOLEAN`, `termination_reason VARCHAR(255)`, `tab_switch_violations INT NOT NULL DEFAULT 0`, `fullscreen_exit_violations INT NOT NULL DEFAULT 0`, `integrity_score DOUBLE PRECISION NOT NULL DEFAULT 100.0`, `last_heartbeat_at TIMESTAMPTZ`, `paused_at TIMESTAMPTZ`, `paused_by VARCHAR(100)`, `pause_reason VARCHAR(500)`, `total_paused_seconds BIGINT NOT NULL DEFAULT 0`, `flagged_for_review BOOLEAN NOT NULL DEFAULT FALSE`, `created_at TIMESTAMPTZ NOT NULL`.
  - **Indexes:** `idx_attempts_emp_exam (employee_id, examination_id)`, `idx_attempts_status_end (status, expected_end_time)`.
- **`attempt_questions`**: `id (PK)`, `attempt_id BIGINT NOT NULL FK -> examination_attempts(id) ON DELETE CASCADE`, `question_id BIGINT NOT NULL FK -> questions(id) ON DELETE RESTRICT`, `display_order INT NOT NULL`, `option_a_text TEXT NOT NULL`, `option_b_text TEXT NOT NULL`, `option_c_text TEXT NOT NULL`, `option_d_text TEXT NOT NULL`, `correct_option_display VARCHAR(1) NOT NULL`, `selected_option VARCHAR(1)`, `text_response TEXT`, `is_marked_for_review BOOLEAN NOT NULL DEFAULT FALSE`, `is_visited BOOLEAN NOT NULL DEFAULT FALSE`, `answered_at TIMESTAMPTZ`, `is_correct BOOLEAN`, `marks_awarded DOUBLE PRECISION DEFAULT 0.0`.
  - **Index:** `idx_attempt_display_order (attempt_id, display_order)`.

### `integrity_events`, `attempt_interventions` & `candidate_session_logs`
- **`integrity_events`**: `id (PK)`, `attempt_id BIGINT NOT NULL FK -> examination_attempts(id) ON DELETE CASCADE`, `event_type VARCHAR(40) NOT NULL` (`TAB_SWITCH`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `COPY_PASTE_ATTEMPT`, `FACE_NOT_DETECTED`, `MULTIPLE_FACES`, `WEBCAM_DISCONNECTED`, `UNUSUAL_MOVEMENT`), `details VARCHAR(500)`, `warning_number INT NOT NULL`, `timestamp TIMESTAMPTZ NOT NULL`. **Index:** `idx_integrity_attempt_time (attempt_id, timestamp)`.
- **`attempt_interventions`**: `id (PK)`, `attempt_id BIGINT NOT NULL FK -> examination_attempts(id) ON DELETE CASCADE`, `action VARCHAR(30) NOT NULL` (`PAUSE`, `RESUME`, `TERMINATE`, `FLAG_FOR_REVIEW`), `reason VARCHAR(500) NOT NULL`, `performed_by VARCHAR(100) NOT NULL`, `performed_at TIMESTAMPTZ NOT NULL`.
- **`candidate_session_logs`**: `id (PK)`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `attempt_id BIGINT NULL FK -> examination_attempts(id) ON DELETE SET NULL`, `event_type VARCHAR(40) NOT NULL`, `ip_address VARCHAR(64)`, `user_agent VARCHAR(255)`, `details VARCHAR(500)`, `occurred_at TIMESTAMPTZ NOT NULL`. **Index:** `idx_session_logs_emp_time (employee_id, occurred_at DESC)`.

### `proctoring_recordings`, `recording_segments` & `recording_access_logs`
- **`proctoring_recordings`**: `id (PK)`, `attempt_id BIGINT UNIQUE NOT NULL FK -> examination_attempts(id) ON DELETE RESTRICT`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `storage_root VARCHAR(255) NOT NULL`, `mime_type VARCHAR(50) NOT NULL DEFAULT 'video/webm'`, `segment_count INT NOT NULL DEFAULT 0`, `total_bytes BIGINT NOT NULL DEFAULT 0`, `duration_seconds INT NOT NULL DEFAULT 0`, `sha256_checksum VARCHAR(64)`, `recording_status VARCHAR(30) NOT NULL DEFAULT 'RECORDING'`, `retain_until TIMESTAMPTZ`, `finalized_at TIMESTAMPTZ`, `deleted_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL`.
- **`recording_segments`**: Supports multiple segments per attempt (browser crash/refresh recovery):
  - `id (PK)`, `recording_id BIGINT NOT NULL FK -> proctoring_recordings(id) ON DELETE CASCADE`, `segment_index INT NOT NULL`, `storage_path VARCHAR(500) NOT NULL`, `chunk_count INT NOT NULL DEFAULT 0`, `byte_size BIGINT NOT NULL DEFAULT 0`, `sha256_checksum VARCHAR(64)`, `status VARCHAR(30) NOT NULL DEFAULT 'RECORDING'`, `started_at TIMESTAMPTZ NOT NULL`, `ended_at TIMESTAMPTZ`, `UNIQUE (recording_id, segment_index)`.
- **`recording_access_logs`**: `id (PK)`, `recording_id BIGINT NOT NULL FK -> proctoring_recordings(id) ON DELETE CASCADE`, `accessed_by VARCHAR(100) NOT NULL`, `access_type VARCHAR(30) NOT NULL` (`PLAYBACK`, `DOWNLOAD`, `DELETE`), `ip_address VARCHAR(64)`, `accessed_at TIMESTAMPTZ NOT NULL`.

---

## 6. Submissions, Evaluation, Certificates, Notifications & Ops Tables

### `submissions` & `evaluation_audits`
- **`submissions`**: `id (PK)`, `attempt_id BIGINT UNIQUE NOT NULL FK -> examination_attempts(id) ON DELETE RESTRICT`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `subject VARCHAR(100) NOT NULL`, `set_name VARCHAR(10) NOT NULL`, `original_score DOUBLE PRECISION NOT NULL`, `final_score DOUBLE PRECISION NOT NULL`, `max_score DOUBLE PRECISION NOT NULL`, `percentage DOUBLE PRECISION NOT NULL`, `evaluation_status VARCHAR(30) NOT NULL`, `result_status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED'`, `is_published BOOLEAN NOT NULL DEFAULT FALSE`, `reviewed_by VARCHAR(100)`, `reviewed_at TIMESTAMPTZ`, `approved_by VARCHAR(100)`, `approved_at TIMESTAMPTZ`, `published_by VARCHAR(100)`, `published_at TIMESTAMPTZ`, `voided_by VARCHAR(100)`, `voided_at TIMESTAMPTZ`, `void_reason VARCHAR(500)`, `remarks TEXT`, `created_at TIMESTAMPTZ NOT NULL`.
  - **Indexes:** `idx_submissions_status_pub (result_status, is_published)`, `idx_submissions_score (final_score DESC)`.
- **`evaluation_audits`**: `id (PK)`, `submission_id BIGINT NOT NULL FK -> submissions(id) ON DELETE CASCADE`, `reviewer_username VARCHAR(100) NOT NULL`, `reviewer_full_name VARCHAR(120) NOT NULL`, `previous_score DOUBLE PRECISION NOT NULL`, `revised_score DOUBLE PRECISION NOT NULL`, `reason VARCHAR(500) NOT NULL`, `remarks TEXT`, `timestamp TIMESTAMPTZ NOT NULL`.

### `certificates`
- `id (PK)`, `certificate_code VARCHAR(64) UNIQUE NOT NULL`, `employee_id BIGINT NOT NULL FK -> employees(id) ON DELETE RESTRICT`, `subject VARCHAR(100) NOT NULL`, `attempt_id BIGINT UNIQUE NOT NULL FK -> examination_attempts(id) ON DELETE RESTRICT`, `submission_id BIGINT UNIQUE NOT NULL FK -> submissions(id) ON DELETE RESTRICT`, `issue_date DATE NOT NULL`, `grade VARCHAR(30) NOT NULL`, `score DOUBLE PRECISION NOT NULL`, `max_score DOUBLE PRECISION NOT NULL`, `percentage DOUBLE PRECISION NOT NULL`, `status VARCHAR(20) NOT NULL DEFAULT 'VALID'` (`VALID`, `REVOKED`), `qr_code_base64 TEXT`, `pdf_path VARCHAR(255)`, `verification_url VARCHAR(255)`, `download_token_hash VARCHAR(128)`, `download_token_expires_at TIMESTAMPTZ`, `exam_date DATE`, `revoked_at TIMESTAMPTZ`, `revocation_reason VARCHAR(500)`, `revoked_by VARCHAR(100)`, `signatory_name VARCHAR(100) NOT NULL`, `signatory_title VARCHAR(150) NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`.

### `email_logs`, `audit_logs`, `backup_records`, `backup_jobs` & `restore_logs`
- **`email_logs`**: `id (PK)`, `recipient_email VARCHAR(150) NOT NULL`, `employee_id BIGINT NULL`, `notification_type VARCHAR(50) NOT NULL`, `subject VARCHAR(255) NOT NULL`, `status VARCHAR(20) NOT NULL` (`PENDING`, `SENT`, `FAILED`), `retry_count INT NOT NULL DEFAULT 0`, `error_message TEXT`, `sent_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL`.
- **`audit_logs`**: `id (PK)`, `actor_username VARCHAR(100) NOT NULL`, `actor_role VARCHAR(50) NOT NULL`, `action_type VARCHAR(60) NOT NULL`, `entity_type VARCHAR(60) NOT NULL`, `entity_id VARCHAR(64)`, `summary VARCHAR(500) NOT NULL`, `details_json TEXT`, `ip_address VARCHAR(64)`, `occurred_at TIMESTAMPTZ NOT NULL`. **Index:** `idx_audit_time (occurred_at DESC)`.
- **`backup_records`**: `id (PK)`, `backup_code VARCHAR(64) UNIQUE NOT NULL`, `file_path VARCHAR(500) NOT NULL`, `file_size_bytes BIGINT NOT NULL`, `sha256_checksum VARCHAR(64) NOT NULL`, `schema_version VARCHAR(50) NOT NULL`, `backup_type VARCHAR(20) NOT NULL` (`MANUAL`, `SCHEDULED`), `status VARCHAR(30) NOT NULL`, `created_by VARCHAR(100) NOT NULL`, `retain_until TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL`.
- **`backup_jobs`**: `id (PK)`, `job_uuid VARCHAR(64) UNIQUE NOT NULL`, `job_type VARCHAR(30) NOT NULL` (`BACKUP_CREATE`, `DRY_RUN_RESTORE`, `LIVE_RESTORE`), `backup_record_id BIGINT NULL FK -> backup_records(id) ON DELETE SET NULL`, `status VARCHAR(30) NOT NULL` (`QUEUED`, `RUNNING`, `VERIFYING`, `COMPLETED`, `FAILED`), `progress_percent INT NOT NULL DEFAULT 0`, `error_message TEXT`, `requested_by VARCHAR(100) NOT NULL`, `started_at TIMESTAMPTZ`, `finished_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL`.
- **`restore_logs`**: `id (PK)`, `backup_id BIGINT NOT NULL FK -> backup_records(id) ON DELETE RESTRICT`, `restore_mode VARCHAR(30) NOT NULL` (`DRY_RUN_ISOLATED`, `LIVE_RESTORE`), `status VARCHAR(30) NOT NULL` (`PASSED`, `FAILED`), `verified_tables_summary TEXT`, `performed_by VARCHAR(100) NOT NULL`, `performed_at TIMESTAMPTZ NOT NULL`.
