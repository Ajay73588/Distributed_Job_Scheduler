# System Architecture

This document describes the system as actually implemented, at the end
of the build. `PROJECT_OVERVIEW.md` describes the vision and
requirements; this document describes how those requirements became a
real, running codebase. `DATABASE_DESIGN.md` covers the data layer in
depth and is the companion to this document.

## 1. Component Architecture

```mermaid
flowchart TB
    subgraph Client
        FE["frontend (Next.js 15 App Router)"]
    end

    subgraph Application["backend (Express + TypeScript)"]
        API[REST API Routes]
        AUTH[Auth Module<br/>JWT + refresh rotation]
        RBAC[requireRole middleware]
        SCHED["Scheduler<br/>(in-process interval loop)"]
        SVC[Domain Services<br/>Auth/Org/Project/Queue/Job/RetryPolicy/RecurringSchedule]
    end

    subgraph Execution["worker (Node.js process, horizontally scalable)"]
        CLAIM[ClaimLoop<br/>poll + concurrency semaphore]
        EXEC[Execution Engine<br/>handler registry]
        RETRY[Retry Decision<br/>pure function]
        HB[Heartbeat]
        RSWEEP[Reclaim Sweep]
    end

    subgraph Shared["database and shared packages"]
        DB[("@job-scheduler/database<br/>Prisma Client + raw SQL claim query")]
        SH["@job-scheduler/shared<br/>contracts, backoff math, errors, logger"]
    end

    PG[(PostgreSQL)]

    FE -->|REST over HTTPS| API
    API --> AUTH --> RBAC
    API --> SVC
    SVC --> DB
    SCHED --> DB
    CLAIM --> DB
    EXEC --> RETRY
    RETRY --> DB
    HB --> DB
    RSWEEP --> DB
    DB --> PG

    SVC -.uses.-> SH
    CLAIM -.uses.-> SH
    RETRY -.uses.-> SH
```

**Why this shape.** `backend` and `worker` are separate deployables that
never import from each other — both depend only on `database` and
`shared`. This is the direct consequence of the ADR-0001 decision
(monorepo with shared packages, not shared code duplication): the
concurrency-critical claim query lives in exactly one place
(`database/src/job-execution`), reachable by both processes without
either depending on the other's internals.

## 2. Request Flow: Submitting and Executing a Job

```mermaid
sequenceDiagram
    participant Client
    participant Backend as backend (REST API)
    participant DB as PostgreSQL
    participant Worker as worker (ClaimLoop)

    Client->>Backend: POST /queues/:queueId/jobs
    Backend->>Backend: validate (Zod), authenticate (JWT), authorize (RBAC)
    Backend->>DB: resolve Queue's default RetryPolicy
    Backend->>DB: INSERT Job (status=QUEUED or SCHEDULED, retry policy snapshotted)
    Backend-->>Client: 201 { job }

    loop every pollIntervalMs
        Worker->>DB: claimNextJob() - CTE + FOR UPDATE SKIP LOCKED + UPDATE...RETURNING
        DB-->>Worker: claimed Job row (or null)
    end

    Worker->>Worker: executeJob() via registered handler
    alt success
        Worker->>DB: markJobCompleted + recordExecutionLog(SUCCESS)
    else failure, retries remain
        Worker->>Worker: decideRetryOutcome() - shared backoff math
        Worker->>DB: markJobFailedForRetry(nextAttemptAt) + recordExecutionLog(FAILURE)
    else failure, retries exhausted
        Worker->>DB: markJobDeadLetter() + recordExecutionLog(FAILURE)
    end
```

## 3. Concurrency & Reliability Mechanisms

| Mechanism | Where | Solves |
|---|---|---|
| `FOR UPDATE SKIP LOCKED` claim query | `database/src/job-execution/job-execution.ts` | Two workers racing to claim the same job |
| `lockedUntil` visibility timeout + reclaim sweep | `worker/src/core/reclaim-sweep.ts` | Worker crashes mid-execution, job stuck CLAIMED forever |
| Heartbeats + stale-worker sweep | `worker/src/core/heartbeat.ts`, same reclaim sweep | Detecting a dead worker process independent of its claims |
| Retry-policy snapshot on `Job` at creation | `DATABASE_DESIGN.md` Decision 2 | Editing a policy mid-flight silently changing running jobs' behavior |
| Idempotency key, unique per queue | `Job.@@unique([queueId, idempotencyKey])` | Duplicate job creation from client retries |
| Refresh-token rotation | `backend/src/modules/auth/auth.service.ts` | Stolen refresh tokens being reusable indefinitely |
| Last-admin guard | `backend/src/modules/organizations/organizations.service.ts` | An organization ending up with zero administrators |
| Graceful shutdown with drain timeout | `worker/src/core/claim-loop.ts` `drain()` | Deploys/restarts abandoning in-flight jobs |
| `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess` | `tsconfig.base.json` | Whole classes of null/undefined bugs caught at compile time, not runtime |

## 4. Package Dependency Graph

```mermaid
flowchart LR
    shared["shared package<br/>(zero internal deps)"]
    database["database package<br/>(depends on: none)"]
    backend["backend"]
    worker["worker"]
    frontend["frontend"]

    backend --> shared
    backend --> database
    worker --> shared
    worker --> database
    frontend --> shared
```

Note the deliberate absence of `backend → worker` or `worker → backend`
edges — see ADR-0001 and the "Job Management" build history for why
this matters (it's what forced the claim logic into `database` instead
of being duplicated in both places).

## 5. Deployment Topology (Target Production Shape)

```mermaid
flowchart TB
    LB[Load Balancer]
    subgraph API["API tier - horizontally scaled"]
        B1[backend instance 1]
        B2[backend instance 2]
        Bn[backend instance N]
    end
    subgraph WORK["Worker tier - horizontally scaled, independent of API tier"]
        W1[worker instance 1]
        W2[worker instance 2]
        Wn[worker instance N]
    end
    PG[(PostgreSQL primary + read replicas at scale)]
    FE[frontend - Next.js]

    FE --> LB --> B1 & B2 & Bn
    B1 & B2 & Bn --> PG
    W1 & W2 & Wn --> PG
```

Only **one** `backend` instance's Scheduler sweep strictly needs to run
at a time - but the implementation is deliberately idempotent/safe
under concurrent execution (plain conditional `UPDATE`s), so running
the Scheduler loop redundantly on every `backend` instance is a
correctness non-issue, trading a small amount of duplicate work for
operational simplicity (no leader-election mechanism needed at this
system's scale). Documented in `backend/src/scheduler/scheduler-process.ts`.

## 6. Why Certain Things Are NOT Separate Services

The original brief's Core Components list (Queue Manager, Scheduler,
Retry Manager, Execution Engine, Logging Service, Metrics Service) reads
like a microservices decomposition. In this implementation they are
**modules within `backend`/`worker`, not separate deployables** — a
deliberate scope decision:

- **Queue Manager** → `backend/src/modules/queues` (enqueue/pause/resume) + the claim query in `database` (dequeue).
- **Scheduler** → `backend/src/scheduler` (in-process interval loop).
- **Retry Manager** → `worker/src/core/retry-decision.ts` (pure decision function) + `shared/src/retry` (backoff math).
- **Execution Engine** → `worker/src/core/execution-engine.ts` + the handler registry.
- **Logging Service** → `shared/src/logger` (structured logger) + the `ExecutionLog` table.
- **Metrics Service** → `database/src/metrics` (aggregation queries) + `backend/src/modules/metrics` (HTTP surface).

At the job volumes described in the overview's Scalability Strategy
(100 → 1,000,000+ jobs/day), splitting these into independently
deployable services adds operational overhead (more processes to
monitor, more network hops, more deployment coordination) without a
corresponding benefit until a specific component's load genuinely
outgrows co-location with its siblings. The module boundaries are
already clean (see the dependency graph above) — extracting any one of
them into its own service later is a deployment change, not a rewrite.
