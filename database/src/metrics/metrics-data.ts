import { prisma } from "../client.js";

export interface JobStatusCounts {
  [status: string]: number;
}

/** Job counts by status, tenant-scoped - the core "what's the state of my system" query for the dashboard. */
export async function getJobStatusCounts(organizationId: string): Promise<JobStatusCounts> {
  const grouped = await prisma.job.groupBy({
    by: ["status"],
    where: { organizationId },
    _count: true,
  });

  const counts: JobStatusCounts = {};
  for (const row of grouped as Array<{ status: string; _count: number }>) {
    counts[row.status] = row._count;
  }
  return counts;
}

export interface QueueDepth {
  queueId: string;
  queueName: string;
  depth: number; // QUEUED + SCHEDULED jobs waiting
}

/** Per-queue depth - the earliest signal of a backlog forming (overview: "Queue Statistics"). */
export async function getQueueDepths(organizationId: string): Promise<QueueDepth[]> {
  const queues = await prisma.queue.findMany({
    where: { organizationId, deletedAt: null },
    select: { id: true, name: true },
  });

  const depths = await Promise.all(
    queues.map(async (queue) => {
      const depth = await prisma.job.count({
        where: { queueId: queue.id, status: { in: ["QUEUED", "SCHEDULED"] } },
      });
      return { queueId: queue.id, queueName: queue.name, depth };
    }),
  );

  return depths;
}

export interface WorkerHealthSummary {
  total: number;
  idle: number;
  busy: number;
  draining: number;
  offline: number;
}

export async function getWorkerHealthSummary(organizationId: string): Promise<WorkerHealthSummary> {
  const workers = await prisma.worker.findMany({
    where: { queueBindings: { some: { queue: { organizationId } } } },
    select: { status: true },
  });

  const summary: WorkerHealthSummary = { total: workers.length, idle: 0, busy: 0, draining: 0, offline: 0 };
  for (const w of workers as unknown as Array<{ status: string }>) {
    if (w.status === "IDLE") summary.idle++;
    else if (w.status === "BUSY") summary.busy++;
    else if (w.status === "DRAINING") summary.draining++;
    else if (w.status === "OFFLINE") summary.offline++;
  }
  return summary;
}

export interface ThroughputSummary {
  windowMinutes: number;
  succeeded: number;
  failed: number;
}

/** Execution outcomes in the last `windowMinutes` - the system's throughput/error-rate signal. */
export async function getThroughput(
  organizationId: string,
  windowMinutes: number,
): Promise<ThroughputSummary> {
  const since = new Date(Date.now() - windowMinutes * 60_000);

  const [succeeded, failed] = await Promise.all([
    prisma.executionLog.count({
      where: { outcome: "SUCCESS", finishedAt: { gte: since }, job: { organizationId } },
    }),
    prisma.executionLog.count({
      where: {
        outcome: { in: ["FAILURE", "TIMEOUT"] },
        finishedAt: { gte: since },
        job: { organizationId },
      },
    }),
  ]);

  return { windowMinutes, succeeded, failed };
}

export async function getDeadLetterQueueDepth(organizationId: string): Promise<number> {
  return prisma.deadLetterEntry.count({ where: { resolved: false, job: { organizationId } } });
}

export interface DeadLetterJobSummary {
  id: string;
  reason: string;
  enqueuedAt: Date;
  resolved: boolean;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  job: { id: string; type: string; queueId: string; attemptCount: number; maxAttempts: number };
}

/** Lists dead-lettered jobs for an organization's "Retry Failed Jobs" dashboard view. */
export async function listDeadLetterJobs(
  organizationId: string,
  resolved: boolean | undefined,
): Promise<DeadLetterJobSummary[]> {
  return prisma.deadLetterEntry.findMany({
    where: {
      job: { organizationId },
      ...(resolved === undefined ? {} : { resolved }),
    },
    include: {
      job: { select: { id: true, type: true, queueId: true, attemptCount: true, maxAttempts: true } },
    },
    orderBy: { enqueuedAt: "desc" },
  });
}
