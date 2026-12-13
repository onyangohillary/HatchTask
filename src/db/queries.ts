import crypto from 'crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { lists, tasks, users } from './schema.ts';

export interface ListSummary {
  id: number;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  totalTasks: number;
  openTasks: number;
  completedTasks: number;
}

export interface TaskRecord {
  id: number;
  listId: number;
  title: string;
  isCompleted: boolean;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export async function findUserByEmail(emailLower: string) {
  try {
    const [existing] = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        passwordHash: users.passwordHash,
        authProvider: users.authProvider,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${emailLower}`)
      .limit(1);
    return existing ?? null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createLocalUser(
  emailLower: string,
  passwordHash: string,
  displayName?: string | null,
) {
  try {
    const existing = await findUserByEmail(emailLower);
    if (existing) {
      return null;
    }

    const uid = `local:${crypto.randomUUID()}`;
    const cleanName = displayName?.trim() || null;
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: emailLower,
        displayName: cleanName,
        passwordHash,
        authProvider: 'email',
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
      });

    return created;
  } catch (error) {
    console.error('Database user registration failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  try {
    const cleanName = displayName?.trim() || null;
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: cleanName,
        authProvider: uid.startsWith('local:') ? 'email' : 'firebase',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(cleanName ? { displayName: cleanName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getListsWithCounts(userId: number): Promise<ListSummary[]> {
  try {
    const userLists = await db
      .select({
        id: lists.id,
        name: lists.name,
        description: lists.description,
        createdAt: lists.createdAt,
        updatedAt: lists.updatedAt,
      })
      .from(lists)
      .where(eq(lists.userId, userId))
      .orderBy(asc(lists.createdAt), asc(lists.id));

    const taskCounts = await db
      .select({
        listId: tasks.listId,
        total: sql<number>`count(*)::int`,
        open: sql<number>`count(*) filter (where ${tasks.isCompleted} = false)::int`,
        completed: sql<number>`count(*) filter (where ${tasks.isCompleted} = true)::int`,
      })
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .groupBy(tasks.listId);

    const countMap = new Map<number, { total: number; open: number; completed: number }>();
    for (const row of taskCounts) {
      countMap.set(row.listId, {
        total: Number(row.total) || 0,
        open: Number(row.open) || 0,
        completed: Number(row.completed) || 0,
      });
    }

    return userLists.map((list) => {
      const counts = countMap.get(list.id) ?? { total: 0, open: 0, completed: 0 };
      return {
        ...list,
        totalTasks: counts.total,
        openTasks: counts.open,
        completedTasks: counts.completed,
      };
    });
  } catch (error) {
    console.error('Failed to fetch lists with counts:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createList(
  userId: number,
  name: string,
  description: string | null,
): Promise<ListSummary> {
  try {
    const [created] = await db
      .insert(lists)
      .values({
        userId,
        name,
        description,
      })
      .returning({
        id: lists.id,
        name: lists.name,
        description: lists.description,
        createdAt: lists.createdAt,
        updatedAt: lists.updatedAt,
      });

    return {
      ...created,
      totalTasks: 0,
      openTasks: 0,
      completedTasks: 0,
    };
  } catch (error) {
    console.error('Failed to create list:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateList(
  userId: number,
  listId: number,
  name: string,
  description: string | null,
) {
  try {
    const [updated] = await db
      .update(lists)
      .set({
        name,
        description,
        updatedAt: new Date(),
      })
      .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
      .returning({
        id: lists.id,
        name: lists.name,
        description: lists.description,
        createdAt: lists.createdAt,
        updatedAt: lists.updatedAt,
      });

    return updated ?? null;
  } catch (error) {
    console.error('Failed to update list:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteList(userId: number, listId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
      .returning({ id: lists.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete list:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getTasksForList(
  userId: number,
  listId: number,
): Promise<{ list: { id: number; name: string; description: string | null }; tasks: TaskRecord[] } | null> {
  try {
    const [list] = await db
      .select({
        id: lists.id,
        name: lists.name,
        description: lists.description,
      })
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, userId)));

    if (!list) {
      return null;
    }

    const rows = await db
      .select({
        id: tasks.id,
        listId: tasks.listId,
        title: tasks.title,
        isCompleted: tasks.isCompleted,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
      })
      .from(tasks)
      .where(and(eq(tasks.listId, listId), eq(tasks.userId, userId)))
      .orderBy(desc(tasks.createdAt), desc(tasks.id));

    return { list, tasks: rows };
  } catch (error) {
    console.error('Failed to fetch tasks for list:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createTask(
  userId: number,
  listId: number,
  title: string,
  dueDate: string | null,
): Promise<TaskRecord | null> {
  try {
    const [list] = await db
      .select({ id: lists.id })
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, userId)));

    if (!list) {
      return null;
    }

    const [created] = await db
      .insert(tasks)
      .values({
        userId,
        listId,
        title,
        dueDate,
        isCompleted: false,
      })
      .returning({
        id: tasks.id,
        listId: tasks.listId,
        title: tasks.title,
        isCompleted: tasks.isCompleted,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
      });

    return created;
  } catch (error) {
    console.error('Failed to create task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateTask(
  userId: number,
  taskId: number,
  updates: { title?: string; isCompleted?: boolean; dueDate?: string | null },
): Promise<TaskRecord | null> {
  try {
    const [updated] = await db
      .update(tasks)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning({
        id: tasks.id,
        listId: tasks.listId,
        title: tasks.title,
        isCompleted: tasks.isCompleted,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
      });

    return updated ?? null;
  } catch (error) {
    console.error('Failed to update task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteTask(userId: number, taskId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function clearCompletedTasks(
  userId: number,
  listId: number,
): Promise<number | null> {
  try {
    const [list] = await db
      .select({ id: lists.id })
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, userId)));

    if (!list) {
      return null;
    }

    const deleted = await db
      .delete(tasks)
      .where(
        and(
          eq(tasks.listId, listId),
          eq(tasks.userId, userId),
          eq(tasks.isCompleted, true),
        ),
      )
      .returning({ id: tasks.id });

    return deleted.length;
  } catch (error) {
    console.error('Failed to clear completed tasks:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
