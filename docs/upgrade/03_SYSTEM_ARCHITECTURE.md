# 03 — System Architecture (`AI SAMRAT Assessment Hub`)

> **Phase:** Phase 2 — Architecture, Database Blueprint & Reset Plan (Technical Review Revision 1.1)  
> **Scope:** Target technical architecture, security boundaries, WebRTC STUN/TURN & SFU scaling, multi-segment recording lifecycle, and real health/backup subsystems.

---

## 1. High-Level Deployment & Component Architecture

```mermaid
flowchart LR
    subgraph Client["Browser Client (React 18 + TS + Tailwind)"]
        UI["Public / Candidate / Super Admin SPA"]
        Cam["WebRTC Peer + MediaRecorder (Segmented WebM Chunks)"]
    end

    subgraph Edge["Nginx Reverse Proxy (:80 / :443 TLS)"]
        Static["Static SPA + CSP / HSTS Headers"]
        ProxyAPI["/api/* Proxy (50MB upload cap)"]
        ProxyWS["/ws/* WebSocket Upgrade"]
    end

    subgraph App["Spring Boot 3.3.4 Application (:8080, Java 21)"]
        Sec["SecurityFilterChain + Cookie/JWT + RBAC"]
        StompAuth["STOMP ChannelInterceptor (JWT + Room ACL)"]
        Core["Auth, Slot, Exam Engine, Evaluation, Reporting, RBAC"]
        RecAPI["Private Recording Chunk, Finalize & Range Stream API"]
        Health["Real Health Probes (JDBC, Redis, STOMP, Disk, SMTP)"]
        Sched["Exam Expiry + Async Backup + Email Retry Workers"]
    end

    subgraph Data["Data, Media & Signaling Layer"]
        PG["PostgreSQL 16 (Relational State + Audits)"]
        Redis["Redis 7 (Preview Tokens / Sessions / Rate Limits)"]
        Vol["Private Recording & Backup Volume (/app/storage)"]
        Turn["STUN / TURN Server (coturn, Ephemeral HMAC Creds)"]
        SMTP["SMTP Server (Individual Notifications)"]
    end

    UI -->|HTTPS REST| ProxyAPI --> Sec --> Core
    Cam -->|HTTPS Chunks| ProxyAPI --> Sec --> RecAPI --> Vol
    Cam <-->|WSS STOMP| ProxyWS --> StompAuth --> Core
    Cam <-->|ICE / DTLS-SRTP| Turn
    Core --> PG
    Core --> Redis
    Core --> SMTP
    RecAPI --> PG
    Health --> PG
    Health --> Redis
```

---

## 2. WebRTC NAT Traversal, Capacity & SFU Boundary

1. **STUN / TURN & NAT Traversal**:
   - Candidate and proctor browsers behind corporate symmetric NATs or strict firewalls cannot establish direct P2P media using STUN alone.
   - Deploy a dedicated **`coturn`** TURN/TURNS server (UDP/3478 + TLS/TCP 443 fallback) configured with shared-secret REST time-limited HMAC-SHA1 credentials issued by `GET /api/proctoring/ice-servers` (authenticated candidates and proctors only; TTL 1 hour).
2. **Capacity Assumptions & Direct P2P vs. SFU**:
   - **Direct P2P (WebRTC Mesh)** is sufficient **only** when:
     - Active concurrent monitored streams per proctor console are **<= 12–16 low-bitrate tiles** (e.g., `320x240 @ 10–15 fps`, ~150–250 kbps each = ~2.5–4 Mbps downlink on proctor browser), AND
     - Each candidate stream is viewed by at most **1 proctor** at a time.
   - **Dedicated SFU (Selective Forwarding Unit, e.g., LiveKit or mediasoup)** is **required** when:
     - More than **16–20 concurrent candidates** must be monitored simultaneously on a live wall without pagination, OR
     - Multiple proctors/auditors subscribe to the same candidate feed (mesh would force the candidate to upload N duplicate streams).
   - **Phase 2 Baseline Design**: Retain WebRTC signaling for P2P with **mandatory paged grid (max 12 active peer connections per proctor view)** and on-demand stream attach/detach, while abstracting `IceServerProvider` & signaling rooms so an SFU adapter can be plugged in without changing candidate recording.

---

## 3. Multi-Segment Chunked Video Recording & Recovery

Live WebRTC viewing and server-side audit recording are **strictly decoupled**: a WebRTC peer failure never drops the recorded audit video, and video bytes are never stored in PostgreSQL.

```mermaid
sequenceDiagram
    participant C as Candidate Browser
    participant WS as Spring STOMP (/ws)
    participant API as Recording API (/api/recordings)
    participant FS as Private Storage (/app/storage/recordings)
    participant DB as PostgreSQL

    C->>API: POST /api/employee/examinations/start (recordingConsentAccepted=true)
    API->>DB: Create ExaminationAttempt + ProctoringRecording (status=RECORDING)
    C->>API: POST /api/recordings/{attemptUuid}/segments/start (segmentIndex=0)
    API->>DB: Create RecordingSegment (status=RECORDING)

    loop Every 10 seconds (or on flush)
        C->>API: POST /api/recordings/{attemptUuid}/chunk (segmentIndex, chunkIndex, idempotencyKey, file)
        Note over API,DB: Verify ownership, chunk <= 5MB, idempotent via UNIQUE(recording_id, segment_index, chunk_index)
        API->>FS: Append chunk to /app/storage/recordings/{attemptUuid}/seg_{segmentIndex}/chunk_{chunkIndex}.webm
        API->>DB: Update segment chunkCount, byteSize
        API-->>C: 200 OK { segmentIndex, chunkIndex, persisted: true }
    end

    Note over C,API: If browser crashes or refreshes, client starts new segmentIndex = N+1 on reconnect
    C->>API: POST /api/recordings/{attemptUuid}/finalize
    API->>FS: Assemble/verify segment files + compute SHA-256 checksum
    API->>DB: Set status=COMPLETED ONLY after finalization & checksum succeed
```

### Chunking, Idempotency & Failure Recovery Rules
- **Identifiers & Ordering**: Every upload carries `(attemptUuid, segmentIndex, chunkIndex, idempotencyKey)`. Server enforces `UNIQUE (recording_id, segment_index, chunk_index)` so retries of a timed-out HTTP response are idempotent no-ops returning `200 OK`.
- **Size & Rate Caps**: Each chunk is capped at `5 MB` (`maxFileSize`), with per-recording total byte quota enforced server-side.
- **Browser Crash / Refresh Recovery**: MediaRecorder produces a standalone WebM initialization header only at the start of a recorder instance. When a browser crashes or refreshes, `ExamRoom` resumes the attempt and calls `POST /api/recordings/{attemptUuid}/segments/start` to allocate a new `segmentIndex`, preserving all prior chunks intact without header corruption.
- **Server Restart / Interrupted Uploads**: On startup or attempt expiry, a background reconciler inspects `RECORDING` / `FINALIZING` records. If chunks exist without client finalization after the attempt closes + grace period, it finalizes available segments and marks status **`INCOMPLETE`** (if missing expected finalization) or **`COMPLETED`** (only when all segments pass integrity verification). **A recording is never reported as `COMPLETED` until server-side finalization and SHA-256 verification succeed.**

---

## 4. STOMP WebSocket Security & Session Lifecycle

1. **STOMP `ChannelInterceptor` (`StompJwtChannelInterceptor`)**:
   - **`CONNECT`**: Requires valid JWT (`Authorization: Bearer <jwt>` or verified `HttpOnly` cookie handshake). Unauthenticated connections are rejected immediately.
   - **`SUBSCRIBE`**:
     - `/topic/proctoring/overview` & `/topic/proctoring/live/**` → Requires `PROCTORING:VIEW_LIVE`.
     - `/topic/proctoring/signal/{attemptUuid}` → Requires `PROCTORING:VIEW_LIVE` **OR** `attempt.employee.id == authenticatedCandidate.id`.
     - `/user/queue/exam-commands` → Bound to authenticated `Principal` only.
   - **`SEND`**:
     - `/app/proctoring/signal` → Verifies sender is either `PROCTORING:VIEW_LIVE` or the owner of `signal.targetAttemptUuid`, and **overwrites `senderRole` server-side** from the authenticated `Principal`.
2. **Candidate Session Lifecycle**:
   - `LOGIN` → checks slot time window (`startTime - earlyJoinMinutes` to `endTime`), account status (`ACTIVE`), and single-use `hasLoggedIn` policy; logs `LOGIN` in `candidate_session_logs`.
   - `HEARTBEAT` (15s) → updates `last_heartbeat_at`; missed heartbeats > `30s` mark `DISCONNECTED`. Reconnection within `allow_reconnection_grace_seconds` logs `RECONNECTED` and allocates a new recording segment.
   - `PAUSE` / `RESUME` / `TERMINATE` → Super Admin actions update `examination_attempts`, write `attempt_interventions`, and push real-time command to `/user/queue/exam-commands`.

---

## 5. Asynchronous Backup, Restore & Real Health Probes

- **Real Health Probes (`SystemHealthService`)**: Executes live `SELECT 1` (PostgreSQL), `PING` (Redis), `WebSocketMessageBrokerStats` (STOMP), `JavaMailSenderImpl.testConnection()` (SMTP), `Files.getFileStore()` (disk/recording storage), JVM `OperatingSystemMXBean` (CPU/RAM), active `IN_PROGRESS` count, and 5xx counter with UTC check timestamps.
- **Asynchronous Backup Jobs (`BackupRestoreService`)**: `POST /api/admin/system/backups` enqueues an async job (`backup_jobs`, returning `202 Accepted` + `jobId`), runs `pg_dump --format=custom`, computes SHA-256, and updates `backup_records`. `dry-run-restore` restores into an isolated scratch DB (`examhub_restore_verify`), verifies table row counts, records `restore_logs`, and drops the scratch DB.
