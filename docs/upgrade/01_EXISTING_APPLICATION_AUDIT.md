# 01 — Existing Application Audit (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 1 — Complete Existing Application Audit  
> **Status:** Completed (Read-Only Inspection; Zero Code or Database Modifications)  
> **Repository:** `c:\Users\pravy\OneDrive\Desktop\ai-samrat-hub`

---

## 1. Existing Application Architecture

The repository contains **two distinct stacks** plus deployment/asset files:

1. **Active Production / Docker Stack (Java 21 + Spring Boot 3.3.4 + React 18 + PostgreSQL 16 + Redis 7 + Nginx)**
   - **Frontend (`frontend/`)**: React 18.3.1, TypeScript 5.6.3, Vite 5.4.10, Tailwind CSS 3.4.14, Framer Motion, Recharts, Lucide React. Served in Docker (`frontend/Dockerfile`) via `nginx:1.27-alpine` (`frontend/nginx.conf`) on port `80`, proxying `/api/` and `/ws/` to `http://backend:8080`.
   - **Backend (`backend/`)**: Java 21 LTS, Spring Boot 3.3.4, Spring Security (stateless JWT via JJWT 0.12.6), Spring Data JPA / Hibernate, WebSocket / STOMP, OpenPDF 2.0.3, Apache PDFBox 3.0.3, ZXing 3.5.3, Apache POI 5.2.5, Spring Mail.
   - **Databases & Cache (`docker-compose.yml`)**:
     - `prod` profile (`docker-compose.yml` / `application-prod.yml`): PostgreSQL 16 (`aisamrat-postgres`) + Redis 7 (`aisamrat-redis`).
     - `local` profile (`application.yml` / `application-local.yml`): H2 file database (`./data/examhub_db`).
   - **Alternative Single-Container Build**: Root `Dockerfile` + `render.yaml` builds `frontend/` into `backend/src/main/resources/static/` and runs a single Spring Boot JAR on port `8080`.
   - **Classpath Seed Data (`backend/src/main/resources/seed/`)**: `DataInitializerService` loads `examinations.json`, `questions.json`, and `candidates.json` on startup (skipped in `test` profile).

2. **Disconnected Legacy Prototype (`app/`)**
   - `app/database.py`, `app/exam_engine.py`, `app/models.py`, `app/questions_data/` — Python/SQLite exam prototype not referenced by `backend/`, `frontend/`, `Dockerfile`, or `docker-compose.yml`.

---

## 2. Current Frontend Page & Component Inventory

| Module / File | Lines | Classification | APIs Called / Purpose & Findings |
|---|---:|---|---|
| `frontend/src/main.tsx` | 14 | **WORKING** | Mounts `AuthProvider` and `App`. |
| `frontend/src/App.tsx` | 268 | **PARTIALLY WORKING / MISSING ROUTES / REQUIRES SECURITY IMPROVEMENT** | Manual `currentView` state instead of `react-router-dom`. No **404**, **Privacy Policy**, or **Terms & Conditions** routes. Rewrites URL to `/AISamratAssessment` on login. Routes `EVALUATOR` to full `AdminDashboard`. Unused `onGoToRegister` prop passed to `PublicLandingPage`. |
| `frontend/src/context/AuthContext.tsx` | 119 | **PARTIALLY WORKING / REQUIRES SECURITY IMPROVEMENT / UNUSED** | Calls `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/register-candidate`. Stores JWT in `localStorage`. Never listens for `auth:unauthorized` event dispatched by `api.ts`. `registerCandidate` is unused. |
| `frontend/src/services/api.ts` | 92 | **PARTIALLY WORKING / REQUIRES SECURITY IMPROVEMENT** | `apiRequest` & `downloadBlob` against `/api`. `downloadBlob` lacks 401 `auth:unauthorized` handling. |
| `frontend/src/services/proctoring.ts` | 87 | **PARTIALLY WORKING / UNUSED** | Webcam/screen media lifecycle (`proctoringMedia`). Contains unused `createStompClient()` (`@stomp/stompjs`, `sockjs-client`). |
| `frontend/src/types/index.ts` | 401 | **WORKING** | Defines DTOs; `RosterEntryDto` mismatches `RosterImportModal.tsx` interface. |
| `frontend/src/pages/PublicLandingPage.tsx` | 1054 | **PARTIALLY WORKING / HARDCODED / BROKEN LINK** | Calls `GET /api/certificates/verify/{code}`. Hero card contains hardcoded fake candidate metrics (`94/100`, `94.2% Mastery`, `AIS-CERT-2026-X892`). Footer link `#credentials` is broken (target is `#verification`). Uses indigo/purple accents; floating badges risk mobile overflow. |
| `frontend/src/pages/LoginPage.tsx` | 232 | **WORKING** | Calls `useAuth().login`. Client-side portal/role check (`"an Student account"` typo on line 47). |
| `frontend/src/pages/AccountActivationPage.tsx` | 231 | **WORKING** | Calls `POST /api/auth/activate` using `?token=` query param. |
| `frontend/src/pages/EmployeeDashboard.tsx` | 255 | **WORKING** | Calls `GET /api/employee/examinations`, `GET /api/certificates/my`, `GET /api/employee/examinations/history`. Shows completion message when no active exams remain. |
| `frontend/src/pages/EmployeeCertificatesPage.tsx` | 325 | **WORKING** | Calls `GET /api/certificates/my`; previews `DigitalCertificateView` and links `/api/certificates/download/{code}`. |
| `frontend/src/pages/CertificateVerificationPage.tsx` | 347 | **WORKING** | Calls `GET /api/certificates/verify/{code}` via `?code=` or `?cert=`. |
| `frontend/src/pages/ExamInstructionsPage.tsx` | 389 | **PARTIALLY WORKING** | Calls `GET /api/auth/me` (ping falls back to hardcoded `42ms`), `POST /api/employee/examinations/start`. Ignores webcam denial so exam can start without camera. |
| `frontend/src/pages/ExamRoom.tsx` | 1288 | **PARTIALLY WORKING / HARDCODED / EMOJIS / REQUIRES SECURITY IMPROVEMENT** | Calls `heartbeat`, `violation`, `autosave`, `submit`. **Security flaw**: renders "Proctoring Test Simulator" with emojis (`📑`, `👤`, `👀`, `🖥️`) to live candidates. Hardcodes `Marking: +2.0 / 0.0`. Inconsistent `3` vs `5` warning copy. Fixed `w-80` sidebar overflows on mobile. |
| `frontend/src/pages/SubmissionResultPage.tsx` | 272 | **WORKING** (conflicts with Phase 10 req) | Currently displays score, percentage, and pass/fail immediately (Phase 10 requires hiding marks/results until Admin publication). Hardcodes `Passing: 60.0%`. |
| `frontend/src/pages/AdminDashboard.tsx` | 2892 | **PARTIALLY WORKING / HARDCODED / DEAD CODE / REQUIRES SECURITY IMPROVEMENT** | Massive monolithic file. **Hardcoded/Fake**: Departmental Competency table, tab fallbacks (`43`, `12`, `"600 MCQs"`), System Health (`CONNECTED`/`OPERATIONAL`/`ACTIVE` ignoring DTO), Live Proctoring static placeholder boxes. `RosterImportModal` is unreachable. Several tables lack `overflow-x-auto`. Exposed to `EVALUATOR` role. |
| `frontend/src/components/layout/Navbar.tsx` | 102 | **WORKING** | Uses purple badge for `SUPER ADMIN`. |
| `frontend/src/components/layout/Sidebar.tsx` | 220 | **PARTIALLY WORKING** | Uses purple badge (`AI`). Hides tabs for `EVALUATOR`, but `AdminDashboard` renders its own full tab bar. |
| `frontend/src/components/common/CompanyLogo.tsx` | 46 | **WORKING** | Renders `src/assets/logo.png`. |
| `frontend/src/components/common/DigitalCertificateView.tsx` | 277 | **WORKING / HARDCODED** | Uses `/logo.png` (`public/`); hardcodes default signatory/department fallbacks. |
| `frontend/src/components/employee/EmployeeSkillPassport.tsx` | 249 | **WORKING** | Calls `GET /api/employee/examinations/skill-matrix`. |
| `frontend/src/components/coding/CodeAssessmentView.tsx` | 459 | **PARTIALLY WORKING** | Calls `/api/coding/problems` and `/api/coding/execute` (mocked backend). Line-number gutter does not scroll-sync. |
| `frontend/src/components/admin/AddEmployeeModal.tsx` | 210 | **WORKING / HARDCODED** | Calls `POST /api/admin/employees/register`. Hardcodes exam ID options `"1,2"`, `"3,4"`, `"5,6"`. |
| `frontend/src/components/admin/AssignExamsModal.tsx` | 190 | **WORKING** | Calls `GET /api/admin/examinations` and `POST /api/admin/employees/{id}/assign-exams`. |
| `frontend/src/components/admin/PseudocodeTestModal.tsx` | 435 | **WORKING** | Calls `POST /api/admin/examinations/pseudocode/parse-file` and `POST /api/admin/examinations/pseudocode`. |
| `frontend/src/components/admin/RosterImportModal.tsx` | 316 | **UNUSED / BROKEN** | Unreachable in UI; backend `getInitialRosterExtraction()` returns `[]`. |
| `frontend/src/components/exam/PreExamCheckModal.tsx` | 224 | **UNUSED / DUPLICATED** | Never imported; duplicates `ExamInstructionsPage.tsx`. |

---

## 3. Backend Module Inventory

| Module / Class(es) | Classification | Findings |
|---|---|---|
| `AuthController`, `AuthService`, `JwtTokenProvider`, `JwtAuthenticationFilter`, `UserDetailsServiceImpl` | **PARTIALLY WORKING / REQUIRES SECURITY IMPROVEMENT** | Multi-identifier login (username/email/code), single-use `hasLoggedIn` enforcement for `EMPLOYEE`, activation tokens, self-registration. `application.yml` hardcodes fallback JWT secret; token expiry inconsistent (`3h` vs `48h`). |
| `EmployeeOnboardingService` | **PARTIALLY WORKING / BROKEN STUB** | Register, bulk assign, activate, status toggle work. `getInitialRosterExtraction()` is a dead stub returning `[]`; `toDto()` hardcodes `0` exams and `0.0` avg score. |
| `ExaminationController`, `ExaminationEngineService` | **PARTIALLY WORKING / REQUIRES SECURITY IMPROVEMENT** | Idempotent attempt creation, 4-set + option randomization, autosave, heartbeat, scheduled expiry (`@Scheduled(fixedRate=15000)`), 3-warning termination. **Gaps**: no ownership check on `attemptUuid` in `autosave`/`heartbeat`/`violation`/`submit`; `recordViolation` increments `tabSwitchViolations` for all event types; `broadcastProctoringUpdate` hardcodes `webcam=true, screen=true`. |
| `EvaluationController`, `EvaluationService` | **WORKING** | Submission list/detail, mark correction (`EvaluationAudit`), pseudocode grading, certificate issuance, single/bulk delete (cascading cleanup + `hasLoggedIn` reset). `getSubmissionByAttemptUuid` scans `findAll()`. |
| `CertificateController`, `CertificateService` | **REQUIRES SECURITY IMPROVEMENT** | OpenPDF + ZXing QR generation & verification work. **Security gap**: `GET /api/certificates/all` and `POST /api/certificates/{code}/revoke` lack `@PreAuthorize`, allowing any `EMPLOYEE` to list/revoke certificates. |
| `ReportingService`, `QuestionPaperPdfService` | **WORKING** | Apache POI Excel exports & PDFBox question/answer-key parsing work. Missing PDF size/MIME/page-bomb validation beyond multipart limits. |
| `CodeExecutionController`, `CodeExecutionService` | **HARDCODED / BROKEN (MOCK)** | Does not compile or run code; checks `userCode.contains("Solution")` and fabricates `PASSED` results. Exposed via `.permitAll()`. |
| `BackupService` | **PARTIALLY WORKING / BROKEN RESTORE** | Exports raw `INSERT INTO table VALUES (...)` SQL + SHA-256 checksum. `restoreBackup` **only checks SHA-256** and logs a simulated confirmation—does **not** restore data. |
| `AdminController.getSystemHealth` | **HARDCODED** | Hardcodes `postgresConnectivity="CONNECTED"`, `redisConnectivity="OPERATIONAL"`, `webSocketSignaler="ACTIVE"`, and `uptimeSeconds` against epoch `1700000000000L`. |
| `IntelligenceService` | **HARDCODED** | Hardcodes 6-subject matrix, fallback accuracy (`78.5`), department averages, difficulty pass rates, problematic questions, training needs, and overall score (`82.4`). |
| `WebSocketConfig`, `WebRtcSignalingController` | **REQUIRES SECURITY IMPROVEMENT** | `/ws/**` is `.permitAll()` with `setAllowedOriginPatterns("*")` and no STOMP `ChannelInterceptor` authentication. |
| `DataInitializerService` | **WORKING** | Schema compatibility (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) + idempotent classpath JSON seeding (`examinations.json`, `questions.json`, `candidates.json`). |
| `EmailService` | **WORKING** | Sends SMTP activation emails via `JavaMailSender`; lacks delivery audit log, retry queue, and templates for exam/slot/result notifications. |
| `backend/src/test/` | **BROKEN** | `CodeExecutionTest` passes against mock; `EmployeeOnboardingTest` & `RandomizationAndScoringTest` are stale against current `EmployeeOnboardingService` & `test`-profile seed behavior. |

---

## 4. Database Entity Relationship Overview

14 JPA entities in `backend/src/main/java/com/aisamrat/examhub/entity/`:

- `User` (`users`): `id`, `username` (unique), `password`, `fullName`, `email`, `role` (`SUPER_ADMIN`, `EVALUATOR`, `EMPLOYEE`), `enabled`, `hasLoggedIn`, `lastLoginAt`.
- `Employee` (`employees`): `@OneToOne` → `User` (`user_id` unique), `employeeCode` (unique), `department`, `designation`, `phone`, `accountStatus`, `examEligibility`, `activationToken`, `activationTokenExpiry`, `joiningDate`, `assignedExamIds` (comma-separated string, not normalized).
- `Examination` (`examinations`): `code` (unique), `title`, `subject` (plain `String`), `setName`, `durationMinutes`, `totalQuestions`, `marksPerQuestion`, `totalMarks`, `passingPercentage`, `proctoringMode`, `allowReconnectionGraceSeconds`, `tabSwitchLimit`, `fullscreenExitLimit`, `isActive`, `examType`, `instructions`.
- `Question` (`questions`): `questionCode` (unique), `subject` (plain `String`), `setName`, `difficulty`, `topic`, `questionText`, `optionA..D`, `correctOption`, `explanation`, `marks`, `isApproved`, `version`, `questionType`.
- `ExaminationAttempt` (`examination_attempts`): `attemptUuid` (unique), `@ManyToOne` → `Examination`, `@ManyToOne` → `Employee`, `@OneToMany(cascade=ALL, orphanRemoval=true)` → `AttemptQuestion`, `assignedSet`, `status`, `startedAt`, `expectedEndTime`, `submittedAt`, `durationSecondsTaken`, `marksAwarded`, `percentage`, `isPassed`, `terminationReason`, `tabSwitchViolations`, `fullscreenExitViolations`, `integrityScore`, `lastHeartbeatAt`.
- `AttemptQuestion` (`attempt_questions`): `@ManyToOne` → `ExaminationAttempt`, `@ManyToOne` → `Question`, `displayOrder`, `optionAText..DText`, `correctOptionDisplay`, `selectedOption`, `textResponse`, `isMarkedForReview`, `isVisited`, `answeredAt`, `isCorrect`, `marksAwarded`.
- `Submission` (`submissions`): `@OneToOne` → `ExaminationAttempt` (`attempt_id` unique), `@ManyToOne` → `Employee`, `@OneToMany(cascade=ALL, orphanRemoval=true)` → `EvaluationAudit`, `originalScore`, `finalScore`, `maxScore`, `percentage`, `evaluationStatus`, `reviewedBy`, `reviewedAt`, `remarks`.
- `EvaluationAudit` (`evaluation_audits`): `@ManyToOne` → `Submission`.
- `IntegrityEvent` (`integrity_events`): `@ManyToOne` → `ExaminationAttempt`.
- `Certificate` (`certificates`): `certificateCode` (unique), `@ManyToOne` → `Employee`, `@OneToOne` → `ExaminationAttempt` (`attempt_id` unique), `@OneToOne` → `Submission`.
- `Department`, `Subject`, `BackupRecord`, `AuditLog`: standalone tables without foreign keys.

---

## 5. API Endpoint Inventory

- **`/api/auth`** (`AuthController`, `permitAll` except `/me`): `POST /login`, `POST /register-candidate`, `POST /activate`, `GET /me`.
- **`/api/admin`** (`AdminController`, `hasRole('SUPER_ADMIN')`): `/dashboard/stats`, `/reports/excel`, `/employees` (`GET`, `POST`), `/employees/details`, `/employees/register`, `/employees/{id}/resend-activation`, `/employees/{id}/status`, `/employees/{id}/assign-exams`, `/employees/{id}/reset-login`, `/employees/export-excel`, `/roster/initial`, `/roster/approve-import`, `/examinations` (`GET`, `DELETE /{id}`, `export-excel`, `POST /pseudocode`, `POST /pseudocode/parse-file`), `/questions` (`GET`, `POST`, `PUT /{id}`, `DELETE /{id}`, `POST /upload-pdf`, `GET /export-excel`), `/proctoring/participants`, `/backups` (`GET`, `POST /create`, `POST /{id}/restore`), `/certificates/export-excel`, `/intelligence`, `/system-health`, `/subjects`, `/audit-logs`.
- **`/api/employee/examinations`** (`ExaminationController`, `hasRole('EMPLOYEE')`): `GET /`, `GET /skill-matrix`, `POST /start`, `POST /{attemptUuid}/autosave`, `POST /{attemptUuid}/heartbeat`, `POST /{attemptUuid}/violation`, `POST /{attemptUuid}/submit`, `GET /history`.
- **`/api/evaluator/submissions`** (`EvaluationController`, `hasAnyRole('EVALUATOR', 'SUPER_ADMIN')`): `GET /`, `GET /{id}`, `GET /by-attempt/{attemptUuid}`, `POST /{id}/correct`, `POST /{id}/evaluate-pseudocode`, `GET /{id}/export-excel`, `GET /export-all-excel`, `POST /{id}/issue-certificate`, `DELETE /{id}`, `POST /bulk-delete`.
- **`/api/certificates`** (`CertificateController`): `GET /verify/{code}` (`permitAll`), `GET /download/{code}` (`permitAll`), `GET /my` (authenticated), `GET /all` (**missing role guard**), `POST /{code}/revoke` (**missing role guard**).
- **`/api/coding`** (`CodeExecutionController`, `permitAll`): `GET /problems`, `GET /problems/{id}`, `POST /execute`.
- **WebSocket (`WebRtcSignalingController`)**: `/ws/**` (`permitAll`), `@MessageMapping("/proctoring/signal")` → `/topic/proctoring/signal/{targetAttemptUuid}`.

---

## 6. Existing Functional Features

- JWT login (username, email, employee code) with strict one-time login lock (`hasLoggedIn`) and Admin **Reset Login**.
- Automatic classpath JSON seeding for examinations, questions, students, and test employees.
- Server-authoritative 60-minute timer, 4-set & option randomization, autosave, heartbeat, and scheduled auto-submission.
- Proctoring violation logging (fullscreen exit, visibility/blur), 3-warning auto-termination, and webcam preview.
- Pseudocode exam creation, PDF question/answer-key parsing, candidate pseudocode editor, and Admin per-question grading.
- Submission inspection, score correction with `EvaluationAudit`, single & bulk submission deletion, and Apache POI Excel exports.
- OpenPDF + ZXing QR certificate generation, public verification, and revocation.

---

## 7. Broken, Mocked & Incomplete Features

1. **`BackupService.restoreBackup`**: Simulates restore via SHA-256 verification only; does not restore database state.
2. **`AdminController.getSystemHealth`**: Returns hardcoded `"CONNECTED"`, `"OPERATIONAL"`, `"ACTIVE"`, and fake epoch uptime.
3. **`IntelligenceService.getOrganizationIntelligence`**: Returns hardcoded mock metrics, subject matrix, and training recommendations.
4. **`CodeExecutionService`**: Mocked evaluator checking `contains("Solution")`; does not compile or execute code.
5. **Live Proctoring Wall (`AdminDashboard.tsx`)**: Displays static placeholder boxes; `createStompClient()` is unused and `broadcastProctoringUpdate` hardcodes `webcam=true, screen=true`. No webcam video recording/storage exists.
6. **`RosterImportModal.tsx` & `getInitialRosterExtraction()`**: Unreachable UI + empty stub backend.
7. **Missing Enterprise Modules (per Master Prompt)**: Slot & Group Management, time-windowed login/logout session tracking, Pause/Resume/Terminate live interventions, Result Publication workflow (hiding scores until published), RBAC role/permission builder, general XLSX/CSV Candidate Import wizard, individual notification logs, 404/Privacy/Terms pages, and mobile responsiveness across Admin tables & `ExamRoom`.
8. **Broken Unit Tests**: `EmployeeOnboardingTest` and `RandomizationAndScoringTest` fail against current seed/roster logic.

---

## 8. Security Concerns

1. **Missing `@PreAuthorize` on `/api/certificates/all` & `/api/certificates/{code}/revoke`** — any `EMPLOYEE` can enumerate or revoke certificates.
2. **IDOR on `/api/employee/examinations/{attemptUuid}/*`** — `autosave`, `heartbeat`, `violation`, and `submit` do not verify `attempt.employee.id` matches the authenticated JWT user.
3. **Unauthenticated WebSocket/STOMP (`/ws/**` `permitAll`)** — no `ChannelInterceptor` JWT check; wildcard CORS with `allowCredentials(true)`.
4. **Hardcoded Secrets & Committed Credential Files** — fallback JWT secret in `application.yml`, fallback DB password in `application-prod.yml`, `.env` in local root (ignored by `.gitignore`), and `KHIT_Student_Exam_Credentials.{csv,xlsx}` / `Test_Employee_Exam_Credentials.xlsx` tracked in root.
5. **Live Proctoring Simulator Exposed in `ExamRoom.tsx`** — candidates can see/click simulated violation buttons during exams.
6. **JWT in `localStorage` + Missing `auth:unauthorized` Listener** in `AuthContext.tsx`.
7. **NGINX Missing CSP & HSTS Headers** in `frontend/nginx.conf`.
8. **Permitted `/h2-console/**` & Disabled `X-Frame-Options`** in `SecurityConfig.java`.

---

## 9. Unused or Duplicated Code

- **Legacy Python App (`app/`)**: Entire folder (`database.py`, `exam_engine.py`, `models.py`, `questions_data/`) is unused by the active Java/React stack.
- **Unused Frontend Files/Code**: `PreExamCheckModal.tsx`, `RosterImportModal.tsx`, `createStompClient()` in `proctoring.ts`, `registerCandidate` in `AuthContext.tsx`, `onGoToRegister` prop in `PublicLandingPage.tsx`, `RosterEntryDto` in `types/index.ts`.
- **Duplicated Assets**: `frontend/public/logo.png` & `frontend/src/assets/logo.png`; pre-built assets inside `backend/src/main/resources/static/` (used only by root `Dockerfile` single-container build).
- **Sample/Credential Assets in Root**: `pseudocode-upload/`, `sample-upload/`, `KHIT_Student_Exam_Credentials.*`, `Test_Employee_Exam_Credentials.xlsx`.

---

## 10. Proposed Phased Implementation Plan

Following Section 23 of the Master Development Prompt, execution will proceed in **isolated local development** without touching production data or deploying without approval:

1. **Phase 1 (Current)**: Complete Existing Application Audit (`01_EXISTING_APPLICATION_AUDIT.md`) + Architecture & Database Blueprints (`02`–`07` docs, including Database Reset Plan `05_DATABASE_RESET_PLAN.md` without executing it).
2. **Phase 2 — Security Hardening & Engine Integrity**: Fix IDOR on `attemptUuid`, add `@PreAuthorize` on `CertificateController`, secure `/ws/**` STOMP auth, remove ExamRoom Proctoring Simulator, remove hardcoded secrets/CORS wildcards, and wire `auth:unauthorized` in `AuthContext`.
3. **Phase 3 — New UI/UX & Super Admin Shell**: Modernize theme (deep navy, enterprise blue, white, subtle teal; remove purple gradients, emojis, fake landing metrics, broken `#credentials` link), add responsive mobile nav, 404, Privacy Policy, Terms & Conditions, and role-gated Super Admin navigation.
4. **Phase 4 — Candidate Import, Groups & Slot Management**: Build `CandidateGroup`, `ExamSlot`, `CandidateSessionLog` entities, general XLSX/CSV import wizard with preview/mapping/validation/duplicate detection, slot-based login windows, and bulk/group reassignment with audit logs.
5. **Phase 5 — Examination Lifecycle & Result Publication Control**: Add lifecycle states (`DRAFT` → `SCHEDULED` → `PUBLISHED` → `LIVE` → `COMPLETED` → `EVALUATED` → `APPROVED` → `RESULTS_PUBLISHED` → `ARCHIVED`), negative marking, hide marks on `SubmissionResultPage` until published, and marks-wise Admin filters.
6. **Phase 6 — Live Proctoring, Pause/Resume/Terminate & Video Recording**: Real WebRTC + STOMP signaling (`ChannelInterceptor` auth), real camera/connection telemetry, candidate consent disclosures, encrypted/externalized chunked video recording storage + playback audit logs, copy/paste/blur deterrents, and live `PAUSE`/`RESUME`/`TERMINATE`/`FLAG_FOR_REVIEW` controls.
7. **Phase 7 — Reporting (XLSX + PDF), RBAC, Notifications, Real System Health & Backup Restore**: Build all 14 XLSX/PDF exports, custom RBAC permission matrix (`RoleDefinition`, `Permission`), email notification queue & logs, real Actuator/DB/Redis/Disk/Mail health checks, and real isolated backup/restore verification.
8. **Phase 8 — Responsive, Security, Performance & Regression QA**: Repair unit/integration tests, run mobile/desktop viewport checks (`360px`–`1920px`), document `12_TESTING_AND_QA_REPORT.md` & `13_DEPLOYMENT_READINESS_CHECKLIST.md`.
