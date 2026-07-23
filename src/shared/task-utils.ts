import type { Project, Tag, Task } from "./types";

export interface ParsedQuickAdd {
  title: string;
  tagNames: string[];
  dueDate: string | null;
}

export function localDateKey(value = new Date()): string {
  const local = new Date(value);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
}

export function dateKeyForOffset(baseDate: Date, days: number): string {
  const target = new Date(baseDate);
  target.setDate(target.getDate() + days);
  return localDateKey(target);
}

export function parseQuickAdd(input: string, baseDate = new Date()): ParsedQuickAdd {
  const tagNames = Array.from(
    new Set(
      [...input.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)].map((match) => match[2])
    )
  );
  let title = input.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, " ").trim();
  let dueDate: string | null = null;

  const normalized = title.toLowerCase();
  if (/\btoday\b|今天/u.test(normalized)) {
    dueDate = localDateKey(baseDate);
    title = title.replace(/\btoday\b|今天/iu, "").trim();
  } else if (/\btomorrow\b|明天/u.test(normalized)) {
    dueDate = dateKeyForOffset(baseDate, 1);
    title = title.replace(/\btomorrow\b|明天/iu, "").trim();
  } else {
    const dateMatch = title.match(/\b(\d{4}-\d{2}-\d{2})\b/u);
    if (dateMatch) {
      dueDate = dateMatch[1];
      title = title.replace(dateMatch[0], "").trim();
    }
  }

  return {
    title: title.replace(/\s{2,}/g, " ").trim(),
    tagNames,
    dueDate
  };
}

export function isTaskDueToday(task: Task, today = localDateKey()): boolean {
  return task.dueDate === today;
}

export function isTaskOverdue(task: Task, today = localDateKey()): boolean {
  return task.status === "open" && Boolean(task.dueDate && task.dueDate < today);
}

export function taskMatchesSearch(
  task: Task,
  query: string,
  projects: Project[],
  tags: Tag[]
): boolean {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) {
    return true;
  }

  const project = projects.find((item) => item.id === task.projectId)?.name ?? "";
  const taskTags = task.tagIds
    .map((tagId) => tags.find((item) => item.id === tagId)?.name ?? "")
    .join(" ");
  return [task.title, task.note, project, taskTags]
    .join(" ")
    .toLocaleLowerCase()
    .includes(normalized);
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((left, right) => {
    if (left.status !== right.status) {
      return left.status === "open" ? -1 : 1;
    }
    if (left.isPinned !== right.isPinned) {
      return left.isPinned ? -1 : 1;
    }
    const leftDue = left.dueDate ?? "9999-12-31";
    const rightDue = right.dueDate ?? "9999-12-31";
    if (leftDue !== rightDue) {
      return leftDue.localeCompare(rightDue);
    }
    if (left.order !== right.order) {
      return left.order - right.order;
    }
    return left.createdAt.localeCompare(right.createdAt);
  });
}

export function formatDueDate(value: string | null, today = localDateKey()): string {
  if (!value) {
    return "No date";
  }
  if (value === today) {
    return "Today";
  }
  if (value === dateKeyForOffset(new Date(`${today}T12:00:00`), 1)) {
    return "Tomorrow";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
  }).format(new Date(`${value}T12:00:00`));
}
