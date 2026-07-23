/// <reference types="vite/client" />

import type { WorkspaceData } from "../shared/types";

declare global {
  interface Window {
    quickTodoDesktop?: {
      toggleWidget: () => Promise<boolean>;
      showMainWindow: () => Promise<void>;
      applyWidgetPreferences: (preferences: {
        alwaysOnTop?: boolean;
        mouseThrough?: boolean;
        opacity?: number;
      }) => Promise<void>;
      loadWorkspace: () => WorkspaceData | null;
      saveWorkspace: (workspace: WorkspaceData) => { ok: true } | { ok: false; error: string };
      onWorkspaceChanged: (onChange: () => void) => () => void;
    };
  }
}
