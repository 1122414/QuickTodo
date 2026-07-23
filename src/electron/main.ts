import { app, BrowserWindow, globalShortcut, ipcMain, Menu, screen } from "electron";
import path from "node:path";

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let isQuitting = false;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

interface WidgetPreferencesPayload {
  alwaysOnTop?: boolean;
  mouseThrough?: boolean;
  opacity?: number;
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
    backgroundColor: "#f5f1e9",
    title: "QuickTodo",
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
  if (typeof payload.opacity === "number") {
    widgetWindow.setOpacity(Math.max(0.45, Math.min(1, payload.opacity / 100)));
  }
}

function createApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "QuickTodo",
      submenu: [
        { label: "Show main window", click: showMainWindow },
        { label: "Show or hide widget", click: toggleWidgetWindow },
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
}

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    createApplicationMenu();
    mainWindow = createMainWindow();
    widgetWindow = createWidgetWindow();
    registerIpcHandlers();

    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      toggleWidgetWindow();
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
