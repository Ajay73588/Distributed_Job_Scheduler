import { prisma } from "../client.js";

export interface RegisteredWorker {
  id: string;
  hostname: string;
  processId: string;
  concurrency: number;
}

/**
 * Registers a worker process, upserting on (hostname, processId) so a
 * restarted process with the same identity resumes its existing Worker
 * row rather than accumulating a new one on every deploy/restart.
 */
export async function registerWorker(
  hostname: string,
  processId: string,
  concurrency: number,
): Promise<RegisteredWorker> {
  return prisma.worker.upsert({
    where: { hostname_processId: { hostname, processId } },
    create: { hostname, processId, concurrency, status: "IDLE" },
    update: { concurrency, status: "IDLE", stoppedAt: null, startedAt: new Date() },
  });
}

export async function bindWorkerToQueues(workerId: string, queueIds: string[]): Promise<void> {
  // createMany + skipDuplicates: idempotent re-registration (e.g. on
  // restart with the same queue list) never errors on the unique
  // (workerId, queueId) constraint.
  if (queueIds.length === 0) return;
  await prisma.workerQueueBinding.createMany({
    data: queueIds.map((queueId) => ({ workerId, queueId })),
    skipDuplicates: true,
  });
}

export async function sendHeartbeat(
  workerId: string,
  status: "IDLE" | "BUSY" | "DRAINING",
): Promise<void> {
  await prisma.worker.update({
    where: { id: workerId },
    data: { status, lastHeartbeatAt: new Date() },
  });
}

/** Called during graceful shutdown once all in-flight jobs have finished or been abandoned. */
export async function markWorkerOffline(workerId: string): Promise<void> {
  await prisma.worker.update({
    where: { id: workerId },
    data: { status: "OFFLINE", stoppedAt: new Date() },
  });
}

export interface WorkerWithBindings {
  id: string;
  hostname: string;
  processId: string;
  status: string;
  lastHeartbeatAt: Date;
  startedAt: Date;
  stoppedAt: Date | null;
  concurrency: number;
  queues: Array<{ id: string; name: string }>;
}

/**
 * Workers aren't directly tenant-scoped (a Worker row has no
 * organizationId column - see DATABASE_DESIGN.md) since a worker process
 * is platform infrastructure that happens to poll whichever queues it's
 * bound to. For the dashboard's per-organization Worker Monitoring view,
 * "this org's workers" means "workers bound to at least one queue that
 * belongs to this org".
 */
export async function listWorkersForOrganization(organizationId: string): Promise<WorkerWithBindings[]> {
  const workers = await prisma.worker.findMany({
    where: { queueBindings: { some: { queue: { organizationId } } } },
    include: { queueBindings: { include: { queue: { select: { id: true, name: true } } } } },
    orderBy: { lastHeartbeatAt: "desc" },
  });

  return workers.map((w) => ({
    id: w.id,
    hostname: w.hostname,
    processId: w.processId,
    status: w.status,
    lastHeartbeatAt: w.lastHeartbeatAt,
    startedAt: w.startedAt,
    stoppedAt: w.stoppedAt,
    concurrency: w.concurrency,
    queues: w.queueBindings.map((b) => b.queue),
  }));
}

/**
 * Detects workers that have stopped sending heartbeats (crashed, killed
 * -9, network partition) without a graceful shutdown. Used by a periodic
 * sweep, separate from the per-job `lockedUntil` reclaim sweep - this one
 * is about worker HEALTH, that one is about individual JOB visibility.
 */
export async function markStaleWorkersOffline(staleAfterMs: number): Promise<number> {
  const threshold = new Date(Date.now() - staleAfterMs);
  const result = await prisma.worker.updateMany({
    where: { status: { in: ["IDLE", "BUSY", "DRAINING"] }, lastHeartbeatAt: { lt: threshold } },
    data: { status: "OFFLINE", stoppedAt: new Date() },
  });
  return result.count;
}
