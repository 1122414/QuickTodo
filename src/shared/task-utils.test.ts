import { describe, expect, it } from "vitest";
import {
  formatDueDate,
  isTaskOverdue,
  parseQuickAdd,
  sortTasks,
  taskMatchesSearch
} from "./task-utils";
import type { Project, Tag, Task } from "./types";

const baseTask: Task = {
  id: "task_1",
  title: "Design home screen",
  note: "Use a quiet paper texture",
  projectId: "project_1",
  tagIds: ["tag_1"],
  dueDate: "2026-07-24",
  reminderAt: null,
  status: "open",
  isPinned: false,
  order: 2,
  createdAt: "2026-07-20T10:00:00.000Z",
  updatedAt: "2026-07-20T10:00:00.000Z",
  completedAt: null
};

describe("parseQuickAdd", () => {
  it("extracts tags and a natural-language due date", () => {
    expect(parseQuickAdd("Review flow #design #urgent tomorrow", new Date("2026-07-23T12:00:00"))).toEqual({
      title: "Review flow",
      tagNames: ["design", "urgent"],
      dueDate: "2026-07-24"
    });
  });

  it("keeps an ISO date as the due date", () => {
    expect(parseQuickAdd("Ship beta #release 2026-08-01", new Date("2026-07-23T12:00:00"))).toEqual({
      title: "Ship beta",
      tagNames: ["release"],
      dueDate: "2026-08-01"
    });
  });

  it("understands Chinese quick-add date words", () => {
    expect(parseQuickAdd("整理发布清单 #工作 明天", new Date("2026-07-23T12:00:00"))).toEqual({
      title: "整理发布清单",
      tagNames: ["工作"],
      dueDate: "2026-07-24"
    });
  });
});

describe("task helpers", () => {
  const projects: Project[] = [{ id: "project_1", name: "QuickTodo launch", color: "#3977eb", description: "", archived: false, createdAt: "2026-07-01T00:00:00.000Z" }];
  const tags: Tag[] = [{ id: "tag_1", name: "design", color: "#3977eb" }];

  it("searches task title, note, project and tags", () => {
    expect(taskMatchesSearch(baseTask, "paper", projects, tags)).toBe(true);
    expect(taskMatchesSearch(baseTask, "launch", projects, tags)).toBe(true);
    expect(taskMatchesSearch(baseTask, "design", projects, tags)).toBe(true);
    expect(taskMatchesSearch(baseTask, "landlord", projects, tags)).toBe(false);
  });

  it("identifies overdue open tasks and formats dates", () => {
    expect(isTaskOverdue({ ...baseTask, dueDate: "2026-07-22" }, "2026-07-23")).toBe(true);
    expect(isTaskOverdue({ ...baseTask, status: "completed", dueDate: "2026-07-22" }, "2026-07-23")).toBe(false);
    expect(formatDueDate("2026-07-23", "2026-07-23")).toBe("Today");
    expect(formatDueDate("2026-07-24", "2026-07-23")).toBe("Tomorrow");
  });

  it("puts open pinned and dated work ahead of completed work", () => {
    const ordered = sortTasks([
      { ...baseTask, id: "completed", status: "completed", order: 0 },
      { ...baseTask, id: "pinned", isPinned: true, dueDate: null, order: 5 },
      { ...baseTask, id: "early", dueDate: "2026-07-23", order: 3 },
      { ...baseTask, id: "later", dueDate: "2026-07-28", order: 1 }
    ]);
    expect(ordered.map((task) => task.id)).toEqual(["pinned", "early", "later", "completed"]);
  });
});
