# 02 — Final Enterprise Requirements (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **Baseline:** Approved Phase 1 Audit (`01_EXISTING_APPLICATION_AUDIT.md`)  
> **Scope:** Target functional, non-functional, security, UI/UX, and compliance requirements for the enterprise upgrade.

---

## 1. Release-Blocking Security Requirements (P0 — Mandatory Before Launch)

1. **SEC-01 — Credential & Secret Hygiene**:
   - Remove hardcoded JWT signing secret fallback from `application.yml` and hardcoded DB password fallback from `application-prod.yml`. Require environment variables (`EXAMHUB_JWT_SECRET`, `SPRING_DATASOURCE_PASSWORD`, `SPRING_MAIL_PASSWORD`) and fail fast in `prod` if missing or shorter than 256 bits.
   - Remove credential spreadsheets (`KHIT_Student_Exam_Credentials.*`, `Test_Employee_Exam_Credentials.xlsx`) and seeded plaintext/hash rosters from repository tracking via an explicitly approved cleanup procedure, rotate all exposed credentials/SMTP secrets, and prohibit storing or emailing plaintext passwords.
   - Store JWT in `HttpOnly; Secure; SameSite=Strict` cookies (with `auth:unauthorized` listener in `AuthContext.tsx` and 401 handling in `downloadBlob` inside `api.ts`).
2. **SEC-02 — Candidate Attempt Ownership Validation (IDOR Prevention)**:
   - Every `/api/employee/examinations/{attemptUuid}/*` and `/api/recordings/{attemptUuid}/*` candidate endpoint (`autosave`, `heartbeat`, `violation`, `submit`, `segments/start`, `chunk`, `finalize`, `status`) must resolve the authenticated candidate from `Authentication` and verify `attempt.employee.id == authenticatedCandidate.id` before reading or mutating attempt or recording state.
3. **SEC-03 — Certificate Authorization & Download Separation**:
   - Restrict `GET /api/certificates/all` and `POST /api/certificates/{code}/revoke` to authorized administrators (`CERTIFICATE:VIEW` / `CERTIFICATE:SUSPEND`) in both `SecurityConfig` and `@PreAuthorize`.
   - **Separate public QR verification from PDF download**: `GET /api/certificates/verify/{code}` remains public (returning verified authenticity status, certificate code, exam title, grade, issue date, and status without leaking sensitive PII), while PDF download (`GET /api/certificates/download/{code}`) must require either authenticated owner/admin authorization OR a revocable, short-lived, single-purpose signed download token (`GET /api/certificates/download?token=...`) issued only when `submission.isPublished == true` and `certificate.status == VALID`.
4. **SEC-04 — WebSocket & WebRTC Signaling Authentication**:
   - Remove `/ws/**` from `.permitAll()`. Implement a STOMP `ChannelInterceptor` (`configureClientInboundChannel`) enforcing JWT validation on `CONNECT` (rejecting anonymous frames) and destination-level authorization on every `SUBSCRIBE` and `SEND` frame (validating attempt ownership for candidates and `PROCTORING:VIEW_LIVE` for proctors/admins, overwriting `senderRole` server-side).
   - Replace wildcard CORS (`*` with `allowCredentials=true`) in `SecurityConfig` and `WebSocketConfig` with explicit configured origins.
5. **SEC-05 — High-Severity Hardening**:
   - Remove the candidate-visible **Proctoring Test Simulator** from `ExamRoom.tsx`.
   - Replace `EVALUATOR` access to full `AdminDashboard` with permission-filtered navigation backed by backend `@PreAuthorize`.
   - Remove `/api/coding/**` from `permitAll()` and require authentication (or disable the mocked coding module until a sandboxed execution runner is approved).
   - Disable `/h2-console/**` in `prod`, restore `X-Frame-Options: SAMEORIGIN`, add `Content-Security-Policy` and `Strict-Transport-Security` in `nginx.conf`, and enforce MIME/magic-byte/size/page limits on uploaded PDF/XLSX/CSV/WebM files.

---

## 2. Core Functional Requirements

### 2.1 Identity, Roles & Initial Bootstrap (Phase 3 & Phase 12)
- Initially activate **only one user account**: `SUPER_ADMIN` (bootstrapped via environment-injected credentials, never a static default password in production).
- Keep all other roles (`ADMIN`, `MANAGER`, `EVALUATOR`, `PROCTOR`, `EMPLOYEE`, and custom roles) **inactive (`is_active = false`)** initially, with zero pre-created non-Super-Admin accounts on a fresh reset system.
- Implement database-backed RBAC (`roles`, `permissions`, `role_permissions`, `user_roles`) with `user_roles` as the authoritative permission source of truth, synchronized with legacy `users.role` during transition. `SUPER_ADMIN` implicit permissions must never bypass authentication, account status checks, candidate attempt ownership checks, or mandatory audit/confirmation invariants.

### 2.2 Candidate Management, Bulk Import, Grouping & Slot Allocation (Phase 4 & Phase 5)
- **Bulk Import Wizard**: Dedicated page supporting `.xlsx` and `.csv`, downloadable templates, drag-and-drop upload, column mapping, row-level preview, email/ID format validation, duplicate detection, and explicit error reporting. Preview returns a short-lived, single-use `batchPreviewToken` (stored in Redis, bound to uploader and file SHA-256, 15-minute TTL) consumed atomically on commit.
- **Candidate Groups**: Support grouping candidates (`candidate_groups`) with group-level exam/slot assignment and filtering.
- **Slot Management (`exam_slots`)**: Unique identifiers (`S01`, `S02`, etc.), configurable labels, linked examination, date, start/end time (stored in UTC `TIMESTAMPTZ`, presented in IST `Asia/Kolkata`), transaction-safe capacity enforcement (`SELECT ... FOR UPDATE` + `CHECK (assigned_count <= capacity)`), slot status, attendance, and login/logout logs.
- **One Active Assignment Per Exam & Audited Reassignment**: Enforce at most one active `ASSIGNED` slot per `(employee_id, examination_id)` via partial unique index. Support single, multi-select, and group reassignment with per-candidate failure reporting, conflict checks, immutable `assignment_audits`, and strict protection against modifying an `IN_PROGRESS` or `PAUSED` attempt.
- **Onboarding Notifications**: Generate secure single-use activation tokens (no plaintext passwords stored or emailed), send individual emails, and track delivery/failure status in `email_logs`.

### 2.3 Session Control & Examination Engine (Phase 6 & Phase 7)
- **Time-Windowed Access**: Candidates may only sign in and start an examination within their assigned `ExamSlot` window (`startTime - earlyJoinMinutes` to `endTime`).
- **Session Lifecycle Logging (`candidate_session_logs`)**: Record `LOGIN`, `LOGOUT`, `SESSION_EXPIRED`, `DISCONNECTED`, `RECONNECTED`, and `FORCED_LOGOUT` with server UTC timestamps and IP/User-Agent metadata.
- **Examination Lifecycle**: `DRAFT → SCHEDULED → PUBLISHED → LIVE → COMPLETED → EVALUATED → APPROVED → RESULTS_PUBLISHED → ARCHIVED`. Block structural edits once `PUBLISHED` or `LIVE`.
- **Engine Preservation**: Retain 4-set & option randomization, question palette, mark-for-review, autosave, 15s heartbeat, server-authoritative countdown, negative marking support, attempt limits, and scheduled auto-submission on expiry without losing saved answers.

### 2.4 Live Proctoring, Recording & Interventions (Phase 8 & Phase 9)
- **Live Monitoring & NAT Traversal**: Real WebRTC video streams and STOMP telemetry (`connectionStatus`, `webcamStatus`, `recordingStatus`, `warningCount`, `attemptStatus`). Configure STUN + authenticated TURN/TURNS (`coturn`) for corporate NAT/firewall traversal. Direct WebRTC P2P mesh is restricted to small cohorts (up to 12–16 active tiles per proctor); larger concurrent cohorts or multi-proctor viewing require an SFU (e.g., LiveKit/mediasoup). Never report a camera as active unless an actual stream track is live.
- **Multi-Segment Chunked Video Recording**: Support multiple ordered `recording_segments` per `attempt_id` (enabling clean recovery across browser refreshes or crashes). Upload ordered WebM chunks with `segmentIndex`, `chunkIndex`, `idempotencyKey`, size limits, retry with backoff, explicit server-side finalization (`POST /api/recordings/{attemptUuid}/finalize`), and SHA-256 verification. **Never report a recording as `COMPLETED` before server-side finalization and checksum verification succeed.**
- **Consent & Access Control**: Display the required privacy/recording consent notice before camera activation, show `"Your video is recorded for audit purposes."` on submission, store video outside PostgreSQL/public web roots, separate `RECORDING:PLAYBACK`, `RECORDING:DOWNLOAD`, and `RECORDING:DELETE` permissions, and log all playback/download/delete actions in `recording_access_logs`.
- **Integrity Deterrents & Interventions**: Fullscreen enforcement, visibility/blur/tab-switch detection, copy/paste/cut blocking in exam inputs (explicitly documenting OS screenshot limitations), configurable 3-warning policy, and audited Admin interventions (`PAUSE`, `RESUME`, `TERMINATE`, `FLAG_FOR_REVIEW`).

### 2.5 Result Publication Control, Voiding, Reporting, Health & Backup (Phase 10–16)
- **Hidden Results Until Publication**: `SubmissionResultPage` displays **only** submission confirmation and `"Your video is recorded for audit purposes."` — hiding marks, percentage, pass/fail, and certificate eligibility until Admin moves status through `SUBMITTED → PENDING_EVALUATION → EVALUATED → APPROVED → PUBLISHED`.
- **Audited Void/Archive Workflow**: Replace destructive submission deletion with `POST /api/evaluator/submissions/{id}/void` (mandatory reason, `VOIDED` status, linked certificate revocation, immutable audit trail, and optional explicit eligibility reset).
- **14 Server-Side Reports (XLSX + PDF)**: Support all 14 required reports with AI SAMRAT branding, applied filters, generation timestamp, page numbers, configurable passing criteria, and publication-gate enforcement.
- **Real System Health & Asynchronous Backup/Restore**: Real JDBC/Redis/STOMP/SMTP/Disk/JVM probes; asynchronous `pg_dump` backup jobs (`202 Accepted` + job polling), authenticated encryption (`age` or GPG/Encrypt-then-MAC, never unsupported OpenSSL CLI `aes-256-gcm`) with separately managed keys, and isolated dry-run restore verification (`restore_logs`).

### 2.6 UI/UX Modernization & Compliance (Phase 17)
- **Visual System**: Deep navy (`#0F172A`), enterprise blue (`#1D4ED8`), white (`#FFFFFF`), light neutral (`#F8FAFC`), subtle teal (`#0D9488`) for success states, Lucide icons exclusively. Zero purple gradients, zero emojis, zero fake hero/dashboard numbers, zero em dashes in UI copy.
- **Public & Legal Pages**: Official favicon, clickable logo, Privacy Policy, Terms & Conditions, custom 404 page, valid footer links, `mailto:`/`tel:` where real contact details exist, responsive layouts (`360px` to `1920px`) with zero horizontal overflow.

---

## 3. Conflicts With Existing Functionality & Resolution Plan

| Existing Behavior | Target Requirement | Resolution |
|---|---|---|
| `SubmissionResultPage.tsx` immediately displays score, percentage, pass/fail, and certificate banner. | Phase 10 requires hiding all marks/results until Admin publication. | Update `SubmitExamResponse` and `SubmissionResultPage.tsx` to show confirmation + recording notice only; expose scores/certificates only when `isPublished == true`. |
| `Employee` uses comma-separated `assignedExamIds` (`"ALL"`, `"3"`) without slots/groups. | Phase 4/5 require normalized groups, time-windowed slots, and single active assignment per exam. | Introduce `candidate_groups`, `exam_slots`, and `exam_slot_assignments` with partial unique index and locked capacity counters. |
| `DELETE /api/evaluator/submissions/{id}` hard-deletes submissions, attempts, and certificates. | Auditability requires preserving records and avoiding silent deletion. | Replace hard delete with `POST /api/evaluator/submissions/{id}/void` (`VOIDED` status, certificate revocation, audit log). |
| `GET /api/certificates/download/{code}` is public by raw code. | Security review requires separating public QR verification from authorized PDF download. | Keep `/verify/{code}` public; gate `/download/{code}` behind owner/admin auth or short-lived revocable download token. |
| `DataInitializerService` seeds `emp001`, 357 students, 5 test employees, and 3 exams on boot. | Phase 3/18 require starting fresh with **only one `SUPER_ADMIN`** after future approved reset. | Gate legacy seed behind `examhub.seed.legacy-roster-enabled=false` for clean deployments; execute `05_DATABASE_RESET_PLAN.md` only upon separate approval. |
| `ExamRoom.tsx` exposes a **Proctoring Test Simulator** and mixes `3` vs `5` warning labels. | Phase 8 requires production integrity and configurable (default 3) warning enforcement. | Remove simulator in production; bind warning limit UI dynamically to `examination.tabSwitchLimit`. |
| `BackupService.restoreBackup` only verifies SHA-256 without restoring data. | Phase 15 requires real backup & isolated dry-run restore verification. | Implement async `pg_dump` job tracking + isolated scratch DB dry-run restore verification. |
