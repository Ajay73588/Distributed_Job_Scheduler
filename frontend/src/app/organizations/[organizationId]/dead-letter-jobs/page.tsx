import { DeadLetterQueueClient } from "./dlq-client";

export default async function DeadLetterQueuePage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}): Promise<JSX.Element> {
  const resolvedParams = await params;
  return <DeadLetterQueueClient params={resolvedParams} />;
}
