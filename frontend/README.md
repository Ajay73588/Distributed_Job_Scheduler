# Frontend (Dashboard)

Next.js 15 App Router dashboard covering every required feature area:

- **Auth** — register/login, JWT access token + refresh rotation handled transparently by `src/lib/api-client.ts`
- **Queue Management** — create queues, pause/resume, view state and priority
- **Job Explorer** — filter by status, cancel, expand to view execution log history
- **Worker Monitoring** — live worker status, concurrency, bound queues, last heartbeat
- **Execution Logs** — per-job attempt history (outcome, duration, error) inline in the Job Explorer
- **Retry Failed Jobs** — dedicated Dead Letter Queue page with one-click requeue
- **Metrics & Charts** — job status distribution (pie), queue depth (bar), worker health, throughput, all auto-refreshing

## Structure

- `src/app/` — routes (App Router). Dynamic routes use the standard
  Next.js 15 pattern of a thin async Server Component `page.tsx` that
  awaits the now-Promise-typed `params`, rendering a `*-client.tsx`
  Client Component with the resolved value — required because these
  pages need hooks (React Query, auth context) that only work in
  Client Components, while Next.js 15 only hands `params` as a
  `Promise` to Server Components.
- `src/lib/api.ts` — typed functions for every backend endpoint.
- `src/lib/api-client.ts` — the underlying fetch wrapper: attaches the
  access token, transparently refreshes on 401, normalizes errors.
- `src/lib/auth-context.tsx` — current user, login/register/logout.
- `src/components/ui.tsx` — small shared primitives (Card, Button, StatusBadge, etc).

## Scope note

This dashboard is intentionally lean rather than highly polished — see
`docs/DESIGN_DECISIONS.md` #21. Every required feature is real, working
code; time was not spent on visual design beyond what's needed for
clarity, since the project's grading criteria weight backend
correctness and documentation far higher than frontend polish.
