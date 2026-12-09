# 06 — API Architecture & Contracts (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **Transport:** HTTPS REST JSON (`/api/**`) + Authenticated STOMP over WebSocket (`/ws`)  
> **Authorization:** Backend-enforced RBAC (`@PreAuthorize` + ownership guards + STOMP `ChannelInterceptor`)

---

## 1. Authentication, Session & Standard Error Contract

- **Token Delivery**: `HttpOnly; Secure; SameSite=Strict` cookie (with Bearer header support for STOMP `CONNECT`).
- **Standard Error Envelope**:
  ```json
  {
    "timestamp": "2026-12-08T12:00:00Z",
    "status": 403,
    "error": "FORBIDDEN",
    "message": "Attempt does not belong to authenticated candidate.",
    "path": "/api/employee/examinations/..."
  }
  ```

| Method & Path | Auth / Permission | Request / Response Summary |
|---|---|---|
| `POST /api/auth/login` | Public | `{ "username": "...", "password": "..." }` → validates active account, slot access window, and `hasLoggedIn` policy; logs `LOGIN` in `candidate_session_logs`; returns `AuthResponse`. |
| `POST /api/auth/logout` | Authenticated | Records `LOGOUT` timestamp in `candidate_session_logs`, updates `users.last_logout_at`, clears cookie/invalidates session key in Redis. |
| `POST /api/auth/activate` | Public | `{ "token": "...", "password": "...", "confirmPassword": "..." }` → consumes single-use activation token, sets BCrypt hash, activates account. |
| `GET /api/auth/me` | Authenticated | Returns `AuthResponse` + authoritative `permissions: string[]` from `user_roles`. |

---

## 2. Candidate Management, Import Preview Token & Bulk Reassignment

### Candidate & Import Endpoints (`/api/admin/candidates/**`)
| Method & Path | Permission | Contract Summary |
|---|---|---|
| `GET /api/admin/candidates` | `CANDIDATE:VIEW` | Filters: `search`, `groupId`, `slotId`, `examId`, `status`, `attendance`, `loginStatus`, `submissionStatus`, `page`, `size`. |
| `GET /api/admin/candidates/template?format=xlsx|csv` | `CANDIDATE:CREATE` | Downloads validated import template. |
| `POST /api/admin/candidates/import/preview` | `CANDIDATE:CREATE` | `multipart/form-data` (`file`, optional `columnMapJson`). Validates MIME/magic-bytes/size. Stores preview payload in Redis keyed by **`batchPreviewToken`** with **15-minute TTL**, bound to `uploadedBy` user ID and `fileSha256`. Returns `{ batchPreviewToken, expiresAt, totalRows, validRows, invalidRows, duplicateRows, previewRows[], errors[] }`. |
| `POST /api/admin/candidates/import/commit` | `CANDIDATE:CREATE` | `{ "batchPreviewToken": "...", "sendInvites": true }`. **One-time commit protection**: atomically consumes token (`GETDEL`), verifies `uploadedBy == currentUser`, fails `409/410` if expired or already committed. Returns `ImportBatchSummaryDto`. |
| `GET /api/admin/candidates/import/history` | `CANDIDATE:VIEW` | Returns `import_batches` + downloadable error report. |
| `POST /api/admin/candidates/{id}/status` | `CANDIDATE:SUSPEND` | `{ "status": "SUSPENDED" | "ACTIVE", "reason": "..." }` → audited + email notification. |
| `POST /api/admin/candidates/{id}/reset-login` | `CANDIDATE:EDIT` | Resets `hasLoggedIn = false`, audited. |

### Group, Slot & Bulk Reassignment Endpoints (`/api/admin/groups/**`, `/api/admin/slots/**`)
| Method & Path | Permission | Contract Summary |
|---|---|---|
| `GET / POST /api/admin/groups` | `GROUP:VIEW` / `CREATE` | Manage `candidate_groups`. |
| `GET / POST / PUT /api/admin/slots` | `SLOT:VIEW` / `CREATE` / `EDIT` | Manage `exam_slots` (UTC timestamps, IST display, `capacity`, `earlyJoinMinutes`). |
| `POST /api/admin/assignments/reassign` | `SLOT:EDIT` | **Request:** `{ "candidateIds": [1,2], "groupId": null, "targetExamId": 3, "targetSlotId": 7, "reason": "...", "allOrNothing": false }`. Acquires `SELECT ... FOR UPDATE` on `exam_slots` (`targetSlotId`), enforces one active `ASSIGNED` slot per `(employee_id, examination_id)`, rejects candidates with `IN_PROGRESS`/`PAUSED` attempts, writes `assignment_audits`. **Response:** `{ totalRequested, succeededCount, failedCount, results: [{ employeeId, status: "SUCCEEDED"|"FAILED", errorCode, message }] }`. |

---

## 3. Examination Engine & Ownership-Protected Candidate APIs

| Method & Path | Auth & Guard | Contract Summary |
|---|---|---|
| `GET /api/employee/examinations` | `EMPLOYEE` | Returns assigned exams within active slot window, excluding already completed exams. |
| `POST /api/employee/examinations/start` | `EMPLOYEE` | `{ examinationId, slotId, recordingConsentAccepted: true }` → verifies slot window, consent, single-attempt rule, returns `ActiveExamResponse` (zero correct answers). |
| `POST /api/employee/examinations/{attemptUuid}/autosave` | `EMPLOYEE` + **Owner Check** | Verifies `attempt.employee.id == authEmployee.id` and `attempt.status == IN_PROGRESS`. |
| `POST /api/employee/examinations/{attemptUuid}/heartbeat` | `EMPLOYEE` + **Owner Check** | Updates `lastHeartbeatAt`, returns `{ remainingSeconds, attemptStatus, interventionCommand? }`. |
| `POST /api/employee/examinations/{attemptUuid}/violation` | `EMPLOYEE` + **Owner Check** | `{ eventType, details }` → increments specific counter (`tabSwitchViolations` vs `fullscreenExitViolations`), auto-terminates on configured limit. |
| `POST /api/employee/examinations/{attemptUuid}/submit` | `EMPLOYEE` + **Owner Check** | Grades internally, sets `resultStatus = SUBMITTED` (or `PENDING_EVALUATION`), returns **confirmation-only** payload (`{ attemptUuid, submittedAt, message: "Assessment submitted successfully. Your responses have been securely submitted. Your result will be available after the examination authority publishes it.", recordingNotice: "Your video is recorded for audit purposes." }`) with **zero marks/percentage/pass-fail**. |
| `GET /api/employee/examinations/results` | `EMPLOYEE` | Returns results **only** where `submission.isPublished == true`. |

---

## 4. STOMP WebSocket, WebRTC & Multi-Segment Recording APIs

### Exact STOMP Authorization Rules (`/ws`)
| Frame | Destination / Rule | Enforcement |
|---|---|---|
| **`CONNECT`** | Handshake & STOMP `CONNECT` | Must present valid JWT (`Authorization: Bearer <jwt>` or verified cookie). Anonymous connections are rejected immediately. |
| **`SUBSCRIBE`** | `/topic/proctoring/overview`, `/topic/proctoring/live/**` | Requires `PROCTORING:VIEW_LIVE`. |
| **`SUBSCRIBE`** | `/topic/proctoring/signal/{attemptUuid}` | Requires `PROCTORING:VIEW_LIVE` **OR** (`EMPLOYEE` AND `attempt.employee.id == authCandidate.id`). |
| **`SUBSCRIBE`** | `/user/queue/exam-commands` | Bound strictly to authenticated `Principal` username. |
| **`SEND`** | `/app/proctoring/signal` | Requires `PROCTORING:VIEW_LIVE` **OR** verified owner of `signal.targetAttemptUuid`. Server **overwrites `senderRole`** from authenticated `Principal` (prevents role spoofing). |

### WebRTC, Interventions & Recording Endpoints
| Method & Path | Auth / Permission | Contract Summary |
|---|---|---|
| `GET /api/proctoring/ice-servers` | Authenticated (`EMPLOYEE` or `PROCTORING:VIEW_LIVE`) | Returns STUN URLs + time-limited HMAC-SHA1 `coturn` TURN/TURNS credentials (TTL 1h). |
| `GET /api/admin/proctoring/live` | `PROCTORING:VIEW_LIVE` | Filters (`examId`, `slotId`, `groupId`, `page`, `size <= 12`) → real connection, webcam track, recording, warning, and attempt statuses. |
| `POST /api/admin/proctoring/{attemptUuid}/intervene` | `PROCTORING:SUSPEND` | `{ "action": "PAUSE" | "RESUME" | "TERMINATE" | "FLAG_FOR_REVIEW", "reason": "..." }` → updates attempt, writes `attempt_interventions`, pushes command to `/user/queue/exam-commands`. |
| `POST /api/recordings/{attemptUuid}/segments/start` | `EMPLOYEE` + **Owner Check** | Allocates/returns next `segmentIndex` for crash/refresh recovery. |
| `POST /api/recordings/{attemptUuid}/chunk` | `EMPLOYEE` + **Owner Check** | `multipart/form-data` (`segmentIndex`, `chunkIndex`, `idempotencyKey`, `file <= 5MB`). Enforces `UNIQUE(recording_id, segment_index, chunk_index)`. Returns `{ persisted: true, byteSize }`. |
| `POST /api/recordings/{attemptUuid}/finalize` | `EMPLOYEE` + **Owner Check** | Verifies all uploaded chunks, computes `sha256_checksum`, marks `COMPLETED` **only after verification succeeds**. |
| `GET /api/recordings/{attemptUuid}/status` | Owner OR `PROCTORING:VIEW_LIVE` | Returns `recordingStatus`, `segmentCount`, `totalBytes`, `sha256Checksum`, `finalizedAt`. |
| `GET /api/recordings/{recordingId}/stream` | `RECORDING:PLAYBACK` | Authenticated HTTP `Range` stream; logs `PLAYBACK` in `recording_access_logs`. |
| `GET /api/recordings/{recordingId}/download` | `RECORDING:DOWNLOAD` | Authenticated file download; logs `DOWNLOAD` in `recording_access_logs`. |
| `DELETE /api/recordings/{recordingId}` | `RECORDING:DELETE` | Retention/approved deletion; logs `DELETE` in `recording_access_logs`. |

---

## 5. Results, Void/Archive, Reports & Certificates

| Method & Path | Permission | Contract Summary |
|---|---|---|
| `GET /api/evaluator/submissions` | `EVALUATION:VIEW` | Filters: `examId`, `slotId`, `groupId`, `dateFrom`, `dateTo`, `resultStatus`, `passed`, `minScore`, `maxScore`, `sort=score_asc|score_desc`. |
| `POST /api/evaluator/submissions/{id}/evaluate-pseudocode` | `EVALUATION:EDIT` | Grades per-question marks → `EVALUATED`. |
| `POST /api/evaluator/submissions/{id}/approve` | `RESULT:APPROVE` | Moves status → `APPROVED`. |
| `POST /api/evaluator/submissions/publish` | `RESULT:PUBLISH` | Sets `isPublished = true`, `resultStatus = PUBLISHED`, triggers result/certificate notifications. |
| `POST /api/evaluator/submissions/{id}/void` | `EVALUATION:DELETE` | **Audited Void/Archive (replaces hard delete)**: `{ "reason": "...", "resetCandidateEligibility": false }`. Sets `resultStatus = VOIDED`, revokes linked certificate with `SUBMISSION_VOIDED`, writes `audit_logs`. |
| `GET /api/admin/reports/{reportKey}?format=xlsx|pdf&...` | `REPORT:EXPORT` | 14 XLSX/PDF reports (`master`, `examination`, `passed`, `failed`, `slot`, `group`, `attendance`, `session-logs`, `candidate`, `question-bank`, `answer-sheets`, `proctoring-audit`, `certificates`, `analytics`). |
| `GET /api/certificates/verify/{code}` | Public | **Public QR Verification Only**: returns `{ valid, status, certificateCode, candidateName, subject, grade, issueDate }` (no PDF stream). |
| `POST /api/certificates/{code}/download-token` | Owner OR `CERTIFICATE:EXPORT` | Issues short-lived revocable download token (5-min TTL) **only** if `submission.isPublished == true` and `status == VALID`. |
| `GET /api/certificates/download/{code}` | Owner OR `CERTIFICATE:EXPORT` OR `?token=...` | Downloads OpenPDF certificate after verifying authorization/token and `isPublished == true`. |
| `GET /api/certificates/all` / `POST /api/certificates/{code}/revoke` | `CERTIFICATE:VIEW` / `CERTIFICATE:SUSPEND` | Admin-only registry & revocation. |

---

## 6. RBAC, Health & Asynchronous Backup Jobs

| Method & Path | Permission | Contract Summary |
|---|---|---|
| `GET / POST / PUT /api/admin/rbac/roles` | `RBAC:CONFIGURE` | Manage roles & `MODULE:ACTION` permissions (future roles inactive until enabled). |
| `GET /api/admin/system/health` | `SYSTEM:VIEW` | Real probe statuses (`HEALTHY`/`DEGRADED`/`DOWN`/`UNKNOWN`) for DB, Redis, WebSocket, SMTP, Disk, Recording storage, JVM, active sessions, 5xx count. |
| `POST /api/admin/system/backups` | `BACKUP:CREATE` | Enqueues async `pg_dump` job → returns **`202 Accepted { jobUuid, status: "QUEUED" }`**. |
| `POST /api/admin/system/backups/{id}/dry-run-restore` | `BACKUP:RESTORE` | Enqueues async isolated scratch-DB restore verification → returns **`202 Accepted { jobUuid, status: "QUEUED" }`**. |
| `GET /api/admin/system/backup-jobs/{jobUuid}` | `BACKUP:VIEW` | Polls async job status (`QUEUED`, `RUNNING`, `VERIFYING`, `COMPLETED`, `FAILED`, `progressPercent`, `errorMessage`). |
