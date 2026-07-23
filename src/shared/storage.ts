import type { Preferences, WorkspaceData } from "./types";

export const STORAGE_KEY = "quicktodo.workspace.v1";
const CHANNEL_NAME = "quicktodo.workspace";

export const defaultPreferences: Preferences = {
  theme: "paper",
  customBackground: null,
  mainOpacity: 68,
  widgetOpacity: 92,
  textSize: "medium",
  alwaysOnTop: true,
  mouseThrough: false,
  showCompleted: false
};

export function createEmptyWorkspace(): WorkspaceData {
  return {
    version: 1,
    tasks: [],
    projects: [],
    tags: [],
    preferences: { ...defaultPreferences }
  };
}

function isWorkspaceData(value: unknown): value is WorkspaceData {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<WorkspaceData>;
  return (
    candidate.version === 1 &&
    Array.isArray(candidate.tasks) &&
    Array.isArray(candidate.projects) &&
    Array.isArray(candidate.tags) &&
    Boolean(candidate.preferences)
  );
}

function normalizeWorkspace(workspace: WorkspaceData): WorkspaceData {
  return {
    ...workspace,
    preferences: { ...defaultPreferences, ...workspace.preferences }
  };
}

function loadLegacyWorkspace(storage: Storage): WorkspaceData {
  try {
    const serialized = storage.getItem(STORAGE_KEY);
    if (!serialized) {
      return createEmptyWorkspace();
    }
    const parsed: unknown = JSON.parse(serialized);
    if (!isWorkspaceData(parsed)) {
      return createEmptyWorkspace();
    }
    return normalizeWorkspace(parsed);
  } catch {
    return createEmptyWorkspace();
  }
}

export function loadWorkspace(storage: Storage = window.localStorage): WorkspaceData {
  const desktop = window.quickTodoDesktop;
  if (!desktop) {
    return loadLegacyWorkspace(storage);
  }

  const persistedWorkspace = desktop.loadWorkspace();
  if (isWorkspaceData(persistedWorkspace)) {
    return normalizeWorkspace(persistedWorkspace);
  }

  const legacyWorkspace = loadLegacyWorkspace(storage);
  desktop.saveWorkspace(legacyWorkspace);
  return legacyWorkspace;
}

export function saveWorkspace(
  workspace: WorkspaceData,
  storage: Storage = window.localStorage
): { ok: true } | { ok: false; error: string } {
  const desktop = window.quickTodoDesktop;
  if (desktop) {
    return desktop.saveWorkspace(workspace);
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "QuickTodo could not save this change locally. Try using a smaller background image."
    };
  }
}

export function announceWorkspaceChange(): void {
  if (window.quickTodoDesktop) {
    return;
  }
  if (typeof BroadcastChannel === "undefined") {
    return;
  }
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage({ type: "workspace-changed" });
  channel.close();
}

export function subscribeToWorkspaceChanges(onChange: () => void): () => void {
  const desktop = window.quickTodoDesktop;
  if (desktop) {
    return desktop.onWorkspaceChanged(onChange);
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);

  if (typeof BroadcastChannel === "undefined") {
    return () => window.removeEventListener("storage", onStorage);
  }

  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = () => onChange();
  return () => {
    window.removeEventListener("storage", onStorage);
    channel.close();
  };
}

export function createId(prefix: string): string {
  const randomPart =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${randomPart}`;
}
