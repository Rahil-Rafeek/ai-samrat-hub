# 05 — Complete Database Reset & Credential Cleanup Plan (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **CRITICAL SAFETY NOTICE:** This document is a **PREPARATION PLAN ONLY**. **NO reset script, destructive SQL, backup, restore, or Git history rewrite has been executed.** Actual execution is **DISABLED** pending separate explicit user approval and target environment confirmation.

---

## 1. Reset Scope: Data to Remove vs. Data to Preserve

### Intended for Removal (Transactional, Legacy & Sample Data)
1. All candidate and employee accounts (`employees` and `users` except the single verified retained `SUPER_ADMIN`).
2. All secondary administrator/evaluator/proctor/custom user accounts and their `user_roles` mappings.
3. All candidate groups, examination slots, slot assignments, assignment audits, and import batches/errors.
4. All examinations, question links, question-bank records, legacy subjects, and legacy departments (if clean re-initialization is desired).
5. All examination attempts, attempt questions, answers, submissions, evaluation audits, and certificates.
6. All proctoring integrity events, attempt interventions, candidate session logs, recording metadata/segments/access logs, and email logs.
7. All application audit records, backup jobs, restore logs, and historical `backup_records` (only *after* archiving the verified pre-reset backup externally).
8. External filesystem artifacts: `/app/certificates/*.pdf`, `/app/storage/recordings/*`, and legacy seed flag (`EXAMHUB_SEED_LEGACY_ROSTER=false`).

### Intended to Preserve
1. PostgreSQL schema, constraints, indexes, and migration history.
2. Application source code, security configuration, and Docker/Nginx infrastructure.
3. RBAC catalog tables (`roles`, `permissions`, `role_permissions`), with only `SUPER_ADMIN` active (`is_active = true`) and all future roles inactive (`is_active = false`).
4. **One** explicitly identified retained `SUPER_ADMIN` account (verified by immutable `users.id`) and its `user_roles` mapping to `SUPER_ADMIN`.

---

## 2. Pre-Reset Backup & Authenticated Encryption Procedure

Before executing any reset on a target environment:
1. Enable maintenance mode (stop `frontend` / `backend` writes).
2. Capture a PostgreSQL custom-format dump + external storage tarball:
   ```bash
   pg_dump -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --file="/tmp/pre_reset_backup.dump"
   tar -czf /tmp/pre_reset_artifacts.tar.gz /app/certificates /app/storage/recordings
   ```
3. **Authenticated Encryption (with Separately Managed Keys)**:
   > **Correction Note:** Standard `openssl enc` CLI does **not** support AEAD ciphers such as `aes-256-gcm` reliably. Use **`age`** (modern ChaCha20-Poly1305 authenticated encryption) or **`gpg` AES-256 with MDC**, storing the decryption private key/passphrase in a separate offline/KMS vault—never on the same host as the backup.
   - **Option A (`age` — Recommended):**
     ```bash
     age -r "$BACKUP_AGE_PUBLIC_KEY" -o /tmp/pre_reset_backup.dump.age /tmp/pre_reset_backup.dump
     age -r "$BACKUP_AGE_PUBLIC_KEY" -o /tmp/pre_reset_artifacts.tar.gz.age /tmp/pre_reset_artifacts.tar.gz
     sha256sum /tmp/pre_reset_backup.dump.age /tmp/pre_reset_artifacts.tar.gz.age > /tmp/pre_reset_checksums.sha256
     ```
   - **Option B (`gpg` symmetric AES-256 with RFC 4880 MDC integrity):**
     ```bash
     gpg --batch --yes --pinentry-mode loopback --passphrase-file "$VAULT_PASSPHRASE_FILE" \
         --cipher-algo AES256 --s2k-digest-algo SHA512 -c -o /tmp/pre_reset_backup.dump.gpg /tmp/pre_reset_backup.dump
     ```
4. **Mandatory Pre-Reset Isolated Restore Verification**:
   - Decrypt and `pg_restore` into an isolated scratch database (`examhub_backup_verify`), verify row counts match source `pg_stat_user_tables`, and drop `examhub_backup_verify` before proceeding.

---

## 3. Foreign-Key Dependency Order (Complete Child → Parent Sequence)

1. **Level 0 (Leaf Audits, Logs & Mapping Tables)**:
   - `recording_access_logs` (FK → `proctoring_recordings`)
   - `recording_segments` (FK → `proctoring_recordings`)
   - `evaluation_audits` (FK → `submissions`)
   - `attempt_interventions` (FK → `examination_attempts`)
   - `integrity_events` (FK → `examination_attempts`)
   - `candidate_session_logs` (FK → `employees`, `examination_attempts`)
   - `import_row_errors` (FK → `import_batches`)
   - `assignment_audits` (FK → `employees`)
   - `question_links` (FK → `examinations`, `questions`)
   - `email_logs`, `audit_logs`, `restore_logs` (FK → `backup_records`), `backup_jobs` (FK → `backup_records`)
2. **Level 1 (Certificates & Parent Recordings)**:
   - `certificates` (FK → `employees`, `examination_attempts`, `submissions`)
   - `proctoring_recordings` (FK → `examination_attempts`, `employees`)
3. **Level 2 (Submissions & Attempt Question Snapshots)**:
   - `submissions` (FK → `examination_attempts`, `employees`)
   - `attempt_questions` (FK → `examination_attempts`, `questions`)
4. **Level 3 (Attempts & Slot Assignments)**:
   - `examination_attempts` (FK → `examinations`, `exam_slots`, `employees`)
   - `exam_slot_assignments` (FK → `employees`, `examinations`, `exam_slots`, `candidate_groups`)
5. **Level 4 (Slots, Exams, Questions, Reference, Imports & Candidates)**:
   - `exam_slots` (FK → `examinations`)
   - `examinations`, `questions`, `subjects`, `departments`, `import_batches`
   - `employees` (FK → `users`, `candidate_groups`)
   - `candidate_groups`
6. **Level 5 (Backup Records & Non-Retained Users/Roles)**:
   - `backup_records` (archived off-host before deletion; `restore_logs` & `backup_jobs` already cleared in Level 0)
   - `user_roles` (`WHERE user_id <> :retainedSuperAdminId`)
   - `users` (`WHERE id <> :retainedSuperAdminId`)

---

## 4. Guarded Reset SQL Template (EXECUTION DISABLED — TEMPLATE ONLY)

> **Execution Guard:** Before running, the operator must inspect `SELECT id, username, email, role FROM users WHERE role = 'SUPER_ADMIN';` and set `:retainedSuperAdminId` to the exact verified immutable `users.id`.

```sql
-- ============================================================================
-- AI SAMRAT ASSESSMENT HUB - GUARDED RESET SCRIPT (TEMPLATE ONLY)
-- DO NOT EXECUTE WITHOUT SEPARATE EXPLICIT APPROVAL AND BACKUP VERIFICATION
-- ============================================================================
\set ON_ERROR_STOP on
BEGIN;

-- 0. Strict Pre-Flight Verification: exactly 1 retained SUPER_ADMIN must exist
DO $$
DECLARE
    v_retained_id BIGINT := :retainedSuperAdminId; -- Replace with verified immutable user ID
    v_match_count INT;
BEGIN
    SELECT COUNT(*) INTO v_match_count
    FROM users
    WHERE id = v_retained_id AND role = 'SUPER_ADMIN' AND enabled = TRUE;

    IF v_match_count <> 1 THEN
        RAISE EXCEPTION 'ABORT RESET: Expected exactly 1 active SUPER_ADMIN for id=%, found %', v_retained_id, v_match_count;
    END IF;
END $$;

-- 1. Level 0: Leaf logs, audits & links
DELETE FROM recording_access_logs;
DELETE FROM recording_segments;
DELETE FROM evaluation_audits;
DELETE FROM attempt_interventions;
DELETE FROM integrity_events;
DELETE FROM candidate_session_logs;
DELETE FROM import_row_errors;
DELETE FROM assignment_audits;
DELETE FROM question_links;
DELETE FROM email_logs;
DELETE FROM audit_logs;
DELETE FROM restore_logs;
DELETE FROM backup_jobs;

-- 2. Level 1: Certificates & Recordings
DELETE FROM certificates;
DELETE FROM proctoring_recordings;

-- 3. Level 2: Submissions & Attempt Snapshots
DELETE FROM submissions;
DELETE FROM attempt_questions;

-- 4. Level 3: Attempts & Assignments
DELETE FROM examination_attempts;
DELETE FROM exam_slot_assignments;

-- 5. Level 4: Slots, Exams, Questions, Reference & Candidates
DELETE FROM exam_slots;
DELETE FROM examinations;
DELETE FROM questions;
DELETE FROM import_batches;
DELETE FROM employees;
DELETE FROM candidate_groups;
DELETE FROM subjects;
DELETE FROM departments;

-- 6. Level 5: Historical backup metadata & non-retained users/roles
DELETE FROM backup_records;
DELETE FROM user_roles WHERE user_id <> :retainedSuperAdminId;
DELETE FROM users WHERE id <> :retainedSuperAdminId;

-- 7. Post-Delete Invariant Check inside same transaction (cannot commit if Super Admin lost)
DO $$
DECLARE
    v_sa_count INT;
    v_user_count INT;
BEGIN
    SELECT COUNT(*) INTO v_sa_count FROM users WHERE id = :retainedSuperAdminId AND role = 'SUPER_ADMIN';
    SELECT COUNT(*) INTO v_user_count FROM users;
    IF v_sa_count <> 1 OR v_user_count <> 1 THEN
        RAISE EXCEPTION 'ABORT RESET: Post-delete invariant failed (sa=%, total_users=%)', v_sa_count, v_user_count;
    END IF;
END $$;

-- 8. Reset identity sequences for deleted tables
SELECT setval(pg_get_serial_sequence('examinations', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('questions', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('employees', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('examination_attempts', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('attempt_questions', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('submissions', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('certificates', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('backup_records', 'id'), 1, false);

COMMIT;
```

---

## 5. Dry-Run Validation & Post-Reset Verification

1. **Dry-Run Validation**: Restore the pre-reset dump into an isolated database `examhub_reset_dryrun`, run the script wrapped in `BEGIN; ... ROLLBACK;` first to verify syntax/FK order, then `COMMIT;` and boot the app with `EXAMHUB_SEED_LEGACY_ROSTER=false`.
2. **Post-Reset Verification**:
   - Confirm `users = 1` (matching `:retainedSuperAdminId`), `roles` active count = `1` (`SUPER_ADMIN`), and all candidate/exam/attempt/submission/certificate/recording tables = `0`.
   - Confirm `/app/certificates` and `/app/storage/recordings` directories are empty after external backup archival.
   - Rotate the retained Super Admin password via an environment-injected bootstrap/reset secret and verify login + empty-state Command Center.

---

## 6. Secret-Rotation & Repository Credential-Cleanup Plan

*(Planned for separate approval; no secrets printed and no Git history rewritten yet.)*

1. **Rotate Secrets**: Generate a new 512-bit `EXAMHUB_JWT_SECRET`, new PostgreSQL password, and new Gmail SMTP App Password directly in the server's `.env`.
2. **Clean Tracked Credential Files**: Upon approval, remove `KHIT_Student_Exam_Credentials.csv`, `KHIT_Student_Exam_Credentials.xlsx`, `Test_Employee_Exam_Credentials.xlsx`, and `backend/src/main/resources/seed/candidates.json` from the active branch, add `*.xlsx` / `*Credentials*.csv` to `.gitignore`, and optionally run `git filter-repo --invert-paths` on a mirrored backup if full history scrub is approved.
