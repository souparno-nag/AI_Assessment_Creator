import type { Metadata } from "next";
import { PapersView } from "@/components/papers/PapersView";

export const metadata: Metadata = { title: "Papers" };

export default function PapersPage() {
  return <PapersView />;
}
