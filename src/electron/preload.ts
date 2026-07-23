import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("quickTodoDesktop", {
  toggleWidget: (): Promise<boolean> => ipcRenderer.invoke("widget:toggle"),
  showMainWindow: (): Promise<void> => ipcRenderer.invoke("window:show-main"),
  applyWidgetPreferences: (preferences: {
    alwaysOnTop?: boolean;
    mouseThrough?: boolean;
    opacity?: number;
  }): Promise<void> => ipcRenderer.invoke("widget:apply-preferences", preferences),
  loadWorkspace: (): unknown => ipcRenderer.sendSync("workspace:load"),
  saveWorkspace: (workspace: unknown): unknown => ipcRenderer.sendSync("workspace:save", workspace),
  onWorkspaceChanged: (onChange: () => void): (() => void) => {
    const listener = () => onChange();
    ipcRenderer.on("workspace:changed", listener);
    return () => ipcRenderer.removeListener("workspace:changed", listener);
  }
});
