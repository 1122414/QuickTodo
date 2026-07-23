/// <reference types="vite/client" />

interface Window {
  quickTodoDesktop?: {
    toggleWidget: () => Promise<boolean>;
    showMainWindow: () => Promise<void>;
    applyWidgetPreferences: (preferences: {
      alwaysOnTop?: boolean;
      mouseThrough?: boolean;
      opacity?: number;
    }) => Promise<void>;
  };
}
