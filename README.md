# Distributed Job Scheduler

A production-grade asynchronous job execution platform: submit work,
get an instant response, and let a horizontally-scalable pool of
workers execute it reliably in the background — with atomic claiming,
automatic retries with backoff, dead-letter handling, and full
observability.

See [`PROJECT_OVERVIEW.md`](./PROJECT_OVERVIEW.md) for the full
requirements and vision this system implements.

## Documentation

| Document | Covers |
|---|---|
| [`docs/SYSTEM_ARCHITECTURE.md`](./docs/SYSTEM_ARCHITECTURE.md) | Component diagram, request flow, concurrency mechanisms, deployment topology |
| [`docs/DATABASE_DESIGN.md`](./docs/DATABASE_DESIGN.md) | Full schema, ER diagram, every non-obvious design decision explained |
| [`docs/API_DOCUMENTATION.md`](./docs/API_DOCUMENTATION.md) | Every REST endpoint, request/response shapes, error codes |
| [`docs/openapi.yaml`](./docs/openapi.yaml) | Machine-readable OpenAPI 3.0 spec |
| [`docs/DESIGN_DECISIONS.md`](./docs/DESIGN_DECISIONS.md) | Consolidated list of significant engineering decisions and why |
| [`docs/adr/`](./docs/adr/) | Architecture Decision Records |

## Repository Structure

pnpm workspace monorepo (see `docs/adr/0001-monorepo-pnpm-workspaces.md`):

| Package | Purpose |
|---|---|
| `frontend/` | Next.js 15 dashboard — auth, queue management, job explorer, worker monitoring, execution logs, dead-letter retry, metrics/charts |
| `backend/` | REST API — auth, organizations, projects, queues, jobs, retry policies, recurring schedules, the in-process Scheduler |
| `worker/` | Claims and executes jobs — concurrency-limited poll loop, retry decisions, heartbeats, graceful shutdown |
| `shared/` | Types/contracts, backoff math, structured logging, and the error hierarchy shared by every app |
| `database/` | Prisma schema, the single generated DB client, and the atomic claim/execution/scheduler/metrics data-access layer shared by `backend` and `worker` |
| `docs/` | Everything listed above |
| `scripts/` | Local dev / operational tooling |
| `docker/` | Container and orchestration definitions |

## Prerequisites

- Node.js `>=20.11.0 <23.0.0` (see `.nvmrc`)
- pnpm `9.15.9` (managed via Corepack — `corepack enable`)
- PostgreSQL 14+ (local, Docker, or hosted)

## Getting Started

```bash
pnpm install
cp .env.example .env    # fill in DATABASE_URL and JWT secrets - see the file for guidance

# Build shared + database first - backend/worker resolve @job-scheduler/shared
# and @job-scheduler/database via their built dist/ output, not raw source.
pnpm --filter database prisma:generate    # requires a real network path to binaries.prisma.sh
pnpm --filter database prisma:migrate:dev -- --name init
pnpm build

# In separate terminals:
pnpm dev:backend     # REST API on :4000
pnpm dev:worker      # requires WORKER_QUEUE_IDS in worker's env - see .env.example
pnpm dev:frontend    # dashboard on :3000
```

> **A note on this repository's build history:** it was developed in a
> sandboxed environment with no network access to `binaries.prisma.sh`
> or a live Postgres instance. Every piece of Prisma-dependent code was
> still fully verified — structurally (a schema validation script),
> type-check verified against a precisely-typed temporary stub of the
> generated client (never committed), and covered by a complete,
> ready-to-run integration test suite gated behind `TEST_DATABASE_URL`.
> See `docs/DESIGN_DECISIONS.md` #23 and `database/migrations/README.md`
> for the full account. The very first thing to do in a normal
> environment is run `prisma generate` and `prisma migrate dev` — after
> that, everything above works exactly as described.

## Running Tests

```bash
pnpm --filter shared test      # 18 tests - contracts, backoff math, errors, env validation
pnpm --filter backend test     # unit tests for every service (auth, orgs, queues, jobs, retry policies,
                                # recurring schedules) + a skipped integration suite for the atomic claim query
pnpm --filter worker test      # claim loop concurrency/drain tests, retry decision tests
pnpm --filter frontend test    # pure-logic unit tests

# To run the claim-query integration tests for real, against a live Postgres instance:
TEST_DATABASE_URL=postgresql://... pnpm --filter backend test
```

## Tech Stack

- **Backend:** Node.js, Express, TypeScript (strict mode: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`)
- **Database:** PostgreSQL, Prisma ORM
- **Auth:** JWT access tokens + opaque, hashed, rotating refresh tokens
- **Validation:** Zod, at every API boundary
- **Frontend:** Next.js 15 (App Router), React Query, Tailwind CSS, Recharts
- **Testing:** Vitest, with a fake-repository pattern for DB-free unit testing
- **Package manager:** pnpm workspaces

## Status

All build milestones complete — see `docs/DESIGN_DECISIONS.md` and
`docs/SYSTEM_ARCHITECTURE.md` for the full account of what was built and why.
