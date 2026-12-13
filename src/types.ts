export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
}

export interface TaskList {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  totalTasks: number;
  openTasks: number;
  completedTasks: number;
}

export interface TaskItem {
  id: number;
  listId: number;
  title: string;
  isCompleted: boolean;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TaskFilter = 'all' | 'open' | 'done';
export type ThemeMode = 'light' | 'dark';
