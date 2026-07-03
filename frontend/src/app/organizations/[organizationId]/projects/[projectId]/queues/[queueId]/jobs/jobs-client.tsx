"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JobStatus } from "@job-scheduler/shared";
import { Fragment, useState } from "react";
import { Button, Card, ErrorBanner, LoadingSpinner, StatusBadge } from "@/components/ui";
import { jobsApi } from "@/lib/api";
import { ApiError } from "@/lib/api-client";

const STATUS_FILTERS: Array<JobStatus | "ALL"> = [
  "ALL",
  "QUEUED",
  "SCHEDULED",
  "RUNNING",
  "COMPLETED",
  "DEAD_LETTER",
  "CANCELLED",
];

export function JobExplorerClient({
  params,
}: {
  params: { organizationId: string; projectId: string; queueId: string };
}): JSX.Element {
  const { organizationId, projectId, queueId } = params;
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<JobStatus | "ALL">("ALL");
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["jobs", organizationId, projectId, queueId, statusFilter],
    queryFn: () =>
      jobsApi.list(organizationId, projectId, queueId, {
        status: statusFilter === "ALL" ? undefined : statusFilter,
      }),
    refetchInterval: 5000,
  });

  const { data: logsData } = useQuery({
    queryKey: ["job-logs", organizationId, expandedJobId],
    queryFn: () => jobsApi.logs(organizationId, expandedJobId as string),
    enabled: Boolean(expandedJobId),
  });

  async function handleCancel(jobId: string): Promise<void> {
    setError(null);
    try {
      await jobsApi.cancel(organizationId, jobId);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationId, projectId, queueId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to cancel job");
    }
  }

  async function handleRequeue(jobId: string): Promise<void> {
    setError(null);
    try {
      await jobsApi.requeue(organizationId, jobId);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationId, projectId, queueId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to requeue job");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Job Explorer</h1>
      {error && <ErrorBanner message={error} />}

      <div className="flex gap-2">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              statusFilter === s
                ? "bg-brand-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <Card>
        {isLoading && <LoadingSpinner />}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-slate-500">
              <th className="py-2">Type</th>
              <th>Status</th>
              <th>Attempts</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data?.jobs.map((job) => (
              <Fragment key={job.id}>
                <tr className="border-b last:border-0">
                  <td className="py-2">
                    <button
                      onClick={() => setExpandedJobId(expandedJobId === job.id ? null : job.id)}
                      className="text-brand-600 hover:underline"
                    >
                      {job.type}
                    </button>
                  </td>
                  <td>
                    <StatusBadge status={job.status} />
                  </td>
                  <td>
                    {job.attemptCount}/{job.maxAttempts}
                  </td>
                  <td className="text-slate-500">{new Date(job.createdAt).toLocaleString()}</td>
                  <td className="space-x-2 text-right">
                    {(job.status === "QUEUED" || job.status === "SCHEDULED") && (
                      <Button variant="secondary" onClick={() => void handleCancel(job.id)}>
                        Cancel
                      </Button>
                    )}
                    {job.status === "DEAD_LETTER" && (
                      <Button variant="danger" onClick={() => void handleRequeue(job.id)}>
                        Requeue
                      </Button>
                    )}
                  </td>
                </tr>
                {expandedJobId === job.id && (
                  <tr>
                    <td colSpan={5} className="bg-slate-50 px-2 py-3">
                      <div className="text-xs font-semibold uppercase text-slate-500">Execution Log</div>
                      {job.lastError && (
                        <div className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">
                          {job.lastError}
                        </div>
                      )}
                      <ul className="mt-2 space-y-1">
                        {logsData?.executionLogs.map((log) => (
                          <li key={log.id} className="flex items-center gap-3 text-xs">
                            <span className="w-16 text-slate-500">Attempt {log.attemptNumber}</span>
                            <StatusBadge status={log.outcome} />
                            <span className="text-slate-500">{log.durationMs}ms</span>
                            {log.errorMessage && <span className="text-red-600">{log.errorMessage}</span>}
                          </li>
                        ))}
                        {logsData?.executionLogs.length === 0 && (
                          <li className="text-xs text-slate-400">No attempts recorded yet.</li>
                        )}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {data?.jobs.length === 0 && (
          <p className="py-4 text-sm text-slate-500">No jobs match this filter.</p>
        )}
      </Card>
    </div>
  );
}
