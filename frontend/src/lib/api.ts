import type { JobStatus, Role } from "@job-scheduler/shared";
import { apiFetch } from "./api-client";

// --- Auth ---
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export const authApi = {
  register: (input: { email: string; password: string; fullName: string }) =>
    apiFetch<{ user: AuthUser }>("/api/auth/register", { method: "POST", body: input }),
  login: (input: { email: string; password: string }) =>
    apiFetch<AuthTokens & { user: AuthUser }>("/api/auth/login", { method: "POST", body: input }),
  logout: (refreshToken: string) =>
    apiFetch<void>("/api/auth/logout", { method: "POST", body: { refreshToken } }),
};

// --- Organizations ---
export interface Organization {
  id: string;
  name: string;
  slug: string;
}
export interface Membership {
  id: string;
  role: Role;
  userId: string;
  user: { id: string; email: string; fullName: string };
}

export const organizationsApi = {
  list: () => apiFetch<{ organizations: Organization[] }>("/api/organizations"),
  create: (input: { name: string; slug: string }) =>
    apiFetch<{ organization: Organization }>("/api/organizations", { method: "POST", body: input }),
  get: (organizationId: string) =>
    apiFetch<{ organization: Organization }>(`/api/organizations/${organizationId}`),
  listMembers: (organizationId: string) =>
    apiFetch<{ members: Membership[] }>(`/api/organizations/${organizationId}/members`),
};

// --- Projects ---
export interface Project {
  id: string;
  name: string;
  slug: string;
}

export const projectsApi = {
  list: (organizationId: string) =>
    apiFetch<{ projects: Project[] }>(`/api/organizations/${organizationId}/projects`),
  create: (organizationId: string, input: { name: string; slug: string }) =>
    apiFetch<{ project: Project }>(`/api/organizations/${organizationId}/projects`, {
      method: "POST",
      body: input,
    }),
};

// --- Retry Policies ---
export interface RetryPolicy {
  id: string;
  name: string;
  maxAttempts: number;
  backoffStrategy: string;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const retryPoliciesApi = {
  list: (organizationId: string, projectId: string) =>
    apiFetch<{ retryPolicies: RetryPolicy[] }>(
      `/api/organizations/${organizationId}/projects/${projectId}/retry-policies`,
    ),
};

// --- Queues ---
export interface Queue {
  id: string;
  name: string;
  state: "ACTIVE" | "PAUSED";
  priority: number;
  defaultRetryPolicyId: string | null;
}

export const queuesApi = {
  list: (organizationId: string, projectId: string) =>
    apiFetch<{ queues: Queue[] }>(`/api/organizations/${organizationId}/projects/${projectId}/queues`),
  create: (
    organizationId: string,
    projectId: string,
    input: { name: string; priority?: number; defaultRetryPolicyId?: string | null },
  ) =>
    apiFetch<{ queue: Queue }>(`/api/organizations/${organizationId}/projects/${projectId}/queues`, {
      method: "POST",
      body: input,
    }),
  pause: (organizationId: string, projectId: string, queueId: string) =>
    apiFetch<{ queue: Queue }>(
      `/api/organizations/${organizationId}/projects/${projectId}/queues/${queueId}/pause`,
      { method: "POST" },
    ),
  resume: (organizationId: string, projectId: string, queueId: string) =>
    apiFetch<{ queue: Queue }>(
      `/api/organizations/${organizationId}/projects/${projectId}/queues/${queueId}/resume`,
      { method: "POST" },
    ),
};

// --- Jobs ---
export interface Job {
  id: string;
  type: string;
  status: JobStatus;
  priority: number;
  attemptCount: number;
  maxAttempts: number;
  queueId: string;
  createdAt: string;
  scheduledAt: string;
  lastError: string | null;
}

export const jobsApi = {
  list: (
    organizationId: string,
    projectId: string,
    queueId: string,
    filter: { status?: JobStatus; limit?: number } = {},
  ) => {
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    params.set("limit", String(filter.limit ?? 50));
    return apiFetch<{ jobs: Job[] }>(
      `/api/organizations/${organizationId}/projects/${projectId}/queues/${queueId}/jobs?${params.toString()}`,
    );
  },
  submit: (
    organizationId: string,
    projectId: string,
    queueId: string,
    input: { type: string; payload: unknown; priority?: number; idempotencyKey?: string },
  ) =>
    apiFetch<{ job: Job; deduplicated: boolean }>(
      `/api/organizations/${organizationId}/projects/${projectId}/queues/${queueId}/jobs`,
      { method: "POST", body: input },
    ),
  get: (organizationId: string, jobId: string) =>
    apiFetch<{ job: Job }>(`/api/organizations/${organizationId}/jobs/${jobId}`),
  cancel: (organizationId: string, jobId: string) =>
    apiFetch<{ job: Job }>(`/api/organizations/${organizationId}/jobs/${jobId}/cancel`, { method: "POST" }),
  requeue: (organizationId: string, jobId: string) =>
    apiFetch<{ job: Job }>(`/api/organizations/${organizationId}/jobs/${jobId}/requeue`, {
      method: "POST",
    }),
  logs: (organizationId: string, jobId: string) =>
    apiFetch<{ executionLogs: ExecutionLog[] }>(`/api/organizations/${organizationId}/jobs/${jobId}/logs`),
};

export interface ExecutionLog {
  id: string;
  attemptNumber: number;
  outcome: "SUCCESS" | "FAILURE" | "TIMEOUT";
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  workerId: string | null;
}

// --- Workers ---
export interface WorkerSummary {
  id: string;
  hostname: string;
  processId: string;
  status: "IDLE" | "BUSY" | "DRAINING" | "OFFLINE";
  lastHeartbeatAt: string;
  concurrency: number;
  queues: Array<{ id: string; name: string }>;
}

export const workersApi = {
  list: (organizationId: string) =>
    apiFetch<{ workers: WorkerSummary[] }>(`/api/organizations/${organizationId}/workers`),
};

// --- Metrics ---
export interface MetricsOverview {
  jobStatusCounts: Record<string, number>;
  queueDepths: Array<{ queueId: string; queueName: string; depth: number }>;
  workerHealth: { total: number; idle: number; busy: number; draining: number; offline: number };
  throughput: { windowMinutes: number; succeeded: number; failed: number };
  deadLetterDepth: number;
}

export const metricsApi = {
  overview: (organizationId: string, windowMinutes = 60) =>
    apiFetch<MetricsOverview>(
      `/api/organizations/${organizationId}/metrics/overview?windowMinutes=${windowMinutes}`,
    ),
};

// --- Dead Letter Queue ---
export interface DeadLetterEntry {
  id: string;
  reason: string;
  enqueuedAt: string;
  resolved: boolean;
  job: { id: string; type: string; queueId: string; attemptCount: number; maxAttempts: number };
}

export const deadLetterApi = {
  list: (organizationId: string, resolved?: boolean) => {
    const params = resolved === undefined ? "" : `?resolved=${resolved}`;
    return apiFetch<{ deadLetterEntries: DeadLetterEntry[] }>(
      `/api/organizations/${organizationId}/dead-letter-jobs${params}`,
    );
  },
};
