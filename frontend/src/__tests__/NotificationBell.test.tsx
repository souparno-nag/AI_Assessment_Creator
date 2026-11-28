import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { useAssessmentStore } from "@/store/assessment-store";

vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);

async function renderBell() {
  useAssessmentStore.setState({
    assignments: [],
    current: null,
    notifications: [
      { id: "a:completed", assignmentId: "a", kind: "completed", title: "Light", at: new Date().toISOString(), unread: true },
      { id: "b:failed", assignmentId: "b", kind: "failed", title: "Fractions", at: new Date().toISOString(), unread: true }
    ]
  });
  await useAssessmentStore.persist.rehydrate();
  const user = userEvent.setup();
  render(<NotificationBell />);
  return user;
}

describe("NotificationBell", () => {
  it("shows the unread count and lists outcomes that link to the paper", async () => {
    const user = await renderBell();

    await user.click(screen.getByRole("button", { name: "Notifications, 2 new" }));
    const panel = screen.getByRole("dialog", { name: "Notifications" });

    expect(within(panel).getByRole("link", { name: /Light is ready/ })).toHaveAttribute("href", "/assignments/a");
    expect(within(panel).getByRole("link", { name: /Fractions couldn't be written/ })).toHaveAttribute(
      "href",
      "/assignments/b/status"
    );
    expect(within(panel).getAllByText("Just now")).toHaveLength(2);
  });

  it("marks one as read when opened, and all with the button", async () => {
    const user = await renderBell();

    await user.click(screen.getByRole("button", { name: "Notifications, 2 new" }));
    await user.click(screen.getByRole("link", { name: /Light is ready/ }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications, 1 new" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Notifications, 1 new" }));
    await user.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("says when there is nothing yet and closes on an outside click", async () => {
    useAssessmentStore.setState({ notifications: [] });
    await useAssessmentStore.persist.rehydrate();
    const user = userEvent.setup();
    render(
      <>
        <NotificationBell />
        <p>Elsewhere</p>
      </>
    );

    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText(/Nothing yet/)).toBeInTheDocument();

    await user.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
