import type { ReactNode } from "react";
import { OrganizationLayoutClient } from "./layout-client";

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <OrganizationLayoutClient params={resolvedParams}>{children}</OrganizationLayoutClient>;
}
