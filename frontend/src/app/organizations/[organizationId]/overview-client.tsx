"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, ErrorBanner, LoadingSpinner } from "@/components/ui";
import { metricsApi } from "@/lib/api";
import { ApiError } from "@/lib/api-client";

const STATUS_COLORS: Record<string, string> = {
  QUEUED: "#3b82f6",
  SCHEDULED: "#6366f1",
  CLAIMED: "#f59e0b",
  RUNNING: "#f59e0b",
  COMPLETED: "#22c55e",
  FAILED: "#f97316",
  RETRYING: "#f97316",
  DEAD_LETTER: "#ef4444",
  CANCELLED: "#94a3b8",
};

export function OrganizationOverviewClient({
  params,
}: {
  params: { organizationId: string };
}): JSX.Element {
  const { data, isLoading, error } = useQuery({
    queryKey: ["metrics", params.organizationId],
    queryFn: () => metricsApi.overview(params.organizationId),
    refetchInterval: 15_000, // dashboard auto-refreshes - metrics are meant to feel live
  });

  if (isLoading) return <LoadingSpinner />;
  if (error) {
    return <ErrorBanner message={error instanceof ApiError ? error.message : "Failed to load metrics"} />;
  }
  if (!data) return <></>;

  const statusData = Object.entries(data.jobStatusCounts).map(([status, count]) => ({ status, count }));
  const queueDepthData = data.queueDepths.map((q) => ({ name: q.queueName, depth: q.depth }));

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Overview</h1>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <SummaryStat label="Total Workers" value={data.workerHealth.total} />
        <SummaryStat label="Busy Workers" value={data.workerHealth.busy} />
        <SummaryStat
          label={`Throughput (${data.throughput.windowMinutes}m)`}
          value={`${data.throughput.succeeded} ✓ / ${data.throughput.failed} ✗`}
        />
        <SummaryStat
          label="Dead Letter Queue"
          value={data.deadLetterDepth}
          highlight={data.deadLetterDepth > 0}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Jobs by Status">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={statusData} dataKey="count" nameKey="status" innerRadius={50} outerRadius={90}>
                {statusData.map((entry) => (
                  <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? "#94a3b8"} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Queue Depth">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={queueDepthData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="depth" fill="#3b6ff2" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}): JSX.Element {
  return (
    <div
      className={`rounded-lg border p-4 ${highlight ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}
    >
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${highlight ? "text-red-700" : "text-slate-900"}`}>
        {value}
      </div>
    </div>
  );
}
