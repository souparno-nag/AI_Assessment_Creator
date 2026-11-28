import type { Metadata } from "next";
import { AssignmentStatusView } from "@/components/assignments/AssignmentStatusView";

export const metadata: Metadata = { title: "Generating" };

export default async function AssignmentStatusPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AssignmentStatusView assignmentId={id} />;
}
