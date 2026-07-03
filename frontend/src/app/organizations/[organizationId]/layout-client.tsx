"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "", label: "Overview" },
  { href: "/projects", label: "Projects & Queues" },
  { href: "/workers", label: "Workers" },
  { href: "/dead-letter-jobs", label: "Dead Letter Queue" },
];

export function OrganizationLayoutClient({
  children,
  params,
}: {
  children: ReactNode;
  params: { organizationId: string };
}): JSX.Element {
  const pathname = usePathname();
  const base = `/organizations/${params.organizationId}`;

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r border-slate-200 bg-white p-4">
        <Link href="/organizations" className="mb-6 block text-sm text-slate-500 hover:text-slate-700">
          ← All organizations
        </Link>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const href = `${base}${item.href}`;
            const active = pathname === href;
            return (
              <Link
                key={item.href}
                href={href}
                className={`block rounded-md px-3 py-2 text-sm ${
                  active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
