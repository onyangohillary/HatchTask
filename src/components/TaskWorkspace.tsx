import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckSquare,
  Loader2,
  Menu,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { TaskFilter, TaskItem, TaskList, ThemeMode } from '../types.ts';

interface TaskWorkspaceProps {
  activeList: TaskList | null;
  tasks: TaskItem[];
  isLoadingTasks: boolean;
  isLoadingLists: boolean;
  errorBanner: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onDismissError: () => void;
  onOpenMobileNav: () => void;
  onCreateListClick: () => void;
  onEditActiveList: (list: TaskList) => void;
  onDeleteActiveList: (list: TaskList) => void;
  onCreateTask: (title: string, dueDate: string | null) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onUpdateTask: (taskId: number, title: string, dueDate: string | null) => Promise<void>;
  onDeleteTask: (taskId: number) => Promise<void>;
  onClearCompleted: () => Promise<void>;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDueDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function TaskWorkspace({
  activeList,
  tasks,
  isLoadingTasks,
  isLoadingLists,
  errorBanner,
  theme,
  onToggleTheme,
  onDismissError,
  onOpenMobileNav,
  onCreateListClick,
  onEditActiveList,
  onDeleteActiveList,
  onCreateTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onClearCompleted,
}: TaskWorkspaceProps) {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isAddingTask, setIsAddingTask] = useState(false);

  const [filter, setFilter] = useState<TaskFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isClearingCompleted, setIsClearingCompleted] = useState(false);

  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingDueDate, setEditingDueDate] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<number>>(new Set());

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const counts = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.isCompleted).length;
    const open = total - completed;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, open, completed, percentage };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'open' && task.isCompleted) return false;
      if (filter === 'done' && !task.isCompleted) return false;
      if (normalizedSearch && !task.title.toLowerCase().includes(normalizedSearch)) {
        return false;
      }
      return true;
    });
  }, [tasks, filter, searchQuery]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) {
      setAddError('Enter a task description before adding.');
      return;
    }
    if (trimmed.length > 300) {
      setAddError('Task description must be 300 characters or fewer.');
      return;
    }
    setAddError(null);
    setIsAddingTask(true);
    try {
      await onCreateTask(trimmed, newTaskDueDate || null);
      setNewTaskTitle('');
      setNewTaskDueDate('');
    } finally {
      setIsAddingTask(false);
    }
  };

  const startEditing = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setEditingTitle(task.title);
    setEditingDueDate(task.dueDate ?? '');
  };

  const cancelEditing = () => {
    setEditingTaskId(null);
    setEditingTitle('');
    setEditingDueDate('');
  };

  const handleSaveEdit = async (taskId: number) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) return;
    setIsSavingEdit(true);
    try {
      await onUpdateTask(taskId, trimmed, editingDueDate || null);
      cancelEditing();
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggle = async (task: TaskItem) => {
    setPendingTaskIds((prev) => new Set(prev).add(task.id));
    try {
      await onToggleTask(task);
    } finally {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  };

  const handleDelete = async (taskId: number) => {
    setPendingTaskIds((prev) => new Set(prev).add(taskId));
    try {
      await onDeleteTask(taskId);
    } finally {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  };

  const handleClearCompleted = async () => {
    setIsClearingCompleted(true);
    try {
      await onClearCompleted();
    } finally {
      setIsClearingCompleted(false);
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden w-10 h-10 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              Workspace
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeList ? activeList.name : 'All Lists'}
            </span>
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeList && (
            <>
              <button
                type="button"
                onClick={() => onEditActiveList(activeList)}
                className="min-h-[40px] px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit List</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteActiveList(activeList)}
                className="min-h-[40px] px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {isLoadingLists ? (
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-4 w-72 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
            <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="space-y-2">
              {[1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="h-14 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : !activeList ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 sm:p-14 text-center space-y-5">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <CheckSquare className="w-6 h-6" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                Create your first task list
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Group related tasks by project, sprint, or personal goal. Every list and task
                syncs automatically to your account.
              </p>
            </div>
            <button
              type="button"
              onClick={onCreateListClick}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Create First List</span>
            </button>
          </div>
        ) : (
          <>
            <section className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
                  {activeList.name}
                </h1>
                <div className="flex items-center gap-2 text-xs sm:text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{counts.open} open</span>
                  <span aria-hidden="true">·</span>
                  <span>{counts.completed} completed</span>
                  <span aria-hidden="true">·</span>
                  <span>{counts.percentage}% complete</span>
                </div>
              </div>
              {activeList.description && (
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
                  {activeList.description}
                </p>
              )}
            </section>

            <section className="space-y-2">
              <form
                onSubmit={handleAddTask}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2"
              >
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => {
                    setNewTaskTitle(e.target.value);
                    if (addError) setAddError(null);
                  }}
                  maxLength={300}
                  placeholder={`Add a task to ${activeList.name}...`}
                  aria-label="New task description"
                  disabled={isAddingTask}
                  className="flex-1 min-h-[42px] px-3 py-2 text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-0 focus-visible:ring-0"
                />

                <div className="flex items-center gap-2 px-1 sm:px-0">
                  <label className="relative flex items-center">
                    <span className="sr-only">Due date</span>
                    <input
                      type="date"
                      value={newTaskDueDate}
                      onChange={(e) => setNewTaskDueDate(e.target.value)}
                      aria-label="Due date (optional)"
                      disabled={isAddingTask}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={isAddingTask}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {isAddingTask ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>Add Task</span>
                  </button>
                </div>
              </form>
              {addError && (
                <p className="text-xs text-red-600 dark:text-red-400 px-1">{addError}</p>
              )}
            </section>

            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Filter tasks by status"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start"
              >
                {(
                  [
                    { key: 'all', label: 'All', count: counts.total },
                    { key: 'open', label: 'Open', count: counts.open },
                    { key: 'done', label: 'Done', count: counts.completed },
                  ] as const
                ).map((tab) => {
                  const active = filter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(tab.key)}
                      className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5 flex-1 sm:justify-end">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks..."
                    aria-label="Search tasks in current list"
                    className="w-full min-h-[40px] pl-9 pr-8 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {counts.completed > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCompleted}
                    disabled={isClearingCompleted}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {isClearingCompleted && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Clear Completed</span>
                  </button>
                )}
              </div>
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {isLoadingTasks ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[1, 2, 3].map((item) => (
                    <div key={item} className="px-4 py-3.5 flex items-center gap-3">
                      <div className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                      <div className="h-4 flex-1 max-w-md rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : tasks.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No tasks in {activeList.name} yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Use the input field above to add your first task to this list.
                  </p>
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No tasks match your current filter
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredTasks.map((task) => {
                    const isEditing = editingTaskId === task.id;
                    const isPending = pendingTaskIds.has(task.id);
                    const isOverdue =
                      !task.isCompleted && Boolean(task.dueDate && task.dueDate < todayIso);

                    return (
                      <li
                        key={task.id}
                        className="px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 py-1">
                            <input
                              type="text"
                              autoFocus
                              maxLength={300}
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveEdit(task.id);
                                } else if (e.key === 'Escape') {
                                  cancelEditing();
                                }
                              }}
                              aria-label="Edit task description"
                              disabled={isSavingEdit}
                              className="flex-1 min-h-[38px] px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                            />
                            <input
                              type="date"
                              value={editingDueDate}
                              onChange={(e) => setEditingDueDate(e.target.value)}
                              aria-label="Edit due date"
                              disabled={isSavingEdit}
                              className="min-h-[38px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(task.id)}
                                disabled={isSavingEdit || !editingTitle.trim()}
                                className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0 disabled:opacity-60"
                              >
                                {isSavingEdit ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditing}
                                disabled={isSavingEdit}
                                className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={task.isCompleted}
                                aria-label={
                                  task.isCompleted
                                    ? `Mark "${task.title}" as open`
                                    : `Mark "${task.title}" as completed`
                                }
                                disabled={isPending}
                                onClick={() => handleToggle(task)}
                                className="w-10 h-10 -ml-1 flex items-center justify-center rounded-lg shrink-0 group/check"
                              >
                                <span
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                    task.isCompleted
                                      ? 'bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500 text-white'
                                      : 'border-slate-300 dark:border-slate-600 group-hover/check:border-blue-600 dark:group-hover/check:border-blue-400'
                                  }`}
                                >
                                  {task.isCompleted && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                                </span>
                              </button>

                              <div
                                onDoubleClick={() => startEditing(task)}
                                className="min-w-0 flex-1 py-1"
                              >
                                <span
                                  className={`block text-sm leading-snug break-words ${
                                    task.isCompleted
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {task.dueDate && (
                                <span
                                  className={`hidden sm:inline-flex items-center gap-1 text-xs font-mono tabular-nums whitespace-nowrap ${
                                    isOverdue
                                      ? 'text-red-600 dark:text-red-400 font-medium'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {isOverdue ? (
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>
                                    {isOverdue
                                      ? `Overdue · ${formatDueDate(task.dueDate)}`
                                      : formatDueDate(task.dueDate)}
                                  </span>
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() => startEditing(task)}
                                disabled={isPending}
                                aria-label={`Edit "${task.title}"`}
                                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDelete(task.id)}
                                disabled={isPending}
                                aria-label={`Delete "${task.title}"`}
                                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
