import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PapersView } from "@/components/papers/PapersView";
import { Toaster } from "@/components/shell/Toaster";
import { regenerateAssignment } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { useToastStore } from "@/store/toast-store";
import { makeSummary } from "@/test/factories";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation, usePathname: () => "/assignments" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  regenerateAssignment: vi.fn()
}));

const regenerateMock = vi.mocked(regenerateAssignment);

const papers = [
  makeSummary({ id: "p1", title: "Electricity and circuits", status: "completed" }),
  makeSummary({ id: "p2", title: "Fractions", subject: "Mathematics", class: "Grade 6", status: "processing" }),
  makeSummary({ id: "p3", title: "The French Revolution", subject: "History", class: "Grade 9", status: "failed" })
];

async function renderList(items = papers) {
  useAssessmentStore.setState({ assignments: items, notifications: [], current: null });
  await useAssessmentStore.persist.rehydrate();
  const user = userEvent.setup();
  render(
    <>
      <PapersView />
      <Toaster />
    </>
  );
  return user;
}

const rowTitles = () =>
  within(screen.getByRole("list", { name: "Papers" }))
    .getAllByRole("listitem")
    .map((item) => within(item).getAllByRole("link")[0].textContent);

beforeEach(() => {
  useToastStore.setState({ toast: null });
  navigation.push.mockReset();
  regenerateMock.mockReset();
});

describe("PapersView", () => {
  it("shows the empty state with a way to start", async () => {
    await renderList([]);

    expect(screen.getByRole("heading", { name: /no papers yet/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a paper" })).toHaveAttribute("href", "/assignments/new");
  });

  it("lists papers with the action that fits their status", async () => {
    await renderList();

    expect(rowTitles()).toEqual(["Electricity and circuits", "Fractions", "The French Revolution"]);
    expect(screen.getByRole("link", { name: "Open Electricity and circuits" })).toHaveAttribute("href", "/assignments/p1");
    expect(screen.getByRole("link", { name: "Progress of Fractions" })).toHaveAttribute("href", "/assignments/p2/status");
    expect(screen.getByRole("button", { name: "Try The French Revolution again" })).toBeInTheDocument();
    expect(screen.getByText(/Mathematics, Grade 6\. 15 questions, 20 marks\. Due/)).toBeInTheDocument();
  });

  it("tries a failed paper again on the same id and follows its progress", async () => {
    regenerateMock.mockResolvedValue({ assignmentId: "p3", jobId: "job-2" });
    const user = await renderList();

    await user.click(screen.getByRole("button", { name: "Try The French Revolution again" }));

    expect(regenerateMock).toHaveBeenCalledWith("p3");
    expect(navigation.push).toHaveBeenCalledWith("/assignments/p3/status");
    const state = useAssessmentStore.getState();
    expect(state.assignments).toHaveLength(3);
    expect(state.assignments.find((item) => item.id === "p3")).toMatchObject({ status: "pending", runId: "job-2" });
    // Back in flight, the row offers its progress instead.
    expect(screen.getByRole("link", { name: "Progress of The French Revolution" })).toHaveAttribute(
      "href",
      "/assignments/p3/status"
    );
  });

  it("searches and filters, and can reset both", async () => {
    const user = await renderList();

    await user.type(screen.getByRole("searchbox", { name: "Search papers" }), "history");
    expect(rowTitles()).toEqual(["The French Revolution"]);

    await user.clear(screen.getByRole("searchbox", { name: "Search papers" }));
    await user.click(screen.getByRole("button", { name: "Writing 1" }));
    expect(rowTitles()).toEqual(["Fractions"]);
    expect(screen.getByRole("button", { name: "Writing 1" })).toHaveAttribute("aria-pressed", "true");

    await user.type(screen.getByRole("searchbox", { name: "Search papers" }), "zzz");
    expect(screen.getByText("No papers match. Try another search or filter.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all papers" }));
    expect(rowTitles()).toHaveLength(3);
  });

  it("menu offers open and duplicate, and removes with undo", async () => {
    const user = await renderList();

    await user.click(screen.getByRole("button", { name: "More actions for Fractions" }));
    const menu = screen.getByRole("menu", { name: "Actions for Fractions" });
    expect(within(menu).getByRole("menuitem", { name: "Open" })).toHaveAttribute("href", "/assignments/p2/status");
    expect(within(menu).getByRole("menuitem", { name: "Duplicate as a new paper" })).toHaveAttribute(
      "href",
      "/assignments/new?from=p2"
    );
    // The first item takes focus, and arrow keys move through the menu.
    expect(within(menu).getByRole("menuitem", { name: "Open" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "Duplicate as a new paper" })).toHaveFocus();

    await user.click(within(menu).getByRole("menuitem", { name: "Remove from list" }));
    expect(rowTitles()).toEqual(["Electricity and circuits", "The French Revolution"]);
    expect(screen.getByRole("status")).toHaveTextContent("Removed Fractions.");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(rowTitles()).toEqual(["Electricity and circuits", "Fractions", "The French Revolution"]);
  });

  it("closes the menu with Escape and returns focus", async () => {
    const user = await renderList();
    const trigger = screen.getByRole("button", { name: "More actions for Fractions" });

    await user.click(trigger);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
