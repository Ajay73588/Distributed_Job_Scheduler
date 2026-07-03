/**
 * Integration tests for @job-scheduler/database's claimNextJob - the
 * atomic FOR UPDATE SKIP LOCKED claim query at the heart of this
 * system's concurrency guarantees. Lives in the database package (see
 * database/src/job-execution/job-execution.ts) since both backend and
 * worker can reach it, but is exercised here in backend's test suite
 * since that's where this project's integration-test conventions live.
 *
 * These are SKIPPED BY DEFAULT because they require a real, running
 * PostgreSQL instance (set TEST_DATABASE_URL) and a generated Prisma
 * client - neither is available in the sandboxed environment this
 * project was built in (see database/migrations/README.md).
 *
 * TO RUN THESE FOR REAL:
 *   1. Start Postgres and run migrations against a scratch database.
 *   2. export TEST_DATABASE_URL=postgresql://...
 *   3. Remove the skipIf guard below.
 *
 * This file is the concrete verification plan for the claim query's
 * correctness under concurrency - it is deliberately NOT a placeholder;
 * every test here is a real, complete assertion about required behavior.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN_INTEGRATION_TESTS = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!RUN_INTEGRATION_TESTS)("claimNextJob (integration)", () => {
  // Dynamic import so this file doesn't even attempt to load the Prisma
  // client (and fail) when integration tests are skipped.
  let claimNextJob: typeof import("@job-scheduler/database").claimNextJob;
  let prisma: import("@job-scheduler/database").PrismaClient;
  let organizationId: string;
  let projectId: string;
  let queueId: string;

  beforeAll(async () => {
    const dbModule = await import("@job-scheduler/database");
    prisma = dbModule.prisma;
    claimNextJob = dbModule.claimNextJob;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const org = await prisma.organization.create({
      data: { name: "Test Org", slug: `test-${randomUUID()}` },
    });
    const project = await prisma.project.create({
      data: { name: "Test Project", slug: "test", organizationId: org.id },
    });
    const queue = await prisma.queue.create({
      data: { name: "test-queue", projectId: project.id, organizationId: org.id },
    });
    organizationId = org.id;
    projectId = project.id;
    queueId = queue.id;
  });

  it("claims exactly one job when only one is available", async () => {
    await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId },
    });

    const claimed = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(claimed).not.toBeNull();
    expect(claimed?.status).toBe("CLAIMED");
    expect(claimed?.claimedByWorkerId).toBe("worker-1");

    const second = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(second).toBeNull();
  });

  it("returns null when no eligible jobs exist", async () => {
    const claimed = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(claimed).toBeNull();
  });

  it("never lets two concurrent claims return the same job (the core race condition test)", async () => {
    await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId },
    });

    // Fire 10 concurrent claim attempts against a queue with exactly ONE
    // eligible job. Exactly one must succeed; the rest must return null.
    // This is the direct test of the "Race Conditions" engineering
    // challenge from PROJECT_OVERVIEW.md - if FOR UPDATE SKIP LOCKED (or
    // the surrounding query) is ever broken by a future refactor, this
    // test starts failing (either 0 or >1 successful claims).
    const attempts = await Promise.all(
      Array.from({ length: 10 }, () => claimNextJob([queueId], "worker-x", randomUUID(), 60_000)),
    );

    const successfulClaims = attempts.filter((result) => result !== null);
    expect(successfulClaims).toHaveLength(1);
  });

  it("does not claim a SCHEDULED job whose time has not yet arrived", async () => {
    const future = new Date(Date.now() + 3_600_000);
    await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId, scheduledAt: future },
    });

    const claimed = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(claimed).toBeNull();
  });

  it("does not claim jobs from a PAUSED queue", async () => {
    await prisma.queue.update({ where: { id: queueId }, data: { state: "PAUSED" } });
    await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId },
    });

    const claimed = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(claimed).toBeNull();
  });

  it("prefers higher-priority jobs within the same queue", async () => {
    const low = await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId, priority: 1 },
    });
    const high = await prisma.job.create({
      data: { type: "test", payload: {}, queueId, organizationId, projectId, priority: 10 },
    });

    const claimed = await claimNextJob([queueId], "worker-1", randomUUID(), 60_000);
    expect(claimed?.id).toBe(high.id);
    expect(claimed?.id).not.toBe(low.id);
  });
});
