"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, LoadingSpinner, StatusBadge } from "@/components/ui";
import { workersApi } from "@/lib/api";

function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}

export function WorkersClient({ params }: { params: { organizationId: string } }): JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ["workers", params.organizationId],
    queryFn: () => workersApi.list(params.organizationId),
    refetchInterval: 10_000,
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Workers</h1>
      <Card>
        {isLoading && <LoadingSpinner />}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-slate-500">
              <th className="py-2">Hostname</th>
              <th>Status</th>
              <th>Concurrency</th>
              <th>Queues</th>
              <th>Last Heartbeat</th>
            </tr>
          </thead>
          <tbody>
            {data?.workers.map((w) => (
              <tr key={w.id} className="border-b last:border-0">
                <td className="py-2">
                  {w.hostname} <span className="text-slate-400">#{w.processId}</span>
                </td>
                <td>
                  <StatusBadge status={w.status} />
                </td>
                <td>{w.concurrency}</td>
                <td className="text-slate-500">{w.queues.map((q) => q.name).join(", ") || "—"}</td>
                <td className="text-slate-500">{timeAgo(w.lastHeartbeatAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.workers.length === 0 && (
          <p className="py-4 text-sm text-slate-500">
            No workers have registered for this organization yet.
          </p>
        )}
      </Card>
    </div>
  );
}
