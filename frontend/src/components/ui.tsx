import type { ReactNode } from "react";

export function Card({ title, children }: { title?: string; children: ReactNode }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      {title && (
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      )}
      {children}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
}): JSX.Element {
  const styles = {
    primary: "bg-brand-600 text-white hover:bg-brand-700",
    secondary: "bg-slate-100 text-slate-700 hover:bg-slate-200",
    danger: "bg-red-600 text-white hover:bg-red-700",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 ${styles[variant]}`}
    >
      {children}
    </button>
  );
}

const STATUS_COLORS: Record<string, string> = {
  QUEUED: "bg-blue-100 text-blue-700",
  SCHEDULED: "bg-indigo-100 text-indigo-700",
  CLAIMED: "bg-amber-100 text-amber-700",
  RUNNING: "bg-amber-100 text-amber-700",
  COMPLETED: "bg-green-100 text-green-700",
  FAILED: "bg-orange-100 text-orange-700",
  RETRYING: "bg-orange-100 text-orange-700",
  DEAD_LETTER: "bg-red-100 text-red-700",
  CANCELLED: "bg-slate-200 text-slate-600",
  ACTIVE: "bg-green-100 text-green-700",
  PAUSED: "bg-slate-200 text-slate-600",
  IDLE: "bg-blue-100 text-blue-700",
  BUSY: "bg-amber-100 text-amber-700",
  DRAINING: "bg-orange-100 text-orange-700",
  OFFLINE: "bg-slate-200 text-slate-600",
  SUCCESS: "bg-green-100 text-green-700",
  TIMEOUT: "bg-red-100 text-red-700",
};

export function StatusBadge({ status }: { status: string }): JSX.Element {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status] ?? "bg-slate-100 text-slate-600"}`}
    >
      {status}
    </span>
  );
}

export function LoadingSpinner(): JSX.Element {
  return <div className="py-8 text-center text-sm text-slate-400">Loading…</div>;
}

export function ErrorBanner({ message }: { message: string }): JSX.Element {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </div>
  );
}
