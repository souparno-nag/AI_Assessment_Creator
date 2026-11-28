import type { Metadata } from "next";
import { NewPaper } from "@/components/brief/NewPaper";

export const metadata: Metadata = { title: "New paper" };

export default async function NewPaperPage({
  searchParams
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  return <NewPaper fromId={typeof from === "string" ? from : undefined} />;
}
