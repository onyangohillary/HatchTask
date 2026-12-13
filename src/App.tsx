import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { ListModal } from './components/ListModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TaskWorkspace } from './components/TaskWorkspace.tsx';
import { useTheme } from './hooks/useTheme.ts';
import { auth, authFetch, logOut, parseJsonResponse, restoreLocalSession } from './lib/firebase.ts';
import type { TaskItem, TaskList, UserProfile } from './types.ts';

function getAuthRouteFromPath(pathname: string): 'login' | 'register' {
  return pathname === '/register' ? 'register' : 'login';
}

function getListIdFromPath(pathname: string): number | null {
  const match = pathname.match(/^\/lists\/(\d+)$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<UserProfile | null>(null);
  const localUserRef = useRef<UserProfile | null>(null);
  const [firebaseChecked, setFirebaseChecked] = useState(false);
  const [localChecked, setLocalChecked] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>(() =>
    getAuthRouteFromPath(window.location.pathname),
  );

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lists, setLists] = useState<TaskList[]>([]);
  const [activeListId, setActiveListId] = useState<number | null>(() =>
    getListIdFromPath(window.location.pathname),
  );
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  const [isLoadingLists, setIsLoadingLists] = useState(false);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [listModalState, setListModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    targetList: TaskList | null;
  }>({ open: false, mode: 'create', targetList: null });
  const [isSavingList, setIsSavingList] = useState(false);

  const [deleteTargetList, setDeleteTargetList] = useState<TaskList | null>(null);
  const [isDeletingList, setIsDeletingList] = useState(false);

  const isAuthReady = firebaseChecked && localChecked;
  const isAuthenticated = Boolean(firebaseUser || localUser);

  useEffect(() => {
    localUserRef.current = localUser;
  }, [localUser]);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setFirebaseChecked(true);

      if (user) {
        if (window.location.pathname === '/login' || window.location.pathname === '/register') {
          window.history.replaceState(null, '', '/');
        }
      }
    });

    restoreLocalSession().then((restoredUser) => {
      if (!active) return;
      if (restoredUser) {
        localUserRef.current = restoredUser;
        setLocalUser(restoredUser);
        setProfile(restoredUser);
        if (window.location.pathname === '/login' || window.location.pathname === '/register') {
          window.history.replaceState(null, '', '/');
        }
      }
      setLocalChecked(true);
    });

    const handlePopState = () => {
      if (!auth.currentUser && !localUserRef.current) {
        setAuthMode(getAuthRouteFromPath(window.location.pathname));
      } else {
        const listId = getListIdFromPath(window.location.pathname);
        if (listId) setActiveListId(listId);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (!isAuthReady) return;
    if (!isAuthenticated) {
      setProfile(null);
      setLists([]);
      setTasks([]);
      setActiveListId(null);
      if (
        window.location.pathname !== '/register' &&
        window.location.pathname !== '/login'
      ) {
        window.history.replaceState(null, '', '/login');
        setAuthMode('login');
      }
    }
  }, [isAuthReady, isAuthenticated]);

  const syncListUrl = useCallback((listId: number | null) => {
    const targetPath = listId ? `/lists/${listId}` : '/';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingLists(true);
    setErrorBanner(null);

    try {
      const [meRes, listsRes] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/lists'),
      ]);

      if (!meRes.ok || !listsRes.ok) {
        throw new Error('Failed to load workspace data.');
      }

      const meData = await parseJsonResponse<{ user: UserProfile }>(meRes);
      const listsData = await parseJsonResponse<{ lists: TaskList[] }>(listsRes);

      setProfile(meData.user);
      setLists(listsData.lists);

      setActiveListId((prevId) => {
        const requestedId = prevId ?? getListIdFromPath(window.location.pathname);
        const match = requestedId
          ? listsData.lists.find((item) => item.id === requestedId)
          : undefined;
        const resolvedId = match ? match.id : (listsData.lists[0]?.id ?? null);
        syncListUrl(resolvedId);
        return resolvedId;
      });
    } catch (error) {
      console.error('Error loading workspace:', error);
      setErrorBanner('Unable to load your task lists. Please refresh or try again.');
    } finally {
      setIsLoadingLists(false);
    }
  }, [isAuthenticated, syncListUrl]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadWorkspace();
    }
  }, [isAuthenticated, loadWorkspace]);

  const loadTasksForList = useCallback(async (listId: number) => {
    setIsLoadingTasks(true);
    try {
      const res = await authFetch(`/api/lists/${listId}/tasks`);
      if (res.status === 404) {
        setTasks([]);
        return;
      }
      if (!res.ok) {
        throw new Error('Failed to fetch tasks.');
      }
      const data = await parseJsonResponse<{ tasks: TaskItem[] }>(res);
      setTasks(data.tasks);
    } catch (error) {
      console.error('Error loading tasks:', error);
      setErrorBanner('Unable to load tasks for this list.');
    } finally {
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && activeListId !== null) {
      void loadTasksForList(activeListId);
    } else {
      setTasks([]);
    }
  }, [isAuthenticated, activeListId, loadTasksForList]);

  const handleSelectList = (listId: number) => {
    setActiveListId(listId);
    syncListUrl(listId);
    setErrorBanner(null);
  };

  const handleSwitchAuthMode = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    window.history.pushState(null, '', mode === 'register' ? '/register' : '/login');
  };

  const handleSaveList = async (name: string, description: string | null) => {
    setIsSavingList(true);
    setErrorBanner(null);
    try {
      if (listModalState.mode === 'create') {
        const res = await authFetch('/api/lists', {
          method: 'POST',
          body: JSON.stringify({ name, description }),
        });
        const data = await parseJsonResponse<{ list?: TaskList; error?: string }>(res);
        if (!res.ok || !data.list) throw new Error(data.error || 'Unable to create list.');

        const created = data.list;
        setLists((prev) => [...prev, created]);
        setActiveListId(created.id);
        syncListUrl(created.id);
      } else if (listModalState.targetList) {
        const targetId = listModalState.targetList.id;
        const res = await authFetch(`/api/lists/${targetId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, description }),
        });
        const data = await parseJsonResponse<{ list?: TaskList; error?: string }>(res);
        if (!res.ok || !data.list) throw new Error(data.error || 'Unable to update list.');

        const updatedList = data.list;
        setLists((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? { ...item, name: updatedList.name, description: updatedList.description }
              : item,
          ),
        );
      }
      setListModalState({ open: false, mode: 'create', targetList: null });
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to save list.');
    } finally {
      setIsSavingList(false);
    }
  };

  const handleConfirmDeleteList = async () => {
    if (!deleteTargetList) return;
    setIsDeletingList(true);
    setErrorBanner(null);
    try {
      const targetId = deleteTargetList.id;
      const res = await authFetch(`/api/lists/${targetId}`, { method: 'DELETE' });
      const data = await parseJsonResponse<{ deleted?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Unable to delete list.');

      setLists((prev) => {
        const remaining = prev.filter((item) => item.id !== targetId);
        if (activeListId === targetId) {
          const nextId = remaining[0]?.id ?? null;
          setActiveListId(nextId);
          syncListUrl(nextId);
        }
        return remaining;
      });
      setDeleteTargetList(null);
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to delete list.');
    } finally {
      setIsDeletingList(false);
    }
  };

  const handleCreateTask = async (title: string, dueDate: string | null) => {
    if (!activeListId) return;
    setErrorBanner(null);
    try {
      const res = await authFetch(`/api/lists/${activeListId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({ title, dueDate }),
      });
      const data = await parseJsonResponse<{ task?: TaskItem; error?: string }>(res);
      if (!res.ok || !data.task) throw new Error(data.error || 'Unable to create task.');

      const created = data.task;
      setTasks((prev) => [created, ...prev]);
      setLists((prev) =>
        prev.map((list) =>
          list.id === activeListId
            ? {
                ...list,
                totalTasks: list.totalTasks + 1,
                openTasks: list.openTasks + 1,
              }
            : list,
        ),
      );
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to create task.');
      throw error;
    }
  };

  const handleToggleTask = async (task: TaskItem) => {
    setErrorBanner(null);
    const nextCompleted = !task.isCompleted;
    try {
      const res = await authFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });
      const data = await parseJsonResponse<{ task?: TaskItem; error?: string }>(res);
      if (!res.ok || !data.task) throw new Error(data.error || 'Unable to update task status.');

      const updated = data.task;
      setTasks((prev) => prev.map((item) => (item.id === task.id ? updated : item)));
      setLists((prev) =>
        prev.map((list) =>
          list.id === task.listId
            ? {
                ...list,
                openTasks: Math.max(0, list.openTasks + (nextCompleted ? -1 : 1)),
                completedTasks: Math.max(0, list.completedTasks + (nextCompleted ? 1 : -1)),
              }
            : list,
        ),
      );
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to update task.');
    }
  };

  const handleUpdateTask = async (
    taskId: number,
    title: string,
    dueDate: string | null,
  ) => {
    setErrorBanner(null);
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, dueDate }),
      });
      const data = await parseJsonResponse<{ task?: TaskItem; error?: string }>(res);
      if (!res.ok || !data.task) throw new Error(data.error || 'Unable to update task.');

      const updated = data.task;
      setTasks((prev) => prev.map((item) => (item.id === taskId ? updated : item)));
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to update task.');
      throw error;
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setErrorBanner(null);
    const target = tasks.find((t) => t.id === taskId);
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      const data = await parseJsonResponse<{ deleted?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Unable to delete task.');

      setTasks((prev) => prev.filter((item) => item.id !== taskId));
      if (target) {
        setLists((prev) =>
          prev.map((list) =>
            list.id === target.listId
              ? {
                  ...list,
                  totalTasks: Math.max(0, list.totalTasks - 1),
                  openTasks: target.isCompleted
                    ? list.openTasks
                    : Math.max(0, list.openTasks - 1),
                  completedTasks: target.isCompleted
                    ? Math.max(0, list.completedTasks - 1)
                    : list.completedTasks,
                }
              : list,
          ),
        );
      }
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to delete task.');
    }
  };

  const handleClearCompleted = async () => {
    if (!activeListId) return;
    setErrorBanner(null);
    try {
      const res = await authFetch(`/api/lists/${activeListId}/clear-completed`, {
        method: 'POST',
      });
      const data = await parseJsonResponse<{ removedCount?: number; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Unable to clear completed tasks.');

      const removedCount = Number(data.removedCount) || 0;
      setTasks((prev) => prev.filter((t) => !t.isCompleted));
      setLists((prev) =>
        prev.map((list) =>
          list.id === activeListId
            ? {
                ...list,
                totalTasks: Math.max(0, list.totalTasks - removedCount),
                completedTasks: 0,
              }
            : list,
        ),
      );
    } catch (error) {
      setErrorBanner(
        error instanceof Error ? error.message : 'Unable to clear completed tasks.',
      );
    }
  };

  const handleLocalAuthSuccess = (user: UserProfile) => {
    localUserRef.current = user;
    setLocalUser(user);
    setProfile(user);
    window.history.replaceState(null, '', '/');
  };

  const handleLogout = async () => {
    localUserRef.current = null;
    setLocalUser(null);
    await logOut();
    window.history.replaceState(null, '', '/login');
    setAuthMode('login');
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthScreen
        mode={authMode}
        onSwitchMode={handleSwitchAuthMode}
        onLocalAuthSuccess={handleLocalAuthSuccess}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const fallbackProfile: UserProfile = profile ??
    localUser ?? {
      id: 0,
      uid: firebaseUser?.uid ?? '',
      email: firebaseUser?.email ?? '',
      displayName: firebaseUser?.displayName ?? null,
    };

  const activeList = lists.find((item) => item.id === activeListId) ?? null;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        user={fallbackProfile}
        lists={lists}
        activeListId={activeListId}
        isLoadingLists={isLoadingLists}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onSelectList={handleSelectList}
        onCreateListClick={() =>
          setListModalState({ open: true, mode: 'create', targetList: null })
        }
        onEditListClick={(list) =>
          setListModalState({ open: true, mode: 'edit', targetList: list })
        }
        onDeleteListClick={(list) => setDeleteTargetList(list)}
        onLogout={handleLogout}
      />

      <TaskWorkspace
        activeList={activeList}
        tasks={tasks}
        isLoadingTasks={isLoadingTasks}
        isLoadingLists={isLoadingLists}
        errorBanner={errorBanner}
        theme={theme}
        onToggleTheme={toggleTheme}
        onDismissError={() => setErrorBanner(null)}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        onCreateListClick={() =>
          setListModalState({ open: true, mode: 'create', targetList: null })
        }
        onEditActiveList={(list) =>
          setListModalState({ open: true, mode: 'edit', targetList: list })
        }
        onDeleteActiveList={(list) => setDeleteTargetList(list)}
        onCreateTask={handleCreateTask}
        onToggleTask={handleToggleTask}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onClearCompleted={handleClearCompleted}
      />

      <ListModal
        open={listModalState.open}
        mode={listModalState.mode}
        initialName={listModalState.targetList?.name ?? ''}
        initialDescription={listModalState.targetList?.description ?? ''}
        isSubmitting={isSavingList}
        onSubmit={handleSaveList}
        onClose={() => {
          if (!isSavingList) {
            setListModalState({ open: false, mode: 'create', targetList: null });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTargetList)}
        title={`Delete "${deleteTargetList?.name ?? ''}"?`}
        description="This permanently deletes the list and all tasks inside it. This action cannot be undone."
        confirmLabel="Delete List"
        isLoading={isDeletingList}
        onConfirm={handleConfirmDeleteList}
        onCancel={() => {
          if (!isDeletingList) setDeleteTargetList(null);
        }}
      />
    </div>
  );
}
