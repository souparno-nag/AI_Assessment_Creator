import type { Metadata } from "next";
import { AssignmentForm } from "@/components/AssignmentForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { StepProgress } from "@/components/ui/StepProgress";

export const metadata: Metadata = { title: "Create Assignment" };

export default function NewAssignmentPage() {
  return (
    <div>
      <PageHeader
        title="Create Assignment"
        subtitle="Set up a new assignment for your students"
        backHref="/assignments"
      />
      <div className="mx-auto mt-5 w-full max-w-[808px] lg:mt-10">
        <StepProgress current={1} />
        <div className="mt-6 lg:mt-10">
          <AssignmentForm />
        </div>
      </div>
    </div>
  );
}
