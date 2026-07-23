import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("quickTodoDesktop", {
  toggleWidget: (): Promise<boolean> => ipcRenderer.invoke("widget:toggle"),
  showMainWindow: (): Promise<void> => ipcRenderer.invoke("window:show-main"),
  applyWidgetPreferences: (preferences: {
    alwaysOnTop?: boolean;
    mouseThrough?: boolean;
    opacity?: number;
  }): Promise<void> => ipcRenderer.invoke("widget:apply-preferences", preferences)
});
