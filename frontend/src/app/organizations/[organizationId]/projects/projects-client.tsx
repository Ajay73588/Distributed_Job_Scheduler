"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorBanner, LoadingSpinner, StatusBadge } from "@/components/ui";
import { projectsApi, queuesApi } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { slugify } from "@/lib/slugify";

export function ProjectsClient({ params }: { params: { organizationId: string } }): JSX.Element {
  const { organizationId } = params;
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [queueName, setQueueName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: projectsData, isLoading: projectsLoading } = useQuery({
    queryKey: ["projects", organizationId],
    queryFn: () => projectsApi.list(organizationId),
  });

  const { data: queuesData, isLoading: queuesLoading } = useQuery({
    queryKey: ["queues", organizationId, selectedProjectId],
    queryFn: () => queuesApi.list(organizationId, selectedProjectId as string),
    enabled: Boolean(selectedProjectId),
  });

  async function handleCreateProject(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    try {
      await projectsApi.create(organizationId, { name: projectName, slug: slugify(projectName) });
      setProjectName("");
      await queryClient.invalidateQueries({ queryKey: ["projects", organizationId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create project");
    }
  }

  async function handleCreateQueue(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!selectedProjectId) return;
    setError(null);
    try {
      await queuesApi.create(organizationId, selectedProjectId, { name: queueName });
      setQueueName("");
      await queryClient.invalidateQueries({ queryKey: ["queues", organizationId, selectedProjectId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create queue");
    }
  }

  async function togglePause(queueId: string, currentState: "ACTIVE" | "PAUSED"): Promise<void> {
    if (!selectedProjectId) return;
    const action = currentState === "ACTIVE" ? queuesApi.pause : queuesApi.resume;
    await action(organizationId, selectedProjectId, queueId);
    await queryClient.invalidateQueries({ queryKey: ["queues", organizationId, selectedProjectId] });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Projects &amp; Queues</h1>
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Projects">
          <form onSubmit={handleCreateProject} className="mb-3 flex gap-2">
            <input
              required
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="New project name"
              className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
            />
            <Button type="submit">Add</Button>
          </form>
          {projectsLoading && <LoadingSpinner />}
          <ul className="space-y-1">
            {projectsData?.projects.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => setSelectedProjectId(p.id)}
                  className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                    selectedProjectId === p.id ? "bg-brand-50 text-brand-700" : "hover:bg-slate-100"
                  }`}
                >
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <div className="lg:col-span-2">
          {!selectedProjectId ? (
            <Card>
              <p className="text-sm text-slate-500">Select a project to manage its queues.</p>
            </Card>
          ) : (
            <Card title="Queues">
              <form onSubmit={handleCreateQueue} className="mb-3 flex gap-2">
                <input
                  required
                  value={queueName}
                  onChange={(e) => setQueueName(e.target.value)}
                  placeholder="New queue name"
                  className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
                />
                <Button type="submit">Add Queue</Button>
              </form>
              {queuesLoading && <LoadingSpinner />}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-slate-500">
                    <th className="py-2">Name</th>
                    <th>State</th>
                    <th>Priority</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {queuesData?.queues.map((q) => (
                    <tr key={q.id} className="border-b last:border-0">
                      <td className="py-2">
                        <Link
                          href={`/organizations/${organizationId}/projects/${selectedProjectId}/queues/${q.id}/jobs`}
                          className="text-brand-600 hover:underline"
                        >
                          {q.name}
                        </Link>
                      </td>
                      <td>
                        <StatusBadge status={q.state} />
                      </td>
                      <td>{q.priority}</td>
                      <td className="text-right">
                        <Button variant="secondary" onClick={() => void togglePause(q.id, q.state)}>
                          {q.state === "ACTIVE" ? "Pause" : "Resume"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {queuesData?.queues.length === 0 && (
                <p className="mt-2 text-sm text-slate-500">No queues yet in this project.</p>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
