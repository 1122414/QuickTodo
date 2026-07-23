import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";

describe("QuickTodo main experience", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("creates a tagged task from quick add and shows its date", () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText("Quick add a task"), {
      target: { value: "Write onboarding #launch tomorrow" }
    });
    fireEvent.submit(screen.getByLabelText("Quick add a task").closest("form")!);

    fireEvent.click(screen.getByRole("button", { name: /Inbox/ }));
    expect(screen.getByRole("heading", { name: "Write onboarding" })).toBeInTheDocument();
    expect(screen.getByText("#launch")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow")).toBeInTheDocument();
  });

  it("filters tasks through the global search", () => {
    render(<App />);
    const quickAdd = screen.getByLabelText("Quick add a task");
    fireEvent.change(quickAdd, { target: { value: "Reply to landlord #personal" } });
    fireEvent.submit(quickAdd.closest("form")!);
    fireEvent.change(quickAdd, { target: { value: "Design desk widget #work" } });
    fireEvent.submit(quickAdd.closest("form")!);

    fireEvent.change(screen.getByLabelText("Search tasks"), { target: { value: "landlord" } });
    expect(screen.getByRole("heading", { name: "Reply to landlord" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Design desk widget" })).not.toBeInTheDocument();
  });
});
