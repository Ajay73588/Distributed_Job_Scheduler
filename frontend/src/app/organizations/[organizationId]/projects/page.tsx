import { ProjectsClient } from "./projects-client";

export default async function ProjectsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <ProjectsClient params={resolvedParams} />;
}
