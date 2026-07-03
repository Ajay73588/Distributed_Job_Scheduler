# Database Design

This document explains the schema in `database/prisma/schema.prisma`: what
each table is for, how tables relate, and — most importantly — *why* each
non-obvious decision was made. It is the companion to
`PROJECT_OVERVIEW.md`'s Functional Requirements section, translated into
a concrete relational model.

## Entity-Relationship Diagram

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : has
    ORGANIZATION ||--o{ PROJECT : owns
    ORGANIZATION ||--o{ AUDIT_LOG : logs
    USER ||--o{ AUDIT_LOG : performs
    USER ||--o{ REFRESH_TOKEN : owns
    PROJECT ||--o{ QUEUE : contains
    PROJECT ||--o{ RETRY_POLICY : defines
    RETRY_POLICY |o--o{ QUEUE : "default for"
    QUEUE ||--o{ JOB : holds
    QUEUE ||--o{ WORKER_QUEUE_BINDING : "polled via"
    WORKER ||--o{ WORKER_QUEUE_BINDING : polls
    WORKER |o--o{ JOB : claims
    WORKER ||--o{ EXECUTION_LOG : produces
    JOB ||--o{ EXECUTION_LOG : "has attempts"
    JOB |o--|| DEAD_LETTER_ENTRY : "may become"
    JOB |o--o{ BATCH_JOB : "belongs to"
    USER |o--o{ JOB : cancels

    ORGANIZATION {
        uuid id PK
        string name
        string slug UK
        datetime deletedAt
    }
    USER {
        uuid id PK
        string email UK
        string passwordHash
        string fullName
    }
    MEMBERSHIP {
        uuid id PK
        uuid userId FK
        uuid organizationId FK
        enum role
    }
    PROJECT {
        uuid id PK
        uuid organizationId FK
        string name
        string slug
        datetime deletedAt
    }
    RETRY_POLICY {
        uuid id PK
        uuid projectId FK
        string name
        int maxAttempts
        enum backoffStrategy
        int baseDelayMs
        int maxDelayMs
    }
    QUEUE {
        uuid id PK
        uuid projectId FK
        uuid organizationId FK
        uuid defaultRetryPolicyId FK
        string name
        enum state
        int priority
        datetime deletedAt
    }
    JOB {
        uuid id PK
        uuid queueId FK
        uuid organizationId FK
        uuid projectId FK
        uuid batchId FK
        uuid claimedByWorkerId FK
        uuid cancelledById FK
        string type
        json payload
        enum status
        int priority
        int maxAttempts
        int attemptCount
        string claimToken UK
        datetime lockedUntil
        datetime scheduledAt
        string idempotencyKey
    }
    BATCH_JOB {
        uuid id PK
        uuid organizationId FK
        uuid projectId FK
        string name
    }
    EXECUTION_LOG {
        uuid id PK
        uuid jobId FK
        uuid workerId FK
        int attemptNumber
        enum outcome
        datetime startedAt
        datetime finishedAt
        int durationMs
    }
    DEAD_LETTER_ENTRY {
        uuid id PK
        uuid jobId FK, UK
        string reason
        boolean resolved
    }
    WORKER {
        uuid id PK
        string hostname
        string processId
        enum status
        datetime lastHeartbeatAt
        int concurrency
    }
    WORKER_QUEUE_BINDING {
        uuid id PK
        uuid workerId FK
        uuid queueId FK
    }
    REFRESH_TOKEN {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        datetime expiresAt
        datetime revokedAt
    }
    AUDIT_LOG {
        uuid id PK
        uuid organizationId FK
        uuid actorId FK
        string action
        string targetType
        string targetId
    }
```

## Table-by-Table Rationale

### `User` / `Membership` / `Organization` — Identity & Multi-Tenancy

RBAC (`VIEWER` / `OPERATOR` / `ADMIN`) is scoped **per organization**, via
the `Membership` join table, not as a global flag on `User`. This matches
the overview directly: *"multiple teams or companies can use the same
platform with fully isolated jobs, queues, and data."* A person who
consults for two companies can be an `ADMIN` in one organization and a
`VIEWER` in another with the same account.

`User.deletedAt` and `Organization.deletedAt` are soft deletes. Hard-deleting
an organization would cascade-destroy every project, queue, job, and audit
record beneath it — unacceptable for a system whose core promise is "we
never lose your work," and directly contrary to keeping audit logs for
compliance.

### `Project` / `Queue` / `RetryPolicy`

`Queue.organizationId` is **denormalized** (also derivable via
`Queue.project.organizationId`). Jobs and queues are the tables queried
on every dashboard load and every worker poll — forcing a 3-table join
(`Job → Queue → Project → Organization`) on the hottest paths to get a
tenant ID is a needless cost, and duplicating the ID gives defense-in-depth:
every tenant-scoped query can filter directly on `organizationId` without
trusting a join chain to enforce isolation correctly.

`RetryPolicy` is a **reusable template**, not inlined into `Queue`. A
project like "Video Platform" might define one policy for GPU-bound
transcoding jobs (few attempts, long backoff) and another for lightweight
notification jobs (many attempts, short backoff), both reused across
several queues. Values are **snapshotted onto `Job`** at creation time
(`Job.maxAttempts`, `Job.backoffStrategy`, etc.) rather than joined at
execution time — editing a policy must never silently change the behavior
of jobs already in flight. This trades a small amount of storage
duplication for correctness and auditability (a completed job's execution
history remains fully self-describing forever, even if the policy that
produced it is later renamed or deleted).

### `Job` — The Core Table

This is the highest-write, highest-read table in the system, and the one
most exposed to the concurrency problems the overview calls out explicitly.

**Atomic claiming.** `status`, `claimedByWorkerId`, `claimToken`, and
`lockedUntil` together support the worker's claim operation as a single
conditional `UPDATE`:

```sql
UPDATE jobs
SET status = 'CLAIMED', claimed_by_worker_id = $1, claim_token = $2, locked_until = $3
WHERE id = $4 AND status = 'QUEUED'
RETURNING *;
```

If zero rows are returned, another worker won the race — no error, no
lock, just a normal "try the next job" outcome. This is how the overview's
"Race Conditions" and "Concurrency" challenges are solved at the data
layer: correctness comes from the atomicity of a single `UPDATE ... WHERE`,
not from application-level mutexes or `SELECT ... FOR UPDATE` locks (which
would hurt throughput under high worker concurrency).

**`lockedUntil` (visibility timeout).** If a worker claims a job and then
crashes before finishing, the job must not be stuck `CLAIMED` forever. A
periodic sweep (`WHERE status IN ('CLAIMED','RUNNING') AND lockedUntil <
now()`) reclaims it. This is the schema-level backbone of the "Worker
Crashes" challenge's solution — heartbeats (on `Worker`) detect a dead
worker process; `lockedUntil` detects a dead *claim* even before the
heartbeat sweep runs, giving a second, independent safety net.

**Idempotency.** `@@unique([queueId, idempotencyKey])` means a client
retrying a job-submission API call with the same idempotency key can never
create a duplicate job in the same queue. Postgres treats `NULL` as
distinct from any other `NULL` in unique constraints, so jobs submitted
without an idempotency key (the common case) are never falsely deduplicated.

**Denormalized `organizationId`/`projectId`.** Same reasoning as `Queue`
above — the dashboard's "show me all RUNNING jobs for this org" query is
one of the most frequent reads in the system and must not require a join
through `Queue` and `Project` just to filter by tenant.

**`Job → Queue` is `onDelete: Restrict`,** deliberately the *odd one out*
compared to the softer cascades elsewhere. A queue should never be
hard-deletable while it still has job history — that history is exactly
the audit trail the overview requires ("Execution Logs... for debugging
and audit purposes"). Deleting a queue is an application-level operation
that must first ensure jobs are terminal/archived; the database refuses
to silently orphan or destroy job records as a side effect of a queue
deletion.

### `ExecutionLog`

One row per **attempt**, not per job — a job retried 4 times has 4
`ExecutionLog` rows, giving the exact "attempts, errors, durations" audit
trail the overview specifies. Unlike `Job → Queue`, `ExecutionLog → Job`
**does** cascade-delete: a log with no parent job is meaningless orphan
data, whereas a job with no queue is a broken tenant-isolation invariant.
The two relations look similar but encode very different integrity
guarantees on purpose.

### `DeadLetterEntry`

Modeled as its own table rather than just `Job.status = 'DEAD_LETTER'`,
because the overview specifies dead-letter jobs need to be "inspected and
manually resolved" — resolution is a distinct workflow with its own
metadata (`resolved`, `resolvedAt`, `resolutionNote`) that doesn't belong
mixed into the job's own execution fields. It's a 1:1 extension table, not
a duplication of `Job`.

### `Worker` / `WorkerQueueBinding`

`WorkerQueueBinding` is a many-to-many join, because the overview
specifies workers "can specialize in specific queues or job types" — a
single worker process may poll several queues, and a queue may be polled
by many workers. `Worker.lastHeartbeatAt` combined with `WorkerStatus`
supports the heartbeat-based crash detection the overview requires
directly; `Worker.concurrency` supports "support concurrent execution"
per worker (multiple jobs claimed and run in parallel by one process).

### `AuditLog`

Deliberately **not** foreign-keyed as `Restrict` on its actor — audit
records must survive even if the user who performed the action is later
deleted (`onDelete: SetNull` on `actorId`). Losing the *fact that an
action occurred* because the actor's account was later removed would
defeat the purpose of an audit log.

## Indexing Strategy

| Index | Serves |
|---|---|
| `Job(queueId, status, priority, scheduledAt)` | The core worker polling query: "give me the next claimable job in this queue, highest priority first." |
| `Job(status, scheduledAt)` | The Scheduler's sweep: "which `SCHEDULED` jobs are now due?" |
| `Job(status, lockedUntil)` | The stale-claim reclaim sweep described above. |
| `Job(organizationId, status)` / `Job(projectId, status)` | Dashboard tenant-scoped queries ("all FAILED jobs in this org"). |
| `Worker(status, lastHeartbeatAt)` | Heartbeat sweep: "which workers haven't checked in?" |
| `Queue(projectId, state)` | Dashboard listing active vs. paused queues per project. |
| `AuditLog(organizationId, createdAt)` | Audit log browsing, newest first, per tenant. |

Every index here maps to a named, recurring query pattern from the
overview — none are speculative.

## Cascading Rules Summary

| Relation | On Parent Delete | Why |
|---|---|---|
| `Organization → Membership` | Cascade | Membership is meaningless without the org. |
| `Organization → Project` | Cascade | Same reasoning; mitigated by soft-delete at the app layer regardless. |
| `Project → Queue` | Cascade | Same. |
| `Project → RetryPolicy` | Cascade | Policies are project-scoped templates. |
| `Queue → Job` | **Restrict** | Job history must never be silently destroyed by a queue deletion — see above. |
| `Job → ExecutionLog` | Cascade | Logs are meaningless without their job. |
| `Job → DeadLetterEntry` | Cascade | Same. |
| `Worker → Job.claimedByWorkerId` | SetNull | A deleted worker record shouldn't destroy job history; the job just becomes unclaimed-looking (reconciled by the reclaim sweep). |
| `User → AuditLog.actorId` | SetNull | Audit trail outlives the actor's account. |
| `RetryPolicy → Queue.defaultRetryPolicyId` | SetNull | Deleting a policy template shouldn't destroy the queue — it just loses its *default*; existing jobs are unaffected since values are snapshotted. |

## A Note on Migration Generation

`prisma migrate dev` (which diffs this schema against a live Postgres
instance and writes SQL migration files) was **not** run as part of
building this repository, because the sandboxed development environment
used to author it has no network path to `binaries.prisma.sh` (Prisma's
engine binary host) or a live database. This is documented in
`database/migrations/README.md`. Run it yourself in a normal environment
before your first `pnpm dev:backend` — see that file for the exact
command.
