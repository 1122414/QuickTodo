import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORAGE_KEY,
  createEmptyWorkspace,
  defaultPreferences,
  loadWorkspace,
  saveWorkspace
} from "./storage";

describe("workspace storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete window.quickTodoDesktop;
  });

  it("returns an empty, usable workspace on first launch", () => {
    expect(loadWorkspace()).toEqual(createEmptyWorkspace());
  });

  it("persists the workspace and applies missing preference defaults", () => {
    const workspace = createEmptyWorkspace();
    workspace.tasks.push({
      id: "task_1",
      title: "First task",
      note: "",
      projectId: null,
      tagIds: [],
      dueDate: null,
      reminderAt: null,
      status: "open",
      isPinned: false,
      order: 0,
      createdAt: "2026-07-23T00:00:00.000Z",
      updatedAt: "2026-07-23T00:00:00.000Z",
      completedAt: null
    });
    expect(saveWorkspace(workspace)).toEqual({ ok: true });
    expect(loadWorkspace().tasks[0]?.title).toBe("First task");

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...workspace, preferences: { theme: "midnight" } })
    );
    expect(loadWorkspace().preferences).toEqual({ ...defaultPreferences, theme: "midnight" });
  });

  it("recovers safely from invalid stored values", () => {
    window.localStorage.setItem(STORAGE_KEY, "not valid json");
    expect(loadWorkspace()).toEqual(createEmptyWorkspace());
  });

  it("migrates legacy browser storage to the desktop data store", () => {
    const workspace = createEmptyWorkspace();
    workspace.tasks.push({
      id: "task_legacy",
      title: "Keep this task",
      note: "",
      projectId: null,
      tagIds: [],
      dueDate: null,
      reminderAt: null,
      status: "open",
      isPinned: false,
      order: 0,
      createdAt: "2026-07-23T00:00:00.000Z",
      updatedAt: "2026-07-23T00:00:00.000Z",
      completedAt: null
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    const saveWorkspaceToDesktop = vi.fn(() => ({ ok: true } as const));
    window.quickTodoDesktop = {
      toggleWidget: async () => true,
      showMainWindow: async () => undefined,
      applyWidgetPreferences: async () => undefined,
      loadWorkspace: () => null,
      saveWorkspace: saveWorkspaceToDesktop,
      onWorkspaceChanged: () => () => undefined
    };

    expect(loadWorkspace().tasks[0]?.title).toBe("Keep this task");
    expect(saveWorkspaceToDesktop).toHaveBeenCalledWith(workspace);
  });
});
