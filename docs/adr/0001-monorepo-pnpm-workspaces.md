# ADR-0001: Monorepo with pnpm Workspaces

**Status:** Accepted
**Date:** 2026-07-02
**Milestone:** 1 — Project Initialization

## Context

`PROJECT_OVERVIEW.md` requires a `shared/` package containing "common
types, contracts, and utilities used consistently across frontend,
backend, and worker to keep them in sync." It also defines `backend/`
and `worker/` as separate runtime processes that both read/write the
same `Job` and `Queue` state.

## Decision

Use a single repository with pnpm workspaces containing five packages:
`shared`, `database`, `backend`, `worker`, `frontend`. `database` owns
the Prisma schema and is depended on by `backend` and `worker` directly
via `workspace:*` — never duplicated.

## Consequences

**Positive:**
- Zero schema/type drift between backend and worker (directly prevents
  the "Duplicate Execution" and "Database Locking" engineering
  challenges called out in the overview, which stem partly from
  inconsistent assumptions about job state shape).
- Atomic, single-PR changes across packages when a shared contract
  changes.
- Fast, isolated installs via pnpm's content-addressable store.

**Negative / Accepted Trade-offs:**
- A single repository means a single point of access control at the
  source-control layer (mitigated at the application layer via RBAC,
  which is a functional requirement regardless of repo shape).
- Build times can grow with repo size; mitigated via TypeScript project
  references (`composite`, `incremental`) and pnpm's topological `-r`
  execution, so unaffected packages are never rebuilt.

## Alternatives Considered

- **Polyrepo with a published `@job-scheduler/shared` npm package:**
  Rejected for this stage — it introduces a publish/version/bump cycle
  for every shared contract change, which is friction disproportionate
  to the team size this project is designed for. Revisit if/when
  `frontend`, `backend`, and `worker` are owned by fully separate teams
  with independent release cadences.
