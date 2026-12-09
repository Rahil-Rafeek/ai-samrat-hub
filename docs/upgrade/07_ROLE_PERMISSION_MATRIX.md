# 07 — Role & Permission Matrix (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **Initial State Policy:** **ONLY ONE active role (`SUPER_ADMIN`) and one Super Admin user exist initially.** All other roles (`ADMIN`, `MANAGER`, `EVALUATOR`, `PROCTOR`, `EMPLOYEE`, and custom roles) are modeled in `roles` with `is_active = FALSE` until Super Admin explicitly creates/activates them.

---

## 1. Source of Truth & Security Invariants

1. **Authoritative Source of Truth (`user_roles` → `role_permissions`)**:
   - Runtime authorization evaluates permissions from **`user_roles` joined to active `roles` (`is_active = TRUE`) and `role_permissions`**.
   - Legacy `users.role` is retained solely for backward-compatible JWT/display serialization during migration and is **synchronized automatically** whenever `user_roles` changes. Once all controllers use `@rbac.hasPermission(...)`, `users.role` is deprecated from authorization decisions.
2. **Non-Bypassable Security Invariants (Even for `SUPER_ADMIN`)**:
   - `SUPER_ADMIN` implicit permissions **never bypass**:
     1. Authentication / valid JWT & `users.enabled = TRUE`,
     2. Account status checks (`ACTIVE`),
     3. Candidate attempt ownership checks on candidate-only endpoints (`/api/employee/examinations/{attemptUuid}/*`, `/api/recordings/{attemptUuid}/chunk`),
     4. Mandatory state-machine & audit invariants (cannot edit `LIVE` exam structure directly, cannot void a submission or perform a live restore without mandatory reason/confirmation, cannot mark an unverified recording as `COMPLETED`).

---

## 2. Role × Module Permission Matrix (`MODULE:ACTION`)

**Actions:** `VIEW`, `CREATE`, `EDIT`, `DELETE`, `APPROVE`, `EXPORT`, `PUBLISH`, `SUSPEND`, `RESTORE`, `CONFIGURE`, plus granular proctoring/recording actions (`VIEW_LIVE`, `PLAYBACK`, `DOWNLOAD`).

| Module | `SUPER_ADMIN` *(Active)* | `ADMIN` *(Future — Inactive)* | `MANAGER` *(Future — Inactive)* | `EVALUATOR` *(Future — Inactive)* | `PROCTOR` *(Future — Inactive)* | `EMPLOYEE` *(Future — Inactive)* |
|---|---|---|---|---|---|---|
| **Command Center** | `VIEW` | `VIEW` | `VIEW` | — | `VIEW` | — |
| **Candidate Management & Import** | `VIEW, CREATE, EDIT, DELETE, EXPORT, SUSPEND` | `VIEW, CREATE, EDIT, EXPORT, SUSPEND` | `VIEW, EXPORT` | — | — | Self profile `VIEW` only |
| **Group & Slot Management** | `VIEW, CREATE, EDIT, DELETE, EXPORT` | `VIEW, CREATE, EDIT, EXPORT` | `VIEW, EXPORT` | — | `VIEW` (assigned slots) | Assigned slot `VIEW` |
| **Examination Management** | `VIEW, CREATE, EDIT, DELETE, PUBLISH, CONFIGURE` | `VIEW, CREATE, EDIT` | `VIEW` | — | — | Assigned active exam `VIEW` |
| **Question Bank** | `VIEW, CREATE, EDIT, DELETE, APPROVE, EXPORT` | `VIEW, CREATE, EDIT, EXPORT` | — | `VIEW` | — | — |
| **Live Proctoring** | `VIEW_LIVE, SUSPEND` | `VIEW_LIVE, SUSPEND` | `VIEW_LIVE` (read-only) | — | `VIEW_LIVE, SUSPEND` (flag/pause) | Own STOMP room only |
| **Proctoring Recordings** | `PLAYBACK, DOWNLOAD, DELETE` | `PLAYBACK` | — | — | `PLAYBACK` (assigned slots) | Upload own chunks only |
| **Answer-Sheet Review & Void** | `VIEW, EDIT, DELETE (VOID), APPROVE, EXPORT` | `VIEW, EXPORT` | — | `VIEW, EDIT, APPROVE` | — | — |
| **Results & Publication** | `VIEW, APPROVE, PUBLISH, EXPORT` | `VIEW, EXPORT` | `VIEW, EXPORT` (published) | `VIEW` | — | Own `PUBLISHED` result `VIEW` |
| **Certificates Registry** | `VIEW, CREATE, SUSPEND, EXPORT` | `VIEW, CREATE, EXPORT` | `VIEW` | — | — | Own published cert `VIEW, EXPORT` |
| **Intelligence & Analytics** | `VIEW, EXPORT` | `VIEW, EXPORT` | `VIEW, EXPORT` | — | — | Own Skill Matrix `VIEW` |
| **Notifications & Email Logs** | `VIEW, CREATE, CONFIGURE` | `VIEW, CREATE` | `VIEW` | — | — | — |
| **Users, Roles & Permissions** | `VIEW, CREATE, EDIT, DELETE, CONFIGURE` | — | — | — | — | — |
| **System Health** | `VIEW` | `VIEW` | — | — | — | — |
| **Backup & Recovery** | `VIEW, CREATE, RESTORE, CONFIGURE` | — | — | — | — | — |
| **Audit Logs & Settings** | `VIEW, CONFIGURE` | `VIEW` (audit logs) | — | — | — | — |

---

## 3. Governance & Audit Rules

1. **Backend-First Enforcement**: Frontend navigation filtering is purely UX; every REST endpoint and STOMP frame enforces `@PreAuthorize` + ownership guards.
2. **Recording Permission Separation**: Viewing live streams (`PROCTORING:VIEW_LIVE`), playing back recorded video (`RECORDING:PLAYBACK`), downloading raw video (`RECORDING:DOWNLOAD`), and retention deletion (`RECORDING:DELETE`) are independently assignable permissions; every `PLAYBACK`, `DOWNLOAD`, and `DELETE` writes to `recording_access_logs`.
3. **Immutable Permission Audit**: Every role creation, activation, permission toggle, or user-role change logs an immutable record in `audit_logs` (`actor`, `target`, `previousPermissions`, `newPermissions`, `ipAddress`, UTC `occurredAt`).
