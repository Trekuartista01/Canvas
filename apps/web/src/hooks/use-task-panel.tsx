import { createContext, lazy, Suspense, useContext, useState, type ReactNode } from "react";

// Loaded on the first task opened: the panel carries the rich-text editor.
const TaskDetailPanel = lazy(() =>
  import("@/components/task-detail-panel").then((m) => ({ default: m.TaskDetailPanel })),
);

const TaskPanelContext = createContext<(taskId: string) => void>(() => {});

/** Opens a task over the current page, so reading one never leaves that page. */
export function useOpenTaskPanel() {
  return useContext(TaskPanelContext);
}

export function TaskPanelProvider({
  workspaceId,
  children,
}: {
  workspaceId: string | undefined;
  children: ReactNode;
}) {
  const [taskId, setTaskId] = useState<string | null>(null);
  return (
    <TaskPanelContext.Provider value={setTaskId}>
      {children}
      {taskId && workspaceId && (
        <Suspense fallback={null}>
          <TaskDetailPanel
            key={taskId}
            taskId={taskId}
            workspaceId={workspaceId}
            onClose={() => setTaskId(null)}
          />
        </Suspense>
      )}
    </TaskPanelContext.Provider>
  );
}
