# API Documentation

Base URL (local dev): `http://localhost:4000`. All endpoints except
`/health`, `/api/auth/register`, and `/api/auth/login` require a valid
access token: `Authorization: Bearer <accessToken>`.

All request bodies are JSON (`Content-Type: application/json`). All
error responses share one shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "Job not found: abc-123", "details": {} } }
```

See `shared/src/errors/app-error.ts` for the full list of error codes
and their HTTP status mapping. A machine-readable version of this API
lives in `docs/openapi.yaml`.

## Roles

Every endpoint below that operates within an organization requires the
caller to hold at least the listed role there (`VIEWER < OPERATOR <
ADMIN`), enforced by the `requireRole` middleware, which re-checks
`Membership` fresh on every request (see `SYSTEM_ARCHITECTURE.md` and
the design note in `backend/src/modules/auth/jwt.ts` for why role is
never trusted from the access token itself).

---

## Health

### `GET /health`
No auth. Returns `{ status: "ok", timestamp }`.

---

## Auth — `/api/auth`

### `POST /api/auth/register`
Body: `{ email, password (min 10 chars), fullName }`
→ `201 { user: { id, email, fullName } }`
Errors: `409 CONFLICT` (email already registered — message is deliberately generic to prevent account enumeration).

### `POST /api/auth/login`
Body: `{ email, password }`
→ `200 { accessToken, refreshToken, user }`
Errors: `401 UNAUTHORIZED` (wrong email or password — identical error either way).

### `POST /api/auth/refresh`
Body: `{ refreshToken }`
→ `200 { accessToken, refreshToken }` — the old refresh token is revoked; the returned one replaces it (rotation).
Errors: `401 UNAUTHORIZED` (invalid, expired, or already-used token).

### `POST /api/auth/logout`
Body: `{ refreshToken }`
→ `204 No Content`. Idempotent — logging out an already-invalid token still succeeds.

All four auth routes share a stricter rate limit (20 requests / 15 min / IP) than the rest of the API.

---

## Organizations — `/api/organizations`

### `POST /api/organizations`
Any authenticated user. Body: `{ name, slug }`
→ `201 { organization, membership }` — creator becomes the org's first `ADMIN`, atomically.
Errors: `409 CONFLICT` (slug taken).

### `GET /api/organizations`
→ `200 { organizations: [...] }` — organizations the caller belongs to.

### `GET /api/organizations/:organizationId` — role: `VIEWER`
→ `200 { organization }`

### `PATCH /api/organizations/:organizationId` — role: `ADMIN`
Body: `{ name?, slug? }` (at least one required)
→ `200 { organization }`

### `DELETE /api/organizations/:organizationId` — role: `ADMIN`
Soft-deletes. → `204 No Content`

### `GET /api/organizations/:organizationId/members` — role: `VIEWER`
→ `200 { members: [{ id, role, user: {...} }] }`

### `POST /api/organizations/:organizationId/members` — role: `ADMIN`
Body: `{ email, role }`. Invitee must already have an account.
→ `201 { membership }`
Errors: `404` (no account for that email), `409` (already a member).

### `PATCH /api/organizations/:organizationId/members/:membershipId` — role: `ADMIN`
Body: `{ role }`
→ `200 { membership }`
Errors: `400 VALIDATION_ERROR` if this would leave the organization with zero admins.

### `DELETE /api/organizations/:organizationId/members/:membershipId` — role: `ADMIN`
→ `204 No Content`
Errors: same last-admin guard as above.

---

## Projects — `/api/organizations/:organizationId/projects`

### `POST /` — role: `OPERATOR` · Body: `{ name, slug }` → `201 { project }`
### `GET /` — role: `VIEWER` → `200 { projects: [...] }`
### `GET /:projectId` — role: `VIEWER` → `200 { project }`
### `PATCH /:projectId` — role: `OPERATOR` · Body: `{ name?, slug? }` → `200 { project }`
### `DELETE /:projectId` — role: `ADMIN` → `204` (soft delete)

---

## Retry Policies — `/api/organizations/:organizationId/projects/:projectId/retry-policies`

### `POST /` — role: `OPERATOR`
Body: `{ name, maxAttempts?, backoffStrategy?, baseDelayMs?, maxDelayMs?, retryableErrors? }`
(defaults: 5 attempts, `EXPONENTIAL`, 1000ms base, 300000ms max)
→ `201 { retryPolicy }`
Errors: `409` (duplicate name in project), `400` (baseDelayMs > maxDelayMs).

### `GET /` — role: `VIEWER` → `200 { retryPolicies: [...] }`
### `GET /:policyId` — role: `VIEWER` → `200 { retryPolicy }`
### `PATCH /:policyId` — role: `OPERATOR` → `200 { retryPolicy }` (does **not** affect already-created jobs — see DATABASE_DESIGN.md Decision 2)
### `DELETE /:policyId` — role: `ADMIN` → `204` (hard delete; safe — see schema's `SetNull` on `Queue.defaultRetryPolicyId`)

---

## Queues — `/api/organizations/:organizationId/projects/:projectId/queues`

### `POST /` — role: `OPERATOR`
Body: `{ name, priority?, defaultRetryPolicyId? }` → `201 { queue }`

### `GET /` — role: `VIEWER` → `200 { queues: [...] }`
### `GET /:queueId` — role: `VIEWER` → `200 { queue }`
### `PATCH /:queueId` — role: `OPERATOR` → `200 { queue }`

### `POST /:queueId/pause` — role: `OPERATOR` → `200 { queue }` (state → `PAUSED`; workers stop claiming from it, submission still allowed)
### `POST /:queueId/resume` — role: `OPERATOR` → `200 { queue }`

### `DELETE /:queueId` — role: `ADMIN` → `204`
Errors: `400 VALIDATION_ERROR` if the queue has jobs that aren't in a terminal state yet.

---

## Recurring Schedules — `/api/organizations/:organizationId/projects/:projectId/recurring-schedules`

### `POST /` — role: `OPERATOR`
Body: `{ name, cronExpression, jobType, payloadTemplate, priority?, timezone?, queueId }`
→ `201 { recurringSchedule }`
Errors: `400` (invalid cron expression), `409` (duplicate name).

### `GET /` — role: `VIEWER` → `200 { recurringSchedules: [...] }`
### `GET /:scheduleId` — role: `VIEWER` → `200 { recurringSchedule }`
### `POST /:scheduleId/enable` / `.../disable` — role: `OPERATOR` → `200 { recurringSchedule }`
### `DELETE /:scheduleId` — role: `ADMIN` → `204`

---

## Jobs

### `POST /api/organizations/:organizationId/projects/:projectId/queues/:queueId/jobs` — role: `OPERATOR`
Body: `{ type, payload, priority?, scheduledAt?, idempotencyKey?, batchId? }`
→ `201 { job, deduplicated: false }` (new job), or `200 { job, deduplicated: true }` if `idempotencyKey` matched an existing job in this queue.
A job with a future `scheduledAt` starts in `SCHEDULED`; otherwise `QUEUED` immediately.

### `GET /.../queues/:queueId/jobs` — role: `VIEWER`
Query: `status?`, `type?`, `limit?` (default 50, max 200), `cursor?`
→ `200 { jobs: [...] }`

### `GET /api/organizations/:organizationId/jobs/:jobId` — role: `VIEWER` → `200 { job }`

### `POST /api/organizations/:organizationId/jobs/:jobId/cancel` — role: `OPERATOR`
→ `200 { job }`. Errors: `409 CONFLICT` if the job isn't `QUEUED`/`SCHEDULED` (a `RUNNING` job can't be safely cancelled through this API — see `SYSTEM_ARCHITECTURE.md`).

### `POST /api/organizations/:organizationId/jobs/:jobId/requeue` — role: `OPERATOR`
Requeues a `DEAD_LETTER` job: resets `status=QUEUED`, `attemptCount=0`.
→ `200 { job }`. Errors: `409` if the job isn't currently `DEAD_LETTER`.

### `POST /api/organizations/:organizationId/jobs/:jobId/acknowledge-dlq` — role: `OPERATOR`
Marks a dead-lettered job as investigated, without requeueing.
Body: `{ resolutionNote? }` → `204`. Errors: `409` if not `DEAD_LETTER`.

### `GET /api/organizations/:organizationId/jobs/:jobId/logs` — role: `VIEWER`
→ `200 { executionLogs: [{ attemptNumber, outcome, errorMessage, startedAt, finishedAt, durationMs, workerId }] }`, most recent attempt first.

---

## Workers — `/api/organizations/:organizationId/workers`

### `GET /` — role: `VIEWER`
→ `200 { workers: [{ id, hostname, processId, status, lastHeartbeatAt, concurrency, queues: [{id, name}] }] }`
"This org's workers" = workers bound to at least one queue in this organization (see `DATABASE_DESIGN.md` — `Worker` has no direct `organizationId`).

---

## Metrics — `/api/organizations/:organizationId/metrics`

### `GET /overview` — role: `VIEWER`
Query: `windowMinutes?` (default 60, max 10080)
→
```json
{
  "jobStatusCounts": { "QUEUED": 12, "RUNNING": 3, "COMPLETED": 4021 },
  "queueDepths": [{ "queueId": "...", "queueName": "emails", "depth": 8 }],
  "workerHealth": { "total": 4, "idle": 2, "busy": 2, "draining": 0, "offline": 0 },
  "throughput": { "windowMinutes": 60, "succeeded": 512, "failed": 3 },
  "deadLetterDepth": 2
}
```

---

## Batches — `/api/organizations/:organizationId/projects/:projectId/batches` and `/api/organizations/:organizationId/batches`

### `POST /api/organizations/:organizationId/projects/:projectId/batches` — role: `OPERATOR`
Body: `{ name }` → `201 { batch: { id, name, organizationId, projectId, createdAt } }`
Submit jobs to this batch by including `batchId` in the job submission body (see Jobs above).

### `GET /api/organizations/:organizationId/batches/:batchId` — role: `VIEWER`
→
```json
{
  "batch": { "id": "...", "name": "nightly-import", "createdAt": "..." },
  "totalJobs": 8,
  "statusCounts": { "COMPLETED": 5, "DEAD_LETTER": 1, "CANCELLED": 2 },
  "isComplete": true
}
```
`isComplete` is `true` once every job submitted to the batch has reached a terminal status (`COMPLETED`, `DEAD_LETTER`, or `CANCELLED`) — `false` for an empty batch with no jobs submitted yet.

---

## Dead Letter Queue — `/api/organizations/:organizationId/dead-letter-jobs`

### `GET /` — role: `VIEWER`
Query: `resolved?` (`"true"` / `"false"`, omit for both)
→ `200 { deadLetterEntries: [{ id, reason, enqueuedAt, resolved, job: { id, type, queueId, attemptCount, maxAttempts } }] }`

To act on an entry, use the Jobs endpoints above (`POST /jobs/:jobId/requeue` or `.../acknowledge-dlq`) — this endpoint is read-only by design; mutation lives with the Job resource it's describing.
