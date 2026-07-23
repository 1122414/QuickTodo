export type TaskStatus = "open" | "completed";

export type ThemeId = "paper" | "midnight" | "botanical" | "skadi" | "custom";

export type TextSize = "small" | "medium" | "large";

export interface Project {
  id: string;
  name: string;
  color: string;
  description: string;
  archived: boolean;
  createdAt: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Task {
  id: string;
  title: string;
  note: string;
  projectId: string | null;
  tagIds: string[];
  dueDate: string | null;
  reminderAt: string | null;
  status: TaskStatus;
  isPinned: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface CustomBackground {
  type: "color" | "image";
  value: string;
}

export interface Preferences {
  theme: ThemeId;
  customBackground: CustomBackground | null;
  mainOpacity: number;
  widgetOpacity: number;
  textSize: TextSize;
  alwaysOnTop: boolean;
  mouseThrough: boolean;
  showCompleted: boolean;
}

export interface WorkspaceData {
  version: 1;
  tasks: Task[];
  projects: Project[];
  tags: Tag[];
  preferences: Preferences;
}

export type MainView =
  | { kind: "today" }
  | { kind: "inbox" }
  | { kind: "all" }
  | { kind: "project"; projectId: string }
  | { kind: "tag"; tagId: string }
  | { kind: "search" };

export const PROJECT_COLORS = [
  "#3977eb",
  "#679a4d",
  "#dd9a2f",
  "#8a6bd1",
  "#d5687e",
  "#4f9f9c"
] as const;

export const TAG_COLORS = [
  "#477fe4",
  "#6a9d53",
  "#c9872f",
  "#8b72c9",
  "#d96f7d",
  "#4e9d98"
] as const;
