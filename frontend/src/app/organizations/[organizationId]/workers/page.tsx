import { WorkersClient } from "./workers-client";

export default async function WorkersPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <WorkersClient params={resolvedParams} />;
}
