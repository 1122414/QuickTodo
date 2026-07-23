# QuickTodo

QuickTodo is a local-first, cross-platform desktop todo app built around a small floating sticky-note widget. It deliberately keeps projects lightweight: a task can live in an inbox or belong to one project, while tags and dates stay available across every view.

## Included in this first version

- Native Electron shell for macOS and Windows, including a frameless, transparent, resizable desktop widget.
- Global shortcut: `CommandOrControl+Shift+Space` shows or hides the widget.
- Local task storage shared by the main window and widget.
- Inbox, Today, all tasks, lightweight projects, cross-project tag views, and full-text search.
- Quick add parsing for `#tags`, `today` / `tomorrow`, `今天` / `明天`, and `YYYY-MM-DD` dates.
- Task details with Markdown editing and GFM preview, project, tags, due date, reminder value, pinning, completion, and deletion.
- Paper, midnight, botanical, custom-color, and local-image backgrounds; widget opacity, text size, always-on-top, mouse-through, and completed-task preferences.

## Run locally

```bash
npm install
npm run dev
```

The main window and widget launch together. On a normal Electron installation, the widget is visible immediately and can be dragged or resized like a desktop note.

## Quality checks

```bash
npm run lint
npm test
npm run build
```

## Package installers

```bash
npm run package
```

The Electron Builder configuration creates a macOS DMG target and a Windows NSIS target. Packaging Windows installers from macOS may require the usual Windows packaging toolchain (for example, Wine) in the build environment.

## Data and privacy

Workspace data is stored in the app's local browser storage. Custom background images are kept locally and limited to 1.5 MB to avoid exceeding local storage capacity. No account, network service, or cloud synchronization is included in this version.
