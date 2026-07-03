import { JobExplorerClient } from "./jobs-client";

export default async function JobExplorerPage({
  params,
}: {
  params: Promise<{ organizationId: string; projectId: string; queueId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <JobExplorerClient params={resolvedParams} />;
}
