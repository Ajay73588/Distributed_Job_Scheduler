"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Card, ErrorBanner, LoadingSpinner } from "@/components/ui";
import { deadLetterApi, jobsApi } from "@/lib/api";
import { ApiError } from "@/lib/api-client";

export function DeadLetterQueueClient({
  params,
}: {
  params: { organizationId: string };
}): JSX.Element {
  const { organizationId } = params;
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["dlq", organizationId],
    queryFn: () => deadLetterApi.list(organizationId, false),
  });

  async function handleRequeue(jobId: string): Promise<void> {
    setError(null);
    try {
      await jobsApi.requeue(organizationId, jobId);
      await queryClient.invalidateQueries({ queryKey: ["dlq", organizationId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to requeue job");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dead Letter Queue</h1>
      <p className="text-sm text-slate-500">
        Jobs that exhausted every retry attempt. Investigate the reason, then requeue for another attempt
        cycle or leave as-is once resolved.
      </p>
      {error && <ErrorBanner message={error} />}

      <Card>
        {isLoading && <LoadingSpinner />}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-slate-500">
              <th className="py-2">Job Type</th>
              <th>Reason</th>
              <th>Attempts</th>
              <th>Enqueued</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data?.deadLetterEntries.map((entry) => (
              <tr key={entry.id} className="border-b last:border-0">
                <td className="py-2">{entry.job.type}</td>
                <td className="max-w-md truncate text-red-700" title={entry.reason}>
                  {entry.reason}
                </td>
                <td>
                  {entry.job.attemptCount}/{entry.job.maxAttempts}
                </td>
                <td className="text-slate-500">{new Date(entry.enqueuedAt).toLocaleString()}</td>
                <td className="text-right">
                  <Button onClick={() => void handleRequeue(entry.job.id)}>Requeue</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.deadLetterEntries.length === 0 && (
          <p className="py-4 text-sm text-slate-500">Nothing in the Dead Letter Queue right now.</p>
        )}
      </Card>
    </div>
  );
}
