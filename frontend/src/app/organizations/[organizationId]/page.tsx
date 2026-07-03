import { OrganizationOverviewClient } from "./overview-client";

export default async function OrganizationOverviewPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <OrganizationOverviewClient params={resolvedParams} />;
}
