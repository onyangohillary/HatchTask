import { Check, FolderKanban, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { TaskList, UserProfile } from '../types.ts';

interface SidebarProps {
  user: UserProfile;
  lists: TaskList[];
  activeListId: number | null;
  isLoadingLists: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectList: (listId: number) => void;
  onCreateListClick: () => void;
  onEditListClick: (list: TaskList) => void;
  onDeleteListClick: (list: TaskList) => void;
  onLogout: () => void;
}

export function Sidebar({
  user,
  lists,
  activeListId,
  isLoadingLists,
  mobileOpen,
  onCloseMobile,
  onSelectList,
  onCreateListClick,
  onEditListClick,
  onDeleteListClick,
  onLogout,
}: SidebarProps) {
  const totalTasks = lists.reduce((sum, list) => sum + list.totalTasks, 0);
  const openTasks = lists.reduce((sum, list) => sum + list.openTasks, 0);
  const completedTasks = lists.reduce((sum, list) => sum + list.completedTasks, 0);
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const displayName = user.displayName?.trim() || user.email.split('@')[0] || 'Account';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const sidebarBody = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-7 h-7 rounded-lg bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center">
            <Check className="w-4 h-4 stroke-[2.5]" />
          </span>
          <span className="text-lg font-semibold tracking-tight">HatchTask</span>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>Workspace overview</span>
          <span className="font-mono tabular-nums">{completionPct}% done</span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-200"
            style={{ width: `${completionPct}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totalTasks}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Total</div>
          </div>
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {openTasks}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Open</div>
          </div>
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {completedTasks}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Done</div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-h-0">
        <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Task lists
          </span>
          <button
            type="button"
            onClick={onCreateListClick}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New List</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-1" aria-label="Task lists">
          {isLoadingLists ? (
            <div className="space-y-2 px-2 pt-1">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse"
                />
              ))}
            </div>
          ) : lists.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-2">
              <FolderKanban className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No task lists yet. Create one to organize your tasks.
              </p>
            </div>
          ) : (
            lists.map((list) => {
              const isActive = list.id === activeListId;
              return (
                <div
                  key={list.id}
                  className={`group flex items-center gap-1 rounded-lg pr-1.5 transition-colors ${
                    isActive
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-50'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectList(list.id);
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 min-h-[40px] px-3 py-2 flex items-center justify-between gap-2 text-left rounded-lg"
                  >
                    <span
                      className={`text-sm truncate ${
                        isActive ? 'font-semibold' : 'font-medium'
                      }`}
                    >
                      {list.name}
                    </span>
                    <span
                      className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0"
                      title={`${list.openTasks} open tasks`}
                    >
                      {list.openTasks}
                    </span>
                  </button>

                  <div className="flex items-center shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditListClick(list);
                      }}
                      aria-label={`Rename ${list.name}`}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteListClick(list);
                      }}
                      aria-label={`Delete ${list.name}`}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {displayName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[40px] px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-72 shrink-0 border-r border-slate-200 dark:border-slate-800 h-screen sticky top-0">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-slate-200 dark:border-slate-800 shadow-xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
