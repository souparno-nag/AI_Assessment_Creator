import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssignmentForm } from "@/components/AssignmentForm";
import { ApiError, createAssignment } from "@/lib/api";
import { FILE_SIZE_ERROR, FILE_TYPE_ERROR, MAX_FILE_SIZE } from "@/lib/assignment-form";
import { toISODate } from "@/lib/date";
import { useAssessmentStore } from "@/store/assessment-store";

const navigation = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  usePathname: () => "/assignments/new"
}));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  createAssignment: vi.fn()
}));

const createMock = vi.mocked(createAssignment);

const nextWeek = () => {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return toISODate(date);
};

const typeRows = () => screen.getAllByRole("combobox", { name: /question type/i });
const addTypeButton = () => screen.getByRole("button", { name: /add question type/i });
const nextButton = () => screen.getByRole("button", { name: /^next/i });
const fileInput = () => screen.getByLabelText(/upload reference material/i);
const totals = () => ({
  questions: screen.getByTestId("total-questions").textContent,
  marks: screen.getByTestId("total-marks").textContent
});

function renderForm(options?: Parameters<typeof userEvent.setup>[0]) {
  const user = userEvent.setup(options);
  render(<AssignmentForm />);
  return user;
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Subject"), "Science");
  await user.type(screen.getByLabelText("Class"), "Grade 8");
  fireEvent.change(screen.getByLabelText("Due Date"), { target: { value: nextWeek() } });
}

beforeEach(() => {
  navigation.push.mockReset();
  useAssessmentStore.setState({ assignments: [], current: null });
});

describe("AssignmentForm", () => {
  it("adds rows with the next unused type and removes them", async () => {
    const user = renderForm();

    expect(typeRows()).toHaveLength(1);
    expect(screen.getByRole("button", { name: /remove multiple choice questions/i })).toBeDisabled();

    await user.click(addTypeButton());
    expect(typeRows()).toHaveLength(2);
    expect(typeRows()[1]).toHaveValue("Short Questions");
    // A type already used in another row cannot be picked again.
    expect(within(typeRows()[1]).getByRole("option", { name: "Multiple Choice Questions" })).toBeDisabled();

    await user.click(addTypeButton());
    await user.click(addTypeButton());
    expect(typeRows().map((select) => (select as HTMLSelectElement).value)).toEqual([
      "Multiple Choice Questions",
      "Short Questions",
      "Diagram/Graph-Based Questions",
      "Numerical Problems"
    ]);
    expect(addTypeButton()).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /remove short questions/i }));
    expect(typeRows()).toHaveLength(3);
    expect(addTypeButton()).toBeEnabled();

    await user.click(addTypeButton());
    expect(typeRows()[3]).toHaveValue("Short Questions");
  });

  it("clamps the steppers to their limits", async () => {
    const user = renderForm();
    const marks = screen.getByLabelText("Marks per question for Multiple Choice Questions");
    const decreaseMarks = screen.getByRole("button", {
      name: "Decrease Marks per question for Multiple Choice Questions"
    });
    const increaseMarks = screen.getByRole("button", {
      name: "Increase Marks per question for Multiple Choice Questions"
    });

    expect(marks).toHaveValue(1);
    expect(decreaseMarks).toBeDisabled();

    for (let i = 0; i < 25; i += 1) {
      if ((increaseMarks as HTMLButtonElement).disabled) break;
      await user.click(increaseMarks);
    }
    expect(marks).toHaveValue(20);
    expect(increaseMarks).toBeDisabled();

    const count = screen.getByLabelText("Number of questions for Multiple Choice Questions");
    await user.clear(count);
    await user.type(count, "70");
    await user.click(
      screen.getByRole("button", { name: "Decrease Number of questions for Multiple Choice Questions" })
    );
    expect(count).toHaveValue(50);
    expect(
      screen.getByRole("button", { name: "Increase Number of questions for Multiple Choice Questions" })
    ).toBeDisabled();
  });

  it("shows an inline error for a typed value out of range or not whole", async () => {
    const user = renderForm();
    const count = screen.getByLabelText("Number of questions for Multiple Choice Questions");

    await user.clear(count);
    await user.type(count, "2.5");
    await user.tab();

    expect(await screen.findByText("Number of questions must be a whole number")).toBeInTheDocument();

    await user.clear(count);
    await user.type(count, "0");
    expect(await screen.findByText("At least 1 question")).toBeInTheDocument();
  });

  it("updates the totals live", async () => {
    const user = renderForm();
    expect(totals()).toEqual({ questions: "5", marks: "5" });

    await user.click(
      screen.getByRole("button", { name: "Increase Number of questions for Multiple Choice Questions" })
    );
    expect(totals()).toEqual({ questions: "6", marks: "6" });

    await user.click(
      screen.getByRole("button", { name: "Increase Marks per question for Multiple Choice Questions" })
    );
    expect(totals()).toEqual({ questions: "6", marks: "12" });

    await user.click(addTypeButton());
    expect(totals()).toEqual({ questions: "7", marks: "13" });

    const shortCount = screen.getByLabelText("Number of questions for Short Questions");
    await user.clear(shortCount);
    await user.type(shortCount, "4");
    expect(totals()).toEqual({ questions: "10", marks: "16" });
  });

  it("rejects a file over 10MB", async () => {
    const user = renderForm();
    const big = new File(["%PDF"], "big.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: MAX_FILE_SIZE + 1 });

    await user.upload(fileInput(), big);

    expect(await screen.findByText(FILE_SIZE_ERROR)).toBeInTheDocument();
    expect(screen.queryByText("big.pdf")).not.toBeInTheDocument();
  });

  it("rejects a file of the wrong type", async () => {
    const user = renderForm({ applyAccept: false });

    await user.upload(fileInput(), new File(["png"], "photo.png", { type: "image/png" }));

    expect(await screen.findByText(FILE_TYPE_ERROR)).toBeInTheDocument();
    expect(screen.queryByText("photo.png")).not.toBeInTheDocument();
  });

  it("previews an accepted text file and can remove it", async () => {
    const user = renderForm();
    const notes = new File(["Chapter 1\nElectricity\nOhm's law\nCircuits"], "notes.txt", {
      type: "text/plain"
    });

    await user.upload(fileInput(), notes);

    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    expect(await screen.findByLabelText("File preview")).toHaveTextContent(
      "Chapter 1 Electricity Ohm's law"
    );
    expect(screen.getByLabelText("File preview")).not.toHaveTextContent("Circuits");

    await user.click(screen.getByRole("button", { name: "Remove notes.txt" }));
    expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();
  });

  it("shows validation errors and does not submit an incomplete form", async () => {
    const user = renderForm();

    await user.click(nextButton());

    expect(await screen.findByText("Subject is required")).toBeInTheDocument();
    expect(screen.getByText("Class is required")).toBeInTheDocument();
    expect(screen.getByText("Due date is required")).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("disables the form and shows a spinner while submitting", async () => {
    let resolveCreate: (value: { assignmentId: string; jobId: string }) => void = () => {};
    createMock.mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
    const user = renderForm();
    await fillRequiredFields(user);

    await user.click(nextButton());

    await waitFor(() => expect(nextButton()).toBeDisabled());
    expect(screen.getByTestId("submit-spinner")).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toBeDisabled();

    await user.click(nextButton());
    expect(createMock).toHaveBeenCalledTimes(1);

    resolveCreate({ assignmentId: "abc123", jobId: "job-1" });
    await waitFor(() => expect(navigation.push).toHaveBeenCalledTimes(1));
  });

  it("submits, stores the assignment and redirects to its status page", async () => {
    createMock.mockResolvedValue({ assignmentId: "abc123", jobId: "job-1" });
    const user = renderForm();
    await fillRequiredFields(user);
    await user.click(addTypeButton());
    await user.type(screen.getByLabelText(/additional information/i), "Two hour paper");
    await user.upload(fileInput(), new File(["Ohm's law"], "notes.txt", { type: "text/plain" }));
    await screen.findByText("notes.txt");

    await user.click(nextButton());

    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/assignments/abc123/status"));
    expect(createMock).toHaveBeenCalledTimes(1);

    const body = createMock.mock.calls[0][0];
    expect(body.get("subject")).toBe("Science");
    expect(body.get("class")).toBe("Grade 8");
    expect(body.get("dueDate")).toBe(nextWeek());
    expect(body.get("additionalInstructions")).toBe("Two hour paper");
    expect((body.get("file") as File).name).toBe("notes.txt");
    expect(JSON.parse(body.get("questionTypes") as string)).toEqual([
      { type: "Multiple Choice Questions", count: 5, marksPer: 1 },
      { type: "Short Questions", count: 1, marksPer: 1 }
    ]);

    expect(useAssessmentStore.getState().assignments[0]).toMatchObject({
      id: "abc123",
      title: "Science Grade 8 Assignment",
      dueDate: nextWeek(),
      status: "pending"
    });
  });

  it("shows server validation errors on the matching fields", async () => {
    createMock.mockRejectedValue(
      new ApiError(400, "Invalid assignment payload", [
        { path: ["subject"], message: "Subject rejected by the server" },
        { path: ["questionTypes", 0, "count"], message: "Count rejected by the server" }
      ])
    );
    const user = renderForm();
    await fillRequiredFields(user);

    await user.click(nextButton());

    expect(await screen.findByText("Subject rejected by the server")).toBeInTheDocument();
    expect(screen.getByText("Count rejected by the server")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/some fields need attention/i);
    expect(navigation.push).not.toHaveBeenCalled();
    expect(nextButton()).toBeEnabled();
  });

  it("shows a form-level error on a server failure and keeps the input", async () => {
    createMock.mockRejectedValue(new ApiError(500, "Internal server error"));
    const user = renderForm();
    await fillRequiredFields(user);

    await user.click(nextButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByLabelText("Subject")).toHaveValue("Science");
    expect(nextButton()).toBeEnabled();
  });

  it("shows a network error when the API is unreachable", async () => {
    createMock.mockRejectedValue(new ApiError(0, "offline"));
    const user = renderForm();
    await fillRequiredFields(user);

    await user.click(nextButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach the server/i);
  });
});
