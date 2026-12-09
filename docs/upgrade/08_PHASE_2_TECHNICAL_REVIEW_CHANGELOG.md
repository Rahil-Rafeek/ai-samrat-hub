# 08 — Phase 2 Technical Review Changelog (`AI SAMRAT Assessment Hub`)

> **Review Scope:** Documentation-only revision of `02_FINAL_REQUIREMENTS.md` through `07_ROLE_PERMISSION_MATRIX.md`.  
> **Safety Status:** Zero application source code, database schemas, production configs, or Git history were modified, and no reset scripts, backups, or restores were executed.

---

## 1. Identified Issues & Corrections Applied

### Area 1 — Database Reset Safety
| # | Identified Issue | Correction Made | Document & Section |
|---|---|---|---|
| 1.1 | Retained Super Admin identified via `ORDER BY id ASC LIMIT 1`, risking retention of the wrong account if multiple rows exist. | Parameterized reset via explicitly verified immutable `:retainedSuperAdminId` (`users.id`), with pre-flight and post-delete transaction guards enforcing `COUNT(*) = 1` or rolling back. | `05_DATABASE_RESET_PLAN.md` §1, §4, §5 |
| 1.2 | Deletion order omitted new/reference tables (`question_links`, `recording_segments`, `recording_access_logs`, `backup_jobs`, `departments`, `subjects`, `user_roles`). | Added complete 6-level leaf-to-root deletion sequence covering every existing and planned table, preserving `roles`, `permissions`, `role_permissions`, and `:retainedSuperAdminId` in `users` + `user_roles`. | `05_DATABASE_RESET_PLAN.md` §1, §3, §4 |
| 1.3 | `backup_records` and `restore_logs` deletion order/archival was ambiguous (`restore_logs` FK to `backup_records`). | Specified `restore_logs` and `backup_jobs` deletion in Level 0 before `backup_records` in Level 5 (after off-host archival of pre-reset backup). | `05_DATABASE_RESET_PLAN.md` §3, §4 |
| 1.4 | Pre-reset encryption used unsupported `openssl enc -aes-256-gcm` CLI command. | Replaced with `age` (ChaCha20-Poly1305 AEAD) and `gpg --cipher-algo AES256` (RFC 4880 MDC integrity) using separately managed vault/KMS keys, plus mandatory isolated restore verification before reset. | `05_DATABASE_RESET_PLAN.md` §2 |

### Area 2 — Database Schema
| # | Identified Issue | Correction Made | Document & Section |
|---|---|---|---|
| 2.1 | Incomplete column/constraint definitions for `backup_records`, `audit_logs`, `integrity_events`, `evaluation_audits`, `attempt_questions`, `question_links`, `certificates`, `departments`, `subjects`, and `backup_jobs`. | Added full table column definitions, types, nullability, FKs, `ON DELETE` rules, and indexes for every referenced table. | `04_DATABASE_ER_DIAGRAM.md` §3–§6 |
| 2.2 | `exam_slot_assignments` allowed multiple active slots for the same candidate & examination. | Added partial unique index `uq_active_candidate_exam` on `(employee_id, examination_id) WHERE assignment_status = 'ASSIGNED'`. | `04_DATABASE_ER_DIAGRAM.md` §4 |
| 2.3 | Slot capacity enforcement lacked concurrency-safe locking. | Added `assigned_count` column with `CHECK (assigned_count >= 0 AND assigned_count <= capacity)` and `SELECT ... FOR UPDATE` row-level pessimistic locking inside `@Transactional`. | `04_DATABASE_ER_DIAGRAM.md` §4; `02_FINAL_REQUIREMENTS.md` §2.2; `06_API_ARCHITECTURE.md` §2 |
| 2.4 | Single `proctoring_recordings` row could not cleanly recover across browser crashes/refreshes without WebM header corruption. | Added `recording_segments` child table (`UNIQUE (recording_id, segment_index)`) to support multiple ordered segments per attempt. | `04_DATABASE_ER_DIAGRAM.md` §1, §5; `03_SYSTEM_ARCHITECTURE.md` §3 |
| 2.5 | Status enums and transitions were scattered/inconsistent. | Standardized 5 explicit state machines (Examinations, Attempts, Submissions/Results including `VOIDED`/`ARCHIVED`, Recordings/Segments, and Candidate Sessions). | `04_DATABASE_ER_DIAGRAM.md` §2 |

### Area 3 — WebRTC & Recording
| # | Identified Issue | Correction Made | Document & Section |
|---|---|---|---|
| 3.1 | Missing STUN/TURN NAT traversal specs and P2P vs. SFU capacity thresholds. | Specified `coturn` TURN/TURNS (UDP/3478 + TLS/443) with ephemeral HMAC-SHA1 credentials (`/api/proctoring/ice-servers`), 12–16 tile P2P ceiling per proctor, and SFU requirement above 16–20 concurrent streams or multi-proctor viewing. | `03_SYSTEM_ARCHITECTURE.md` §2; `02_FINAL_REQUIREMENTS.md` §2.4; `06_API_ARCHITECTURE.md` §4 |
| 3.2 | Chunk ordering, idempotency, size limits, crash recovery, and finalization rules were underspecified. | Defined `(attemptUuid, segmentIndex, chunkIndex, idempotencyKey)`, `5 MB` chunk cap, `UNIQUE (recording_id, segment_index, chunk_index)`, new segment allocation on crash/refresh, background reconciler for interrupted uploads, and rule prohibiting `COMPLETED` status before server-side finalization & SHA-256 verification. | `03_SYSTEM_ARCHITECTURE.md` §3; `02_FINAL_REQUIREMENTS.md` §2.4 |

### Area 4 — API & Authorization
| # | Identified Issue | Correction Made | Document & Section |
|---|---|---|---|
| 4.1 | `GET /api/certificates/download/{code}` was public by raw code, exposing PDFs without authorization. | Separated public QR verification (`GET /api/certificates/verify/{code}`) from PDF download (`GET /api/certificates/download/{code}`), restricting downloads to owner/admin or revocable 5-min signed download token (`POST /api/certificates/{code}/download-token`) only when published. | `06_API_ARCHITECTURE.md` §5; `02_FINAL_REQUIREMENTS.md` §1 |
| 4.2 | `DELETE /api/evaluator/submissions/{id}` used destructive hard deletion. | Replaced with audited void/archive workflow (`POST /api/evaluator/submissions/{id}/void`), setting `VOIDED`, revoking certificates, and logging `audit_logs`. | `06_API_ARCHITECTURE.md` §5; `02_FINAL_REQUIREMENTS.md` §2.5 |
| 4.3 | `batchPreviewToken` lacked TTL, ownership binding, and replay protection. | Bound preview token in Redis (15-min TTL) to `uploadedBy` + `fileSha256` with atomic single-use consumption (`GETDEL`) on commit. | `06_API_ARCHITECTURE.md` §2; `02_FINAL_REQUIREMENTS.md` §2.2 |
| 4.4 | Bulk reassignment lacked atomicity modes and per-candidate error reporting. | Added `allOrNothing` option and structured per-candidate `{ employeeId, status, errorCode, message }` response. | `06_API_ARCHITECTURE.md` §2; `02_FINAL_REQUIREMENTS.md` §2.2 |
| 4.5 | Missing recording finalization/status endpoints and async backup job tracking. | Added `/segments/start`, `/chunk`, `/finalize`, `/status`, `/stream`, `/download`, `DELETE`, plus `202 Accepted` async `backup_jobs` + polling (`GET /api/admin/system/backup-jobs/{jobUuid}`). | `06_API_ARCHITECTURE.md` §4, §6; `03_SYSTEM_ARCHITECTURE.md` §5 |
| 4.6 | STOMP `CONNECT`/`SUBSCRIBE`/`SEND` rules were not itemized by destination. | Specified exact JWT checks on `CONNECT`, role/ownership checks on each `/topic/**` & `/user/**` destination, and server-side `senderRole` enforcement on `/app/proctoring/signal`. | `06_API_ARCHITECTURE.md` §4; `03_SYSTEM_ARCHITECTURE.md` §4 |

### Area 5 — RBAC
| # | Identified Issue | Correction Made | Document & Section |
|---|---|---|---|
| 5.1 | Unclear authority between `users.role` and `user_roles`. | Defined `user_roles` → `role_permissions` as runtime source of truth with synchronized legacy `users.role` during migration. | `07_ROLE_PERMISSION_MATRIX.md` §1; `02_FINAL_REQUIREMENTS.md` §2.1 |
| 5.2 | `SUPER_ADMIN` implicit permissions lacked explicit non-bypass boundaries. | Documented that `SUPER_ADMIN` never bypasses authentication, `enabled`/`ACTIVE` checks, candidate attempt ownership, or state/audit invariants. | `07_ROLE_PERMISSION_MATRIX.md` §1; `02_FINAL_REQUIREMENTS.md` §2.1 |
| 5.3 | Proctoring & recording permissions were combined. | Split into `PROCTORING:VIEW_LIVE`, `PROCTORING:SUSPEND`, `RECORDING:PLAYBACK`, `RECORDING:DOWNLOAD`, and `RECORDING:DELETE`, keeping all future roles `is_active = FALSE` initially. | `07_ROLE_PERMISSION_MATRIX.md` §2, §3 |

---

## 2. Unresolved Decisions & Limitations (For Review Before Phase 3)

1. **SFU Adoption Timing**: Direct P2P with `coturn` + 12-tile pagination supports small/medium sessions; if live cohorts exceed ~16 simultaneous monitored streams per proctor or require multi-proctor viewing, an SFU (LiveKit/mediasoup) deployment must be provisioned in infrastructure.
2. **Mock Coding Module (`/api/coding/**`)**: Remains disabled/auth-gated until a sandboxed code-execution container/runner is approved.
3. **Browser-Side Anti-Cheat Limits**: Browser APIs cannot block OS-level screenshots, secondary monitors, or external cameras; this limitation must remain disclosed in Terms & Conditions and candidate notices.
4. **Reset & Git Cleanup Execution**: `05_DATABASE_RESET_PLAN.md` remains unexecuted and `.env`/credential spreadsheets remain untouched in Git history pending explicit execution approval.

---

## 3. Cross-Document Consistency Check (`02`–`07`)

- **Table & Column Alignment**: Every endpoint in `06_API_ARCHITECTURE.md` (`backup_jobs`, `recording_segments`, `question_links`, `exam_slot_assignments`, `user_roles`, `submissions.result_status = VOIDED`) matches the exact table/column names and constraints in `04_DATABASE_ER_DIAGRAM.md` and deletion levels in `05_DATABASE_RESET_PLAN.md`.
- **Permission Alignment**: Every permission code in `06_API_ARCHITECTURE.md` (`PROCTORING:VIEW_LIVE`, `PROCTORING:SUSPEND`, `RECORDING:PLAYBACK`, `RECORDING:DOWNLOAD`, `RECORDING:DELETE`, `CERTIFICATE:EXPORT`, `BACKUP:RESTORE`, `RBAC:CONFIGURE`) matches `07_ROLE_PERMISSION_MATRIX.md` §2.
- **Security Alignment**: All 4 P0 release-blockers (`SEC-01`–`SEC-04`) and high-severity hardening items (`SEC-05`) are consistent across `02_FINAL_REQUIREMENTS.md`, `03_SYSTEM_ARCHITECTURE.md`, `06_API_ARCHITECTURE.md`, and `07_ROLE_PERMISSION_MATRIX.md`.
- **Initial Role State**: All documents consistently enforce **only one active `SUPER_ADMIN`** initially, with all future roles inactive (`is_active = FALSE`).
