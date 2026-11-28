import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BriefForm } from "@/components/brief/BriefForm";
import { NewPaper } from "@/components/brief/NewPaper";
import { ApiError, createAssignment } from "@/lib/api";
import { FILE_SIZE_ERROR, FILE_TYPE_ERROR, MAX_FILE_SIZE } from "@/lib/assignment-form";
import { useAssessmentStore } from "@/store/assessment-store";
import { daysFromToday, makeSummary } from "@/test/factories";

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

const kindSelects = () => screen.getAllByRole("combobox", { name: /kind of question/i });
const addButton = () => screen.getByRole("button", { name: /add another kind of question|all four kinds/i });
const generateButton = () => screen.getByRole("button", { name: /generate paper/i });
const fileInput = () => screen.getByLabelText(/attach notes \(pdf/i);
const totals = () => ({
  questions: screen.getByTestId("total-questions").textContent,
  marks: screen.getByTestId("total-marks").textContent
});

function renderForm(options?: Parameters<typeof userEvent.setup>[0]) {
  const user = userEvent.setup(options);
  render(<BriefForm />);
  return user;
}

async function fillBrief(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Subject"), "Science");
  await user.type(screen.getByLabelText("Class"), "Grade 8");
  fireEvent.change(screen.getByLabelText("Due date"), { target: { value: daysFromToday(7) } });
}

beforeEach(() => {
  navigation.push.mockReset();
  useAssessmentStore.setState({ assignments: [], notifications: [], current: null });
});

describe("BriefForm", () => {
  it("adds sections with the next unused kind and removes them", async () => {
    const user = renderForm();

    expect(kindSelects()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Remove multiple-choice questions" })).toBeDisabled();

    await user.click(addButton());
    expect(kindSelects()).toHaveLength(2);
    expect(kindSelects()[1]).toHaveValue("Short Questions");
    // A kind already used in another section cannot be picked again (the new row has 1 question).
    expect(within(kindSelects()[1]).getByRole("option", { name: "multiple-choice question" })).toBeDisabled();

    await user.click(addButton());
    await user.click(addButton());
    expect(kindSelects().map((select) => (select as HTMLSelectElement).value)).toEqual([
      "Multiple Choice Questions",
      "Short Questions",
      "Diagram/Graph-Based Questions",
      "Numerical Problems"
    ]);
    expect(addButton()).toBeDisabled();
    expect(addButton()).toHaveTextContent("All four kinds of question are in");

    await user.click(screen.getByRole("button", { name: "Remove short-answer questions" }));
    expect(kindSelects()).toHaveLength(3);
    expect(addButton()).toBeEnabled();
  });

  it("clamps the steppers to their limits", async () => {
    const user = renderForm();
    const marks = screen.getByLabelText("marks for each multiple-choice question");
    const fewerMarks = screen.getByRole("button", { name: "Decrease marks for each multiple-choice question" });
    const moreMarks = screen.getByRole("button", { name: "Increase marks for each multiple-choice question" });

    expect(marks).toHaveValue(1);
    expect(fewerMarks).toBeDisabled();

    for (let i = 0; i < 25 && !(moreMarks as HTMLButtonElement).disabled; i += 1) {
      await user.click(moreMarks);
    }
    expect(marks).toHaveValue(20);
    expect(moreMarks).toBeDisabled();

    const count = screen.getByLabelText("number of multiple-choice questions");
    await user.clear(count);
    await user.type(count, "70");
    await user.click(screen.getByRole("button", { name: "Decrease number of multiple-choice questions" }));
    expect(count).toHaveValue(50);
    expect(screen.getByRole("button", { name: "Increase number of multiple-choice questions" })).toBeDisabled();
  });

  it("shows an error for a typed number that isn't whole or is out of range", async () => {
    const user = renderForm();
    const count = screen.getByLabelText("number of multiple-choice questions");

    await user.clear(count);
    await user.type(count, "2.5");
    await user.tab();
    expect(await screen.findByText("Use a whole number of questions from 1 to 50")).toBeInTheDocument();

    await user.clear(count);
    await user.type(count, "4");
    await waitFor(() => expect(screen.queryByText("Use a whole number of questions from 1 to 50")).not.toBeInTheDocument());
  });

  it("updates the totals live, with singular and plural words", async () => {
    const user = renderForm();
    expect(totals()).toEqual({ questions: "5", marks: "5" });

    await user.click(screen.getByRole("button", { name: "Increase number of multiple-choice questions" }));
    expect(totals()).toEqual({ questions: "6", marks: "6" });

    await user.click(screen.getByRole("button", { name: "Increase marks for each multiple-choice question" }));
    expect(totals()).toEqual({ questions: "6", marks: "12" });

    await user.click(addButton());
    expect(totals()).toEqual({ questions: "7", marks: "13" });
    expect(screen.getByText(/short-answer question$/)).toBeInTheDocument();
  });

  it("rejects a file over 10 MB", async () => {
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

  it("previews an attached text file and removes it", async () => {
    const user = renderForm();
    const notes = new File(["Chapter 12\nElectricity\nOhm's law\nCircuits"], "notes.txt", { type: "text/plain" });

    await user.upload(fileInput(), notes);

    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    expect(await screen.findByLabelText("First lines of the file")).toHaveTextContent("Chapter 12 Electricity Ohm's law");
    expect(screen.getByRole("button", { name: "Replace notes" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove notes.txt" }));
    expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();
  });

  it("lists what's missing in the brief and does not submit", async () => {
    const user = renderForm();

    await user.click(generateButton());

    expect(await screen.findByText("Add a subject. Add the class. Pick a due date.")).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toHaveAttribute("aria-invalid", "true");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("locks the form and shows a spinner while sending", async () => {
    let resolveCreate: (value: { assignmentId: string; jobId: string }) => void = () => {};
    createMock.mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
    const user = renderForm();
    await fillBrief(user);

    await user.click(generateButton());

    await waitFor(() => expect(generateButton()).toBeDisabled());
    expect(screen.getByTestId("submit-spinner")).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toBeDisabled();

    await user.click(generateButton());
    expect(createMock).toHaveBeenCalledTimes(1);

    resolveCreate({ assignmentId: "abc123", jobId: "job-1" });
    await waitFor(() => expect(navigation.push).toHaveBeenCalledTimes(1));
  });

  it("sends the brief, stores it and opens its progress page", async () => {
    createMock.mockResolvedValue({ assignmentId: "abc123", jobId: "job-1" });
    const user = renderForm();
    await fillBrief(user);
    await user.type(screen.getByLabelText("Topic or chapter (optional)"), "Electricity");
    await user.click(addButton());
    await user.type(screen.getByLabelText("Anything else Prashna should know?"), "Two hour paper");
    await user.upload(fileInput(), new File(["Ohm's law"], "notes.txt", { type: "text/plain" }));
    await screen.findByText("notes.txt");

    await user.click(generateButton());

    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/assignments/abc123/status"));
    const body = createMock.mock.calls[0][0];
    expect(body.get("title")).toBe("Electricity");
    expect(body.get("subject")).toBe("Science");
    expect(body.get("class")).toBe("Grade 8");
    expect(body.get("dueDate")).toBe(daysFromToday(7));
    expect(body.get("additionalInstructions")).toBe("Two hour paper");
    expect((body.get("file") as File).name).toBe("notes.txt");
    expect(JSON.parse(body.get("questionTypes") as string)).toEqual([
      { type: "Multiple Choice Questions", count: 5, marksPer: 1 },
      { type: "Short Questions", count: 1, marksPer: 1 }
    ]);

    expect(useAssessmentStore.getState().assignments[0]).toMatchObject({
      id: "abc123",
      title: "Electricity",
      topic: "Electricity",
      dueDate: daysFromToday(7),
      status: "pending",
      instructions: "Two hour paper",
      fileName: "notes.txt",
      questionTypes: [
        { type: "Multiple Choice Questions", count: 5, marksPer: 1 },
        { type: "Short Questions", count: 1, marksPer: 1 }
      ]
    });
  });

  it("shows server validation errors where they belong", async () => {
    createMock.mockRejectedValue(
      new ApiError(400, "Invalid assignment payload", [
        { path: ["subject"], message: "Subject rejected by the server" },
        { path: ["questionTypes", 0, "count"], message: "Count rejected by the server" }
      ])
    );
    const user = renderForm();
    await fillBrief(user);

    await user.click(generateButton());

    expect(await screen.findByText("Subject rejected by the server.")).toBeInTheDocument();
    expect(screen.getByText("Count rejected by the server")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/need fixing/i);
    expect(navigation.push).not.toHaveBeenCalled();
    expect(generateButton()).toBeEnabled();
  });

  it("keeps the brief and explains a server or network failure", async () => {
    createMock.mockRejectedValueOnce(new ApiError(500, "Internal server error"));
    const user = renderForm();
    await fillBrief(user);

    await user.click(generateButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't take the brief/i);
    expect(screen.getByLabelText("Subject")).toHaveValue("Science");

    createMock.mockRejectedValueOnce(new ApiError(0, "offline"));
    await user.click(generateButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/could not reach the server/i));
  });
});

describe("NewPaper", () => {
  it("prefills the form from a stored brief", async () => {
    useAssessmentStore.setState({
      assignments: [
        makeSummary({ id: "a1", fileName: "notes.pdf", dueDate: daysFromToday(-1), instructions: "One hour" })
      ]
    });
    await useAssessmentStore.persist.rehydrate();

    render(<NewPaper fromId="a1" />);

    expect(screen.getByRole("heading", { name: /based on electricity and circuits/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toHaveValue("Science");
    expect(screen.getByLabelText("Topic or chapter (optional)")).toHaveValue("Electricity and circuits");
    expect(screen.getByLabelText("Due date")).toHaveValue("");
    expect(screen.getByText("The old due date has passed, so pick a new one.")).toBeInTheDocument();
    expect(screen.getByText(/attach them again/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Anything else Prashna should know?")).toHaveValue("One hour");
    expect(kindSelects()).toHaveLength(2);
  });

  it("starts empty when the brief isn't in this browser", async () => {
    await useAssessmentStore.persist.rehydrate();
    render(<NewPaper fromId="unknown" />);

    expect(screen.getByRole("heading", { name: "Tell Prashna what to write." })).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toHaveValue("");
  });
});
