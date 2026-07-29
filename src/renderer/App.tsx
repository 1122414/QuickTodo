import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  IconCheck,
  IconChevronDown,
  IconClock,
  IconCornerDownLeft,
  IconExternal,
  IconInbox,
  IconList,
  IconPin,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSparkle,
  IconWidget,
  IconX
} from "./icons";
import remarkGfm from "remark-gfm";
import {
  announceWorkspaceChange,
  createId,
  loadWorkspace,
  saveWorkspace,
  subscribeToWorkspaceChanges
} from "../shared/storage";
import {
  formatDueDate,
  isTaskDueToday,
  isTaskOverdue,
  localDateKey,
  parseQuickAdd,
  sortTasks,
  taskMatchesSearch
} from "../shared/task-utils";
import {
  PROJECT_COLORS,
  TAG_COLORS,
  type MainView,
  type Preferences,
  type Project,
  type Tag,
  type Task,
  type ThemeId,
  type WorkspaceData
} from "../shared/types";

const MAX_BACKGROUND_BYTES = 1_500_000;
const SUPPORTED_THEME_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function useWorkspace() {
  const [workspace, setWorkspace] = useState<WorkspaceData>(() => loadWorkspace());
  const [saveError, setSaveError] = useState<string | null>(null);

  const updateWorkspace = useCallback(
    (update: (current: WorkspaceData) => WorkspaceData) => {
      setWorkspace((current) => {
        const next = update(current);
        const result = saveWorkspace(next);
        if (!result.ok) {
          setSaveError(result.error);
          return current;
        }
        announceWorkspaceChange();
        return next;
      });
    },
    []
  );

  useEffect(() => {
    return subscribeToWorkspaceChanges(() => {
      setWorkspace(loadWorkspace());
    });
  }, []);

  useEffect(() => {
    void window.quickTodoDesktop?.applyWidgetPreferences({
      alwaysOnTop: workspace.preferences.alwaysOnTop,
      mouseThrough: workspace.preferences.mouseThrough
    });
  }, [workspace.preferences]);

  const clearSaveError = useCallback(() => setSaveError(null), []);

  return { workspace, updateWorkspace, saveError, clearSaveError };
}

function getAppStyle(preferences: Preferences): React.CSSProperties {
  const mainOpacity = preferences.mainOpacity / 100;
  const widgetOpacity = preferences.widgetOpacity / 100;
  const style = {
    "--main-frame-opacity": String(mainOpacity),
    "--main-backdrop-blur": `${preferences.mainOpacity * 0.14}px`,
    "--main-sidebar-blur": `${preferences.mainOpacity * 0.08}px`,
    "--main-skadi-overlay-strong-opacity": String(mainOpacity * 0.42),
    "--main-skadi-overlay-medium-opacity": String(mainOpacity * 0.2),
    "--main-skadi-overlay-light-opacity": String(mainOpacity * 0.02),
    "--main-skadi-sidebar-strong-opacity": String(mainOpacity * 0.74),
    "--main-skadi-sidebar-soft-opacity": String(mainOpacity * 0.56),
    "--main-skadi-glow-opacity": String(mainOpacity),
    "--widget-frame-opacity": String(widgetOpacity),
    "--widget-frame-opacity-percent": `${preferences.widgetOpacity}%`,
    "--widget-overlay-medium-opacity": String(widgetOpacity * 0.83),
    "--widget-overlay-light-opacity": String(widgetOpacity * 0.41)
  } as React.CSSProperties;
  if (!preferences.customBackground) {
    return style;
  }
  if (preferences.customBackground.type === "image") {
    return {
      ...style,
      "--custom-background-image": `url("${preferences.customBackground.value}")`
    } as React.CSSProperties;
  }
  return {
    ...style,
    "--custom-background-color": preferences.customBackground.value
  } as React.CSSProperties;
}

function isWidgetMode(): boolean {
  return new URLSearchParams(window.location.search).get("widget") === "1";
}

/** Escape-to-close + backdrop-click-to-close behavior shared by all modals. */
function useModalDismiss(onClose: () => void) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);
  return (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };
}

function mainViewTitle(view: MainView, workspace: WorkspaceData, query: string): string {
  if (view.kind === "today") return "Today";
  if (view.kind === "inbox") return "Inbox";
  if (view.kind === "all") return "All tasks";
  if (view.kind === "search") return query ? `Search: ${query}` : "Search";
  if (view.kind === "project") {
    return workspace.projects.find((project) => project.id === view.projectId)?.name ?? "Project";
  }
  return workspace.tags.find((tag) => tag.id === view.tagId)?.name ?? "Tag";
}

function mainViewDescription(view: MainView): string {
  if (view.kind === "today") return "Pinned, due today, and overdue tasks — just the useful bits.";
  if (view.kind === "inbox") return "Capture first. Sort it later.";
  if (view.kind === "all") return "Everything in your workspace.";
  if (view.kind === "search") return "Search task titles, notes, projects, and tags.";
  if (view.kind === "project") return "A lightweight home for the tasks behind one outcome.";
  return "A cross-project view for related work.";
}

function visibleTasksForView(
  workspace: WorkspaceData,
  view: MainView,
  query: string
): Task[] {
  const today = localDateKey();
  const matching = workspace.tasks.filter((task) => {
    if (view.kind === "search") {
      return taskMatchesSearch(task, query, workspace.projects, workspace.tags);
    }
    if (query && !taskMatchesSearch(task, query, workspace.projects, workspace.tags)) {
      return false;
    }
    if (view.kind === "today") {
      return task.isPinned || isTaskDueToday(task, today) || isTaskOverdue(task, today);
    }
    if (view.kind === "inbox") return task.projectId === null;
    if (view.kind === "project") return task.projectId === view.projectId;
    if (view.kind === "tag") return task.tagIds.includes(view.tagId);
    return true;
  });

  return sortTasks(matching);
}

function App(): React.JSX.Element {
  return isWidgetMode() ? <Widget /> : <MainApp />;
}

function MainApp(): React.JSX.Element {
  const { workspace, updateWorkspace, saveError, clearSaveError } = useWorkspace();
  const [view, setView] = useState<MainView>({ kind: "today" });
  const [query, setQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProjectComposerOpen, setIsProjectComposerOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && selectedTaskId) {
        setSelectedTaskId(null);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [selectedTaskId]);

  const tasks = useMemo(
    () => visibleTasksForView(workspace, view, query),
    [workspace, view, query]
  );
  const selectedTask = workspace.tasks.find((task) => task.id === selectedTaskId) ?? null;

  useEffect(() => {
    if (!saveError) return;
    const timer = window.setTimeout(clearSaveError, 4000);
    return () => window.clearTimeout(timer);
  }, [saveError, clearSaveError]);

  const updateTask = useCallback(
    (taskId: string, patch: Partial<Task>) => {
      updateWorkspace((current) => ({
        ...current,
        tasks: current.tasks.map((task) =>
          task.id === taskId
            ? { ...task, ...patch, updatedAt: new Date().toISOString() }
            : task
        )
      }));
    },
    [updateWorkspace]
  );

  const addTask = useCallback(
    (input: string, projectId: string | null = null) => {
      const parsed = parseQuickAdd(input);
      if (!parsed.title) return;
      const now = new Date().toISOString();
      const taskId = createId("task");
      updateWorkspace((current) => {
        const tags = [...current.tags];
        const tagIds = parsed.tagNames.map((tagName, index) => {
          const existing = tags.find(
            (tag) => tag.name.toLocaleLowerCase() === tagName.toLocaleLowerCase()
          );
          if (existing) return existing.id;
          const nextTag: Tag = {
            id: createId("tag"),
            name: tagName,
            color: TAG_COLORS[(tags.length + index) % TAG_COLORS.length]
          };
          tags.push(nextTag);
          return nextTag.id;
        });
        const task: Task = {
          id: taskId,
          title: parsed.title,
          note: "",
          projectId,
          tagIds,
          dueDate: parsed.dueDate,
          reminderAt: null,
          status: "open",
          isPinned: false,
          order: current.tasks.length,
          createdAt: now,
          updatedAt: now,
          completedAt: null
        };
        return { ...current, tags, tasks: [task, ...current.tasks] };
      });
      setSelectedTaskId(taskId);
    },
    [updateWorkspace]
  );

  const createProject = useCallback(
    (name: string, description: string) => {
      const normalized = name.trim();
      if (!normalized) return;
      const project: Project = {
        id: createId("project"),
        name: normalized,
        description: description.trim(),
        color: PROJECT_COLORS[workspace.projects.length % PROJECT_COLORS.length],
        archived: false,
        createdAt: new Date().toISOString()
      };
      updateWorkspace((current) => ({
        ...current,
        projects: [...current.projects, project]
      }));
      setView({ kind: "project", projectId: project.id });
      setIsProjectComposerOpen(false);
    },
    [updateWorkspace, workspace.projects.length]
  );

  const deleteTask = useCallback((taskId: string) => {
    setPendingDeleteId(taskId);
  }, []);

  const confirmDeleteTask = useCallback(() => {
    if (!pendingDeleteId) return;
    updateWorkspace((current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== pendingDeleteId)
    }));
    setPendingDeleteId(null);
    setSelectedTaskId(null);
  }, [pendingDeleteId, updateWorkspace]);

  const pendingDeleteTask = pendingDeleteId
    ? workspace.tasks.find((task) => task.id === pendingDeleteId) ?? null
    : null;

  const addTagToTask = useCallback(
    (task: Task, name: string) => {
      const normalized = name.trim().replace(/^#/, "");
      if (!normalized) return;
      updateWorkspace((current) => {
        const existing = current.tags.find(
          (tag) => tag.name.toLocaleLowerCase() === normalized.toLocaleLowerCase()
        );
        const tag =
          existing ??
          ({
            id: createId("tag"),
            name: normalized,
            color: TAG_COLORS[current.tags.length % TAG_COLORS.length]
          } satisfies Tag);
        return {
          ...current,
          tags: existing ? current.tags : [...current.tags, tag],
          tasks: current.tasks.map((item) =>
            item.id === task.id && !item.tagIds.includes(tag.id)
              ? { ...item, tagIds: [...item.tagIds, tag.id], updatedAt: new Date().toISOString() }
              : item
          )
        };
      });
    },
    [updateWorkspace]
  );

  const openView = (nextView: MainView) => {
    setView(nextView);
    setSelectedTaskId(null);
  };

  const rootClass = `app-shell theme-${workspace.preferences.theme}${navigator.userAgent.includes("Macintosh") ? " is-macos-titlebar" : ""}${workspace.preferences.mainOpacity === 0 ? " is-main-background-clear" : ""}`;
  return (
    <main className={rootClass} style={getAppStyle(workspace.preferences)}>
      <div className="macos-drag-region" aria-hidden="true" />
      <div className="app-background" aria-hidden="true" />
      <section className="application-frame">
        <header className="topbar">
          <button className="brand" type="button" onClick={() => openView({ kind: "today" })}>
            <span className="brand-mark"><IconCheck size={13} /></span>
            <span>QuickTodo</span>
          </button>
          <label className="search-box">
            <IconSearch />
            <input
              ref={searchRef}
              aria-label="Search tasks"
              value={query}
              onChange={(event) => {
                const nextQuery = event.target.value;
                setQuery(nextQuery);
                if (nextQuery) setView({ kind: "search" });
              }}
              placeholder="Search tasks, notes, tags…"
            />
            <kbd>/</kbd>
          </label>
          <div className="topbar-actions">
            <button
              className="icon-button"
              type="button"
              title="Show or hide desktop widget"
              aria-label="Show or hide desktop widget"
              onClick={() => void window.quickTodoDesktop?.toggleWidget()}
            >
              <IconWidget />
            </button>
            <button
              className="icon-button"
              type="button"
              title="Appearance and widget settings"
              aria-label="Appearance and widget settings"
              onClick={() => setIsSettingsOpen(true)}
            >
              <IconSettings />
            </button>
          </div>
        </header>

        <div className="workspace-layout">
          <aside className="sidebar">
            <nav aria-label="QuickTodo navigation">
              <SidebarButton
                active={view.kind === "today"}
                label="Today"
                icon={<IconClock />}
                count={workspace.tasks.filter((task) => task.status === "open" && (isTaskDueToday(task) || isTaskOverdue(task) || task.isPinned)).length}
                onClick={() => openView({ kind: "today" })}
              />
              <SidebarButton
                active={view.kind === "inbox"}
                label="Inbox"
                icon={<IconInbox />}
                count={workspace.tasks.filter((task) => task.projectId === null && task.status === "open").length}
                onClick={() => openView({ kind: "inbox" })}
              />
              <SidebarButton
                active={view.kind === "all"}
                label="All tasks"
                icon={<IconList />}
                onClick={() => openView({ kind: "all" })}
              />
            </nav>

            <div className="sidebar-section">
              <div className="sidebar-section-heading">
                <span>Projects</span>
                <button
                  className="plain-icon-button"
                  type="button"
                  aria-label="Create project"
                  title="Create project"
                  onClick={() => setIsProjectComposerOpen(true)}
                >
                  <IconPlus />
                </button>
              </div>
              <div className="sidebar-list">
                {workspace.projects.filter((project) => !project.archived).map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className={`sidebar-project ${view.kind === "project" && view.projectId === project.id ? "is-active" : ""}`}
                    onClick={() => openView({ kind: "project", projectId: project.id })}
                  >
                    <span className="color-dot" style={{ backgroundColor: project.color }} />
                    <span>{project.name}</span>
                  </button>
                ))}
                {workspace.projects.length === 0 && (
                  <button className="sidebar-empty-action" type="button" onClick={() => setIsProjectComposerOpen(true)}>
                    + Add your first project
                  </button>
                )}
              </div>
            </div>

            <div className="sidebar-section sidebar-tags">
              <div className="sidebar-section-heading"><span>Tags</span></div>
              <div className="sidebar-list">
                {workspace.tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className={`sidebar-project ${view.kind === "tag" && view.tagId === tag.id ? "is-active" : ""}`}
                    onClick={() => openView({ kind: "tag", tagId: tag.id })}
                  >
                    <span className="tag-outline" style={{ borderColor: tag.color }}>#</span>
                    <span>{tag.name}</span>
                  </button>
                ))}
                {workspace.tags.length === 0 && <p className="sidebar-hint">Use <code>#tags</code> in quick add.</p>}
              </div>
            </div>
          </aside>

          <section className="task-pane" aria-label="Tasks">
            <div className="pane-heading">
              <div>
                <p className="eyebrow">{view.kind === "project" ? "Project" : "Your desk"}</p>
                <h1>{mainViewTitle(view, workspace, query)}</h1>
                <p>{mainViewDescription(view)}</p>
              </div>
              {view.kind !== "inbox" && (
                <button className="soft-button" type="button" onClick={() => openView({ kind: "inbox" })}>
                  View inbox
                </button>
              )}
            </div>

            {view.kind === "project" && (() => {
              const project = workspace.projects.find((item) => item.id === view.projectId);
              return project?.description ? <p className="project-description">{project.description}</p> : null;
            })()}

            <QuickAdd
              key={`${view.kind}-${view.kind === "project" ? view.projectId : ""}`}
              onAdd={(input) => addTask(input, view.kind === "project" ? view.projectId : null)}
            />

            <TaskList
              tasks={tasks}
              workspace={workspace}
              view={view}
              query={query}
              selectedTaskId={selectedTaskId}
              showCompleted={workspace.preferences.showCompleted || view.kind === "search"}
              onToggleTask={(task) =>
                updateTask(task.id, {
                  status: task.status === "open" ? "completed" : "open",
                  completedAt: task.status === "open" ? new Date().toISOString() : null
                })
              }
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onTogglePinned={(task) => updateTask(task.id, { isPinned: !task.isPinned })}
            />
          </section>

          {selectedTask && (
            <TaskDetail
              task={selectedTask}
              workspace={workspace}
              onClose={() => setSelectedTaskId(null)}
              onUpdate={(patch) => updateTask(selectedTask.id, patch)}
              onDelete={() => deleteTask(selectedTask.id)}
              onAddTag={(name) => addTagToTask(selectedTask, name)}
              onRemoveTag={(tagId) =>
                updateTask(selectedTask.id, {
                  tagIds: selectedTask.tagIds.filter((item) => item !== tagId)
                })
              }
            />
          )}
        </div>
      </section>

      {isProjectComposerOpen && (
        <ProjectComposer
          onClose={() => setIsProjectComposerOpen(false)}
          onSave={createProject}
        />
      )}
      {isSettingsOpen && (
        <SettingsDialog
          preferences={workspace.preferences}
          onClose={() => setIsSettingsOpen(false)}
          onChange={(patch) =>
            updateWorkspace((current) => ({
              ...current,
              preferences: { ...current.preferences, ...patch }
            }))
          }
        />
      )}
      {pendingDeleteTask && (
        <ConfirmDialog
          title="Delete task?"
          message={`Delete “${pendingDeleteTask.title}”? This cannot be undone.`}
          confirmLabel="Delete task"
          onConfirm={confirmDeleteTask}
          onCancel={() => setPendingDeleteId(null)}
        />
      )}
      {saveError && (
        <div className="toast" role="alert">
          <span>{saveError}</span>
          <button type="button" onClick={clearSaveError} aria-label="Dismiss message"><IconX /></button>
        </div>
      )}
    </main>
  );
}

interface SidebarButtonProps {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  count?: number;
  onClick: () => void;
}

function SidebarButton({ active, label, icon, count, onClick }: SidebarButtonProps): React.JSX.Element {
  return (
    <button className={`sidebar-button ${active ? "is-active" : ""}`} type="button" onClick={onClick}>
      <span className="sidebar-icon" aria-hidden="true">{icon}</span>
      <span>{label}</span>
      {typeof count === "number" && count > 0 && <span className="sidebar-count">{count}</span>}
    </button>
  );
}

function QuickAdd({ onAdd }: { onAdd: (input: string) => void }): React.JSX.Element {
  const [value, setValue] = useState("");
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!value.trim()) return;
    onAdd(value);
    setValue("");
  };
  return (
    <form className="quick-add" onSubmit={submit}>
      <span aria-hidden="true"><IconPlus size={17} /></span>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Quick add a task — try #work tomorrow"
        aria-label="Quick add a task"
      />
      <button type="submit">Add</button>
    </form>
  );
}

interface TaskListProps {
  tasks: Task[];
  workspace: WorkspaceData;
  view: MainView;
  query: string;
  selectedTaskId: string | null;
  showCompleted: boolean;
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onTogglePinned: (task: Task) => void;
}

function TaskList({
  tasks,
  workspace,
  view,
  query,
  selectedTaskId,
  showCompleted,
  onToggleTask,
  onSelectTask,
  onTogglePinned
}: TaskListProps): React.JSX.Element {
  const openTasks = tasks.filter((task) => task.status === "open");
  const completedTasks = tasks.filter((task) => task.status === "completed");
  if (openTasks.length === 0 && (!showCompleted || completedTasks.length === 0)) {
    const emptyCopy =
      view.kind === "search"
        ? {
            heading: "No results found",
            body: query
              ? `Nothing matches “${query}”. Try a different search.`
              : "Type in the search box above to find tasks."
          }
        : view.kind === "project" || view.kind === "tag"
          ? {
              heading: "Nothing here yet",
              body: "Add a task above and it will show up in this view."
            }
          : null;
    return (
      <div className="empty-state">
        <span className="empty-state-mark"><IconSparkle /></span>
        {emptyCopy ? (
          <>
            <h2>{emptyCopy.heading}</h2>
            <p>{emptyCopy.body}</p>
          </>
        ) : (
          <>
            <h2>Your desk is clear</h2>
            <p>Add a task above. You can include <code>#tags</code>, <code>today</code>, or a date.</p>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="task-list">
      {openTasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          projects={workspace.projects}
          tags={workspace.tags}
          selected={task.id === selectedTaskId}
          onToggle={() => onToggleTask(task)}
          onSelect={() => onSelectTask(task)}
          onTogglePinned={() => onTogglePinned(task)}
        />
      ))}
      {showCompleted && completedTasks.length > 0 && (
        <div className="completed-group">
          <p>Completed</p>
          {completedTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              projects={workspace.projects}
              tags={workspace.tags}
              selected={task.id === selectedTaskId}
              onToggle={() => onToggleTask(task)}
              onSelect={() => onSelectTask(task)}
              onTogglePinned={() => onTogglePinned(task)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface TaskCardProps {
  task: Task;
  projects: Project[];
  tags: Tag[];
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onTogglePinned: () => void;
}

function TaskCard({ task, projects, tags, selected, onToggle, onSelect, onTogglePinned }: TaskCardProps): React.JSX.Element {
  const project = projects.find((item) => item.id === task.projectId);
  const taskTags = task.tagIds
    .map((tagId) => tags.find((tag) => tag.id === tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const overdue = isTaskOverdue(task);
  return (
    <article
      className={`task-card ${selected ? "is-selected" : ""} ${task.status === "completed" ? "is-completed" : ""}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <label className="task-checkbox" onClick={(event) => event.stopPropagation()}>
        <input type="checkbox" checked={task.status === "completed"} onChange={onToggle} aria-label={`Mark ${task.title} as ${task.status === "open" ? "completed" : "open"}`} />
        <span aria-hidden="true">✓</span>
      </label>
      <div className="task-card-body">
        <div className="task-card-title-row">
          <h3>{task.title}</h3>
        </div>
        <div className="task-meta">
          {project && <span className="project-pill"><i style={{ backgroundColor: project.color }} />{project.name}</span>}
          {taskTags.map((tag) => <span key={tag.id} className="tag-pill" style={{ color: tag.color, borderColor: `${tag.color}55` }}>#{tag.name}</span>)}
          {task.dueDate && <span className={`date-pill ${overdue ? "is-overdue" : ""}`}>{formatDueDate(task.dueDate)}</span>}
        </div>
      </div>
      <button
        className={`pin-button ${task.isPinned ? "is-pinned" : ""}`}
        type="button"
        title={task.isPinned ? "Unpin task" : "Pin task"}
        aria-label={task.isPinned ? "Unpin task" : "Pin task"}
        onClick={(event) => {
          event.stopPropagation();
          onTogglePinned();
        }}
      >
        <IconPin />
      </button>
    </article>
  );
}

interface TaskDetailProps {
  task: Task;
  workspace: WorkspaceData;
  onClose: () => void;
  onUpdate: (patch: Partial<Task>) => void;
  onDelete: () => void;
  onAddTag: (name: string) => void;
  onRemoveTag: (tagId: string) => void;
}

function TaskDetail({ task, workspace, onClose, onUpdate, onDelete, onAddTag, onRemoveTag }: TaskDetailProps): React.JSX.Element {
  const [note, setNote] = useState(task.note);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [tagValue, setTagValue] = useState("");

  useEffect(() => {
    setNote(task.note);
    setMode("write");
  }, [task.id, task.note]);

  const commitNote = () => {
    if (note !== task.note) onUpdate({ note });
  };

  const submitTag = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onAddTag(tagValue);
    setTagValue("");
  };

  return (
    <aside className="detail-panel" aria-label="Task details">
      <div className="detail-panel-header">
        <span className="detail-kicker">Task detail</span>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close task details"><IconX /></button>
      </div>
      <div className="detail-scroll">
        <div className="detail-title-row">
          <label className="task-checkbox detail-checkbox">
            <input type="checkbox" checked={task.status === "completed"} onChange={() => onUpdate({ status: task.status === "open" ? "completed" : "open", completedAt: task.status === "open" ? new Date().toISOString() : null })} aria-label="Toggle task completion" />
            <span aria-hidden="true">✓</span>
          </label>
          <input
            className="detail-title-input"
            value={task.title}
            onChange={(event) => onUpdate({ title: event.target.value })}
            aria-label="Task title"
          />
        </div>

        <section className="detail-section">
          <label htmlFor="project-select">Project</label>
          <select
            id="project-select"
            value={task.projectId ?? ""}
            onChange={(event) => onUpdate({ projectId: event.target.value || null })}
          >
            <option value="">Inbox / no project</option>
            {workspace.projects.filter((project) => !project.archived).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </section>

        <section className="detail-section">
          <label htmlFor="due-date">Due date</label>
          <div className="date-input-row">
            <input id="due-date" type="date" value={task.dueDate ?? ""} onChange={(event) => onUpdate({ dueDate: event.target.value || null })} />
            {task.dueDate && <button className="text-button" type="button" onClick={() => onUpdate({ dueDate: null })}>Clear</button>}
          </div>
        </section>

        <section className="detail-section">
          <label htmlFor="reminder-at">Reminder</label>
          <input id="reminder-at" type="datetime-local" value={task.reminderAt ?? ""} onChange={(event) => onUpdate({ reminderAt: event.target.value || null })} />
          <p className="field-hint">Reminders are saved now; desktop alerts can be added without changing your tasks.</p>
        </section>

        <section className="detail-section">
          <label>Tags</label>
          <div className="detail-tags">
            {task.tagIds.map((tagId) => {
              const tag = workspace.tags.find((item) => item.id === tagId);
              if (!tag) return null;
              return <button key={tag.id} type="button" className="tag-pill removable" style={{ color: tag.color, borderColor: `${tag.color}55` }} onClick={() => onRemoveTag(tag.id)}>#{tag.name} <span>×</span></button>;
            })}
          </div>
          <form className="tag-adder" onSubmit={submitTag}>
            <input value={tagValue} onChange={(event) => setTagValue(event.target.value)} placeholder="Add a tag" aria-label="Add tag" />
            <button type="submit">Add</button>
          </form>
        </section>

        <section className="detail-section note-section">
          <div className="note-heading">
            <label htmlFor="task-note">Markdown notes</label>
            <div className="segmented-control" aria-label="Markdown mode">
              <button className={mode === "write" ? "is-active" : ""} type="button" onClick={() => setMode("write")}>Write</button>
              <button className={mode === "preview" ? "is-active" : ""} type="button" onClick={() => setMode("preview")}>Preview</button>
            </div>
          </div>
          {mode === "write" ? (
            <textarea
              id="task-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              onBlur={commitNote}
              placeholder="Use Markdown for checklists, links, headings, and notes."
              rows={11}
            />
          ) : (
            <div className="markdown-preview">
              {note ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{note}</ReactMarkdown> : <p>Add some Markdown notes to this task.</p>}
            </div>
          )}
        </section>
      </div>
      <footer className="detail-footer">
        <button className={`secondary-button pin-toggle-button ${task.isPinned ? "is-active" : ""}`} type="button" onClick={() => onUpdate({ isPinned: !task.isPinned })}><IconPin /> {task.isPinned ? "Pinned" : "Pin"}</button>
        <button className="danger-button" type="button" onClick={onDelete}>Delete</button>
      </footer>
    </aside>
  );
}

function ProjectComposer({ onClose, onSave }: { onClose: () => void; onSave: (name: string, description: string) => void }): React.JSX.Element {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const dismissOnBackdrop = useModalDismiss(onClose);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={dismissOnBackdrop}>
      <form
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="New project"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(name, description);
        }}
      >
        <div className="modal-heading"><div><p className="eyebrow">Lightweight grouping</p><h2>New project</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close new project"><IconX /></button></div>
        <label>Project name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Website launch" /></label>
        <label>Short description <span className="optional">optional</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What outcome does this project support?" rows={3} /></label>
        <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">Create project</button></div>
      </form>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps): React.JSX.Element {
  const dismissOnBackdrop = useModalDismiss(onCancel);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={dismissOnBackdrop}>
      <div className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading"><div><p className="eyebrow">Careful</p><h2>{title}</h2></div></div>
        <p className="confirm-message">{message}</p>
        <div className="modal-actions">
          <button className="secondary-button" type="button" onClick={onCancel} autoFocus>Cancel</button>
          <button className="danger-button danger-button-solid" type="button" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

interface SettingsDialogProps {
  preferences: Preferences;
  onClose: () => void;
  onChange: (patch: Partial<Preferences>) => void;
}

function SettingsDialog({ preferences, onClose, onChange }: SettingsDialogProps): React.JSX.Element {
  const [imageError, setImageError] = useState<string | null>(null);
  const dismissOnBackdrop = useModalDismiss(onClose);
  const cardRef = useCallback((node: HTMLElement | null) => node?.focus(), []);
  const handleImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!SUPPORTED_THEME_IMAGE_TYPES.has(file.type)) {
      setImageError("Use a PNG, JPG, or WebP image.");
      return;
    }
    if (file.size > MAX_BACKGROUND_BYTES) {
      setImageError("Use an image smaller than 1.5 MB so it can be saved locally.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChange({ theme: "custom", customBackground: { type: "image", value: reader.result } });
        setImageError(null);
      }
    };
    reader.onerror = () => setImageError("That image could not be read. Please try another file.");
    reader.readAsDataURL(file);
  };
  const themes: Array<{ id: ThemeId; name: string; description: string }> = [
    { id: "paper", name: "Warm paper", description: "Quiet and tactile" },
    { id: "midnight", name: "Midnight", description: "Low-light focus" },
    { id: "botanical", name: "Botanical", description: "Soft, organic green" },
    { id: "skadi", name: "浊心斯卡蒂", description: "Abyssal hymn" }
  ];
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={dismissOnBackdrop}>
      <section className="settings-card" role="dialog" aria-modal="true" aria-label="Appearance settings" ref={cardRef} tabIndex={-1}>
        <div className="modal-heading"><div><p className="eyebrow">Make it yours</p><h2>Appearance & widget</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close settings"><IconX /></button></div>
        <div className="settings-grid">
          <section className="settings-section">
            <h3>Theme</h3>
            <div className="theme-options">
              {themes.map((theme) => (
                <button key={theme.id} type="button" className={`theme-option ${preferences.theme === theme.id ? "is-active" : ""} theme-swatch-${theme.id}`} onClick={() => onChange({ theme: theme.id, customBackground: null })}>
                  <span className="theme-thumbnail" aria-hidden="true" />
                  <strong>{theme.name}</strong><small>{theme.description}</small>
                </button>
              ))}
            </div>
            <div className="custom-theme-entry">
              <div className="custom-theme-heading">
                <div><p className="eyebrow">Your theme</p><h4>Custom theme image</h4></div>
                <span className={preferences.theme === "custom" ? "custom-theme-status is-active" : "custom-theme-status"}>{preferences.theme === "custom" ? "Active" : "Local only"}</span>
              </div>
              <p>Upload one image to turn it into your own local QuickTodo theme.</p>
              <label className="custom-theme-upload">
                <span>Upload theme image</span>
                <small>PNG, JPG, or WebP · 1.5 MB max</small>
                <input aria-label="Upload custom theme image" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImage} />
              </label>
              <div className="theme-image-requirements" aria-label="Theme image requirements">
                <strong>Image requirements</strong>
                <ul>
                  <li>PNG, JPG, or WebP; maximum file size 1.5 MB.</li>
                  <li>Recommended: 16:9 and at least 1600 × 900 pixels.</li>
                  <li>Keep task-heavy areas visually quiet for clear text.</li>
                </ul>
              </div>
              <label className="custom-color-control">Fallback color<input type="color" value={preferences.customBackground?.type === "color" ? preferences.customBackground.value : "#f4ead7"} onChange={(event) => onChange({ theme: "custom", customBackground: { type: "color", value: event.target.value } })} /></label>
              <p className="custom-theme-storage-note">Theme images stay on this device.</p>
              {imageError && <p className="form-error">{imageError}</p>}
            </div>
          </section>
          <section className="settings-section widget-settings">
            <h3>Transparency & widget</h3>
            <h4 className="settings-subheading">Transparency</h4>
            <label className="range-label">
              <span>Main panel opacity</span>
              <output>{preferences.mainOpacity}%</output>
              <input
                aria-label="Main panel opacity"
                type="range"
                min="0"
                max="100"
                value={preferences.mainOpacity}
                onChange={(event) => onChange({ mainOpacity: Number(event.target.value) })}
              />
            </label>
            <p className="range-hint">Blur and tint scale smoothly with this value; at 0%, the background stays sharp.</p>
            <label className="range-label">
              <span>Widget background opacity</span>
              <output>{preferences.widgetOpacity}%</output>
              <input
                aria-label="Widget background opacity"
                type="range"
                min="0"
                max="100"
                value={preferences.widgetOpacity}
                onChange={(event) => onChange({ widgetOpacity: Number(event.target.value) })}
              />
            </label>
            <p className="range-hint">At 0%, the widget background stays sharp while controls remain available.</p>
            <h4 className="settings-subheading">Widget & tasks</h4>
            <fieldset className="text-size-control"><legend>Text size</legend>{(["small", "medium", "large"] as const).map((size) => <button key={size} type="button" className={preferences.textSize === size ? "is-active" : ""} onClick={() => onChange({ textSize: size })}>{size === "small" ? "A" : size === "medium" ? "Aa" : "AA"}</button>)}</fieldset>
            <Toggle label="Always on top" checked={preferences.alwaysOnTop} onChange={(alwaysOnTop) => onChange({ alwaysOnTop })} />
            <Toggle label="Mouse through" checked={preferences.mouseThrough} onChange={(mouseThrough) => onChange({ mouseThrough })} />
            {preferences.mouseThrough && <p className="range-hint">Widget clicks pass through. Press ⌘⇧M to restore them.</p>}
            <Toggle label="Show completed tasks" checked={preferences.showCompleted} onChange={(showCompleted) => onChange({ showCompleted })} />
            <button className="soft-button show-widget-button" type="button" onClick={() => void window.quickTodoDesktop?.toggleWidget()}>Show / hide widget <span>⌘⇧Space</span></button>
          </section>
        </div>
      </section>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }): React.JSX.Element {
  return <label className="toggle-row"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i aria-hidden="true" /></label>;
}

interface WidgetTaskGroup {
  id: string;
  project: Project | null;
  tasks: Task[];
}

function groupWidgetTasks(tasks: Task[], projects: Project[]): WidgetTaskGroup[] {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const groups = new Map<string, WidgetTaskGroup>();
  tasks.forEach((task) => {
    const project = task.projectId ? projectsById.get(task.projectId) ?? null : null;
    const id = project?.id ?? "inbox";
    const group = groups.get(id) ?? { id, project, tasks: [] };
    group.tasks.push(task);
    groups.set(id, group);
  });
  return [...groups.values()];
}

interface WidgetProjectPickerProps {
  projects: Project[];
  selectedProjectId: string;
  onSelect: (projectId: string) => void;
}

function WidgetProjectPicker({
  projects,
  selectedProjectId,
  onSelect
}: WidgetProjectPickerProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedOptionRef = useRef<HTMLButtonElement>(null);
  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const currentProjectId = selectedProject?.id ?? "";
  const currentProjectName = selectedProject?.name ?? "Inbox";

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => {
      selectedOptionRef.current?.focus();
      selectedOptionRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  const selectProject = (projectId: string) => {
    onSelect(projectId);
    setIsOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')
    );
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = currentIndex;
    if (event.key === "ArrowDown") nextIndex = Math.min(currentIndex + 1, options.length - 1);
    else if (event.key === "ArrowUp") nextIndex = Math.max(currentIndex - 1, 0);
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    } else {
      return;
    }
    event.preventDefault();
    options[nextIndex]?.focus();
  };

  return (
    <div className="widget-project-picker" ref={pickerRef}>
      <button
        ref={triggerRef}
        className="widget-project-trigger"
        type="button"
        title={`Add task to ${currentProjectName}`}
        aria-label={`Choose project, currently ${currentProjectName}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls="widget-project-menu"
        onClick={() => setIsOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
      >
        <i
          aria-hidden="true"
          style={{ backgroundColor: selectedProject?.color ?? "var(--muted)" }}
        />
        <span>{currentProjectName}</span>
        <IconChevronDown />
      </button>
      {isOpen && (
        <div
          className="widget-project-menu"
          id="widget-project-menu"
          role="listbox"
          aria-label="Add task to project"
          onKeyDown={handleMenuKeyDown}
        >
          <button
            ref={currentProjectId === "" ? selectedOptionRef : undefined}
            className="widget-project-option"
            type="button"
            role="option"
            aria-selected={currentProjectId === ""}
            onClick={() => selectProject("")}
          >
            <span className="widget-project-option-check" aria-hidden="true">
              {currentProjectId === "" && <IconCheck />}
            </span>
            <i aria-hidden="true" style={{ backgroundColor: "var(--muted)" }} />
            <span>Inbox</span>
          </button>
          {projects.map((project) => (
            <button
              ref={currentProjectId === project.id ? selectedOptionRef : undefined}
              className="widget-project-option"
              key={project.id}
              type="button"
              role="option"
              aria-selected={currentProjectId === project.id}
              onClick={() => selectProject(project.id)}
            >
              <span className="widget-project-option-check" aria-hidden="true">
                {currentProjectId === project.id && <IconCheck />}
              </span>
              <i aria-hidden="true" style={{ backgroundColor: project.color }} />
              <span>{project.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Widget(): React.JSX.Element {
  const { workspace, updateWorkspace } = useWorkspace();
  const [value, setValue] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const activeProjects = useMemo(
    () => workspace.projects.filter((project) => !project.archived),
    [workspace.projects]
  );
  const selectedProject =
    activeProjects.find((project) => project.id === selectedProjectId) ?? null;
  const todayTasks = useMemo(
    () => sortTasks(workspace.tasks.filter((task) => task.status === "open" && (task.isPinned || isTaskDueToday(task) || isTaskOverdue(task)))).slice(0, 6),
    [workspace.tasks]
  );
  const taskGroups = useMemo(
    () => groupWidgetTasks(todayTasks, workspace.projects),
    [todayTasks, workspace.projects]
  );
  const updateTask = (taskId: string, patch: Partial<Task>) => updateWorkspace((current) => ({ ...current, tasks: current.tasks.map((task) => task.id === taskId ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task) }));
  const addTask = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseQuickAdd(value);
    if (!parsed.title) return;
    const now = new Date().toISOString();
    updateWorkspace((current) => {
      const tags = [...current.tags];
      const tagIds = parsed.tagNames.map((tagName, index) => {
        const existing = tags.find(
          (tag) => tag.name.toLocaleLowerCase() === tagName.toLocaleLowerCase()
        );
        if (existing) return existing.id;
        const tag: Tag = {
          id: createId("tag"),
          name: tagName,
          color: TAG_COLORS[(tags.length + index) % TAG_COLORS.length]
        };
        tags.push(tag);
        return tag.id;
      });
      return {
        ...current,
        tags,
        tasks: [{ id: createId("task"), title: parsed.title, note: "", projectId: selectedProject?.id ?? null, tagIds, dueDate: parsed.dueDate ?? localDateKey(), reminderAt: null, status: "open", isPinned: false, order: current.tasks.length, createdAt: now, updatedAt: now, completedAt: null }, ...current.tasks]
      };
    });
    setValue("");
  };
  return (
    <main className={`widget-shell theme-${workspace.preferences.theme} text-${workspace.preferences.textSize}${workspace.preferences.widgetOpacity === 0 ? " is-widget-background-clear" : ""}`} style={getAppStyle(workspace.preferences)}>
      <section className="widget-card">
        <header className="widget-header drag-region"><div><p>YOUR DESK</p><h1>Today</h1></div><div className="widget-actions no-drag"><button type="button" onClick={() => void window.quickTodoDesktop?.showMainWindow()} title="Open QuickTodo" aria-label="Open QuickTodo"><IconExternal /></button><button type="button" onClick={() => void window.quickTodoDesktop?.toggleWidget()} title="Hide widget" aria-label="Hide widget"><IconX /></button></div></header>
        <div className="widget-task-list no-drag">
          {taskGroups.map((group) => (
            <section className="widget-project-group" key={group.id} aria-label={`${group.project?.name ?? "Inbox"} tasks`}>
              <div className="widget-project-heading">
                <i className="widget-project-dot" style={{ backgroundColor: group.project?.color ?? "var(--muted)" }} />
                <span>{group.project?.name ?? "Inbox"}</span>
                <small>{group.tasks.length}</small>
              </div>
              <div className="widget-project-tasks">
                {group.tasks.map((task) => <label className="widget-task no-drag" key={task.id}><input type="checkbox" checked={task.status === "completed"} onChange={() => updateTask(task.id, { status: "completed", completedAt: new Date().toISOString() })} aria-label={`Complete ${task.title}`} /><span className="widget-check" aria-hidden="true">✓</span><span className="widget-task-title" title={task.title}>{task.title}</span>{task.dueDate && <small className={isTaskOverdue(task) ? "is-overdue" : ""}>{formatDueDate(task.dueDate)}</small>}</label>)}
              </div>
            </section>
          ))}
          {todayTasks.length === 0 && <div className="widget-empty"><span><IconSparkle /></span><p>Nothing urgent here yet.</p><small>Pin a task or give it a date.</small></div>}
        </div>
        <form className="widget-quick-add no-drag" onSubmit={addTask}>
          <WidgetProjectPicker
            projects={activeProjects}
            selectedProjectId={selectedProjectId}
            onSelect={setSelectedProjectId}
          />
          <input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Quick add a task" aria-label="Quick add a task" />
          <button type="submit" aria-label="Add task"><IconCornerDownLeft /></button>
        </form>
      </section>
    </main>
  );
}

export { App };
