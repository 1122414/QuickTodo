import { app, BrowserWindow, globalShortcut, ipcMain, Menu, screen } from "electron";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let isQuitting = false;
const hasSingleInstanceLock = app.requestSingleInstanceLock();
const enableWidgetClicksAccelerator = "CommandOrControl+Shift+M";

interface WidgetPreferencesPayload {
  alwaysOnTop?: boolean;
  mouseThrough?: boolean;
}

interface WorkspacePayload {
  version: 1;
  tasks: unknown[];
  projects: unknown[];
  tags: unknown[];
  preferences: Record<string, unknown>;
}

type WorkspaceSaveResult = { ok: true } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isWorkspacePayload(value: unknown): value is WorkspacePayload {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.tasks) || !Array.isArray(value.projects) || !Array.isArray(value.tags) || !isRecord(value.preferences)) {
    return false;
  }
  const validTasks = value.tasks.every((task) => isRecord(task)
    && typeof task.id === "string"
    && typeof task.title === "string"
    && typeof task.note === "string"
    && isStringOrNull(task.projectId)
    && Array.isArray(task.tagIds)
    && task.tagIds.every((tagId) => typeof tagId === "string")
    && isStringOrNull(task.dueDate)
    && isStringOrNull(task.reminderAt)
    && (task.status === "open" || task.status === "completed")
    && typeof task.isPinned === "boolean"
    && typeof task.order === "number"
    && typeof task.createdAt === "string"
    && typeof task.updatedAt === "string"
    && isStringOrNull(task.completedAt));
  const validProjects = value.projects.every((project) => isRecord(project)
    && typeof project.id === "string"
    && typeof project.name === "string"
    && typeof project.color === "string"
    && typeof project.description === "string"
    && typeof project.archived === "boolean"
    && typeof project.createdAt === "string");
  const validTags = value.tags.every((tag) => isRecord(tag)
    && typeof tag.id === "string"
    && typeof tag.name === "string"
    && typeof tag.color === "string");
  return validTasks && validProjects && validTags;
}

function workspacePaths(): { workspace: string; backup: string; temporary: string } {
  const workspace = path.join(app.getPath("userData"), "quicktodo-workspace.json");
  return { workspace, backup: `${workspace}.backup`, temporary: `${workspace}.temporary` };
}

function readWorkspaceFile(filePath: string): WorkspacePayload | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    return isWorkspacePayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function loadPersistedWorkspace(): WorkspacePayload | null {
  const { workspace, backup } = workspacePaths();
  return readWorkspaceFile(workspace) ?? readWorkspaceFile(backup);
}

function savePersistedWorkspace(value: unknown): WorkspaceSaveResult {
  if (!isWorkspacePayload(value)) {
    return { ok: false, error: "QuickTodo could not save this change because the workspace data is invalid." };
  }

  const { workspace, backup, temporary } = workspacePaths();
  try {
    mkdirSync(path.dirname(workspace), { recursive: true });
    writeFileSync(temporary, JSON.stringify(value), "utf8");
    if (existsSync(workspace)) {
      copyFileSync(workspace, backup);
    }
    renameSync(temporary, workspace);
    return { ok: true };
  } catch {
    return { ok: false, error: "QuickTodo could not save this change locally. Your existing data is unchanged." };
  }
}

function announceWorkspaceChange(sourceWebContentsId: number): void {
  BrowserWindow.getAllWindows().forEach((window) => {
    if (!window.isDestroyed() && window.webContents.id !== sourceWebContentsId) {
      window.webContents.send("workspace:changed");
    }
  });
}

function getPreloadPath(): string {
  return path.join(__dirname, "preload.js");
}

function loadRendererWindow(target: BrowserWindow, widget = false): void {
  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) {
    const url = widget ? `${developmentUrl}?widget=1` : developmentUrl;
    void target.loadURL(url);
    return;
  }

  void target.loadFile(path.join(__dirname, "../dist/index.html"), {
    query: widget ? { widget: "1" } : undefined
  });
}

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1260,
    height: 820,
    minWidth: 920,
    minHeight: 620,
    backgroundColor: "#030a13",
    title: "QuickTodo",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  loadRendererWindow(window);
  window.on("closed", () => {
    mainWindow = null;
  });
  return window;
}

function createWidgetWindow(): BrowserWindow {
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const window = new BrowserWindow({
    width: 370,
    height: 460,
    minWidth: 290,
    minHeight: 250,
    x: x + width - 400,
    y: y + height - 500,
    transparent: true,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  window.setAlwaysOnTop(true, "floating");
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  loadRendererWindow(window, true);
  window.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      window.hide();
    }
  });
  window.on("closed", () => {
    widgetWindow = null;
  });
  return window;
}

function toggleWidgetWindow(): boolean {
  if (!widgetWindow || widgetWindow.isDestroyed()) {
    widgetWindow = createWidgetWindow();
    return true;
  }

  if (widgetWindow.isVisible()) {
    widgetWindow.hide();
    return false;
  }

  widgetWindow.showInactive();
  return true;
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
  mainWindow.show();
  mainWindow.focus();
}

function applyWidgetPreferences(payload: WidgetPreferencesPayload): void {
  if (!widgetWindow || widgetWindow.isDestroyed()) {
    return;
  }
  if (typeof payload.alwaysOnTop === "boolean") {
    widgetWindow.setAlwaysOnTop(payload.alwaysOnTop, "floating");
  }
  if (typeof payload.mouseThrough === "boolean") {
    widgetWindow.setIgnoreMouseEvents(payload.mouseThrough, { forward: true });
  }
}

function enableWidgetClicks(): void {
  const workspace = loadPersistedWorkspace();
  if (workspace) {
    const result = savePersistedWorkspace({
      ...workspace,
      preferences: { ...workspace.preferences, mouseThrough: false }
    });
    if (result.ok) {
      announceWorkspaceChange(-1);
    }
  }
  applyWidgetPreferences({ mouseThrough: false });
}

function createApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "QuickTodo",
      submenu: [
        { label: "Show main window", click: showMainWindow },
        { label: "Show or hide widget", click: toggleWidgetWindow },
        { label: "Enable widget clicks", accelerator: enableWidgetClicksAccelerator, click: enableWidgetClicks },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    {
      label: "Edit",
      submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }]
    },
    {
      label: "View",
      submenu: [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers(): void {
  ipcMain.handle("widget:toggle", () => toggleWidgetWindow());
  ipcMain.handle("window:show-main", () => showMainWindow());
  ipcMain.handle("widget:apply-preferences", (_event, payload: WidgetPreferencesPayload) => {
    applyWidgetPreferences(payload ?? {});
  });
  ipcMain.on("workspace:load", (event) => {
    event.returnValue = loadPersistedWorkspace();
  });
  ipcMain.on("workspace:save", (event, workspace: unknown) => {
    const result = savePersistedWorkspace(workspace);
    event.returnValue = result;
    if (result.ok) {
      announceWorkspaceChange(event.sender.id);
    }
  });
}

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    createApplicationMenu();
    registerIpcHandlers();
    mainWindow = createMainWindow();
    mainWindow.webContents.once("did-finish-load", () => {
      if (!widgetWindow || widgetWindow.isDestroyed()) {
        widgetWindow = createWidgetWindow();
      }
    });

    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      toggleWidgetWindow();
    });

    globalShortcut.register(enableWidgetClicksAccelerator, () => {
      enableWidgetClicks();
    });

    app.on("activate", () => {
      showMainWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });
}
