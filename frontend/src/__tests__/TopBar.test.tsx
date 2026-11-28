import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TopBar } from "@/components/shell/TopBar";

vi.mock("next/navigation", () => ({ usePathname: () => "/assignments" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);

describe("TopBar", () => {
  it("shows the signed-in teacher next to the bell, without a menu", () => {
    render(<TopBar />);

    const user = screen.getByRole("img", { name: "Signed in as John Doe" });
    expect(user).toHaveTextContent("JD");
    expect(user).toHaveTextContent("John Doe");
    // The name shows from `sm` up; the initials always.
    expect(screen.getByText("John Doe")).toHaveClass("hidden", "sm:inline");
    expect(screen.getByRole("button", { name: "Notifications" }).closest("div.ml-auto")).toContainElement(user);
    expect(user.querySelector("button, a")).toBeNull();
  });

  it("keeps the New paper link's name while phones show only \"New\"", () => {
    render(<TopBar />);

    const link = screen.getByRole("link", { name: "New paper" });
    expect(link).toHaveAttribute("href", "/assignments/new");
    expect(link.querySelector("span > span")).toHaveClass("sr-only", "sm:not-sr-only");
  });
});
