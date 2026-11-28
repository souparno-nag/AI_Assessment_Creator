import type { Metadata } from "next";
import { RunView } from "@/components/run/RunView";

export const metadata: Metadata = { title: "Progress" };

export default async function ProgressPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RunView assignmentId={id} />;
}
