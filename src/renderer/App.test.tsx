import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEY, createEmptyWorkspace, loadWorkspace } from "../shared/storage";
import { App } from "./App";

describe("QuickTodo main experience", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
    delete window.quickTodoDesktop;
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

  it("groups widget tasks under their project labels", () => {
    const workspace = createEmptyWorkspace();
    workspace.projects.push({
      id: "project_smartrun",
      name: "SmartRun",
      description: "",
      color: "#3977eb",
      archived: false,
      createdAt: "2026-07-23T00:00:00.000Z"
    });
    workspace.tasks.push(
      {
        id: "task_project",
        title: "Ship project task",
        note: "",
        projectId: "project_smartrun",
        tagIds: [],
        dueDate: null,
        reminderAt: null,
        status: "open",
        isPinned: true,
        order: 0,
        createdAt: "2026-07-23T00:00:00.000Z",
        updatedAt: "2026-07-23T00:00:00.000Z",
        completedAt: null
      },
      {
        id: "task_inbox",
        title: "Ship inbox task",
        note: "",
        projectId: null,
        tagIds: [],
        dueDate: null,
        reminderAt: null,
        status: "open",
        isPinned: true,
        order: 1,
        createdAt: "2026-07-23T00:00:00.000Z",
        updatedAt: "2026-07-23T00:00:00.000Z",
        completedAt: null
      }
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    window.history.replaceState({}, "", "/?widget=1");

    render(<App />);

    expect(screen.getByLabelText("SmartRun tasks")).toHaveTextContent("Ship project task");
    expect(screen.getByLabelText("Inbox tasks")).toHaveTextContent("Ship inbox task");
  });

  it("adds a widget task to the selected project", () => {
    const workspace = createEmptyWorkspace();
    workspace.projects.push({
      id: "project_smartrun",
      name: "SmartRun",
      description: "",
      color: "#3977eb",
      archived: false,
      createdAt: "2026-07-23T00:00:00.000Z"
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    window.history.replaceState({}, "", "/?widget=1");

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Choose project, currently Inbox" }));
    expect(screen.getByRole("listbox", { name: "Add task to project" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "SmartRun" }));
    fireEvent.change(screen.getByLabelText("Quick add a task"), {
      target: { value: "Review training plan" }
    });
    fireEvent.submit(screen.getByLabelText("Quick add a task").closest("form")!);

    expect(loadWorkspace().tasks[0]).toMatchObject({
      title: "Review training plan",
      projectId: "project_smartrun"
    });
    expect(screen.getByLabelText("SmartRun tasks")).toHaveTextContent("Review training plan");
  });

  it("applies the Skadi theme from appearance settings", () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText("Appearance and widget settings"));
    fireEvent.click(screen.getByRole("button", { name: /浊心斯卡蒂/ }));

    expect(document.querySelector(".app-shell")).toHaveClass("theme-skadi");
    expect(loadWorkspace().preferences.theme).toBe("skadi");
  });

  it("allows both transparency controls to reach zero", () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText("Appearance and widget settings"));
    fireEvent.change(screen.getByRole("slider", { name: "Main panel opacity" }), { target: { value: "0" } });
    fireEvent.change(screen.getByRole("slider", { name: "Widget background opacity" }), { target: { value: "0" } });

    expect(loadWorkspace().preferences.mainOpacity).toBe(0);
    expect(loadWorkspace().preferences.widgetOpacity).toBe(0);
    expect(document.querySelector(".app-shell")).toHaveStyle("--main-frame-opacity: 0");
    expect(document.querySelector(".app-shell")).toHaveClass("is-main-background-clear");
  });

  it("scales the main blur continuously with panel opacity", () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText("Appearance and widget settings"));
    fireEvent.change(screen.getByRole("slider", { name: "Main panel opacity" }), { target: { value: "1" } });

    const appShell = document.querySelector(".app-shell");
    expect(appShell).toHaveStyle("--main-frame-opacity: 0.01");
    expect(appShell).toHaveStyle("--main-backdrop-blur: 0.14px");
    expect(appShell).not.toHaveClass("is-main-background-clear");
  });

  it("uses clear background mode for a zero-opacity widget", () => {
    const workspace = createEmptyWorkspace();
    workspace.preferences.widgetOpacity = 0;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    window.history.replaceState({}, "", "/?widget=1");

    render(<App />);

    expect(document.querySelector(".widget-shell")).toHaveClass("is-widget-background-clear");
  });

  it("shows a recovery shortcut when mouse through is enabled", () => {
    const workspace = createEmptyWorkspace();
    workspace.preferences.mouseThrough = true;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));

    render(<App />);
    fireEvent.click(screen.getByLabelText("Appearance and widget settings"));

    expect(screen.getByText("Widget clicks pass through. Press ⌘⇧M to restore them.")).toBeInTheDocument();
  });
});
