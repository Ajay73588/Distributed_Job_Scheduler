"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorBanner, LoadingSpinner } from "@/components/ui";
import { organizationsApi } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { slugify } from "@/lib/slugify";

export default function OrganizationsPage(): JSX.Element {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  const { data, isLoading } = useQuery({
    queryKey: ["organizations"],
    queryFn: () => organizationsApi.list(),
    enabled: Boolean(user),
  });

  async function handleCreate(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await organizationsApi.create({ name, slug: slugify(name) });
      setName("");
      await queryClient.invalidateQueries({ queryKey: ["organizations"] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create organization");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !user) return <LoadingSpinner />;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Your Organizations</h1>
        <Button variant="secondary" onClick={() => void logout()}>
          Sign out
        </Button>
      </div>

      <Card title="Create a new organization">
        <form onSubmit={handleCreate} className="flex items-end gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-sm text-slate-600">Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              placeholder="Acme Inc"
            />
          </div>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating…" : "Create"}
          </Button>
        </form>
        {error && (
          <div className="mt-2">
            <ErrorBanner message={error} />
          </div>
        )}
      </Card>

      <div className="mt-6 space-y-2">
        {isLoading && <LoadingSpinner />}
        {data?.organizations.map((org) => (
          <Link
            key={org.id}
            href={`/organizations/${org.id}`}
            className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
          >
            <div className="font-medium">{org.name}</div>
            <div className="text-sm text-slate-500">{org.slug}</div>
          </Link>
        ))}
        {data?.organizations.length === 0 && (
          <p className="text-sm text-slate-500">
            You&apos;re not a member of any organization yet - create one above.
          </p>
        )}
      </div>
    </div>
  );
}
