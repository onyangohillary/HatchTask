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

export async function getOrCreateDemoUser() {
  const demoUid = 'local:demo-account';
  const demoEmail = 'demo@hatchtask.app';
  const demoName = 'Guest Account';

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
        })
        .from(users)
        .where(eq(users.uid, demoUid))
        .limit(1);

      if (existing) {
        if (existing.displayName !== demoName) {
          const [updated] = await tx
            .update(users)
            .set({ displayName: demoName, updatedAt: new Date() })
            .where(eq(users.id, existing.id))
            .returning({
              id: users.id,
              uid: users.uid,
              email: users.email,
              displayName: users.displayName,
            });
          return updated ?? { ...existing, displayName: demoName };
        }
        return existing;
      }

      const [created] = await tx
        .insert(users)
        .values({
          uid: demoUid,
          email: demoEmail,
          displayName: demoName,
          passwordHash: null,
          authProvider: 'demo',
        })
        .onConflictDoNothing({ target: users.uid })
        .returning({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
        });

      const userRecord =
        created ??
        (
          await tx
            .select({
              id: users.id,
              uid: users.uid,
              email: users.email,
              displayName: users.displayName,
            })
            .from(users)
            .where(eq(users.uid, demoUid))
            .limit(1)
        )[0];

      if (!userRecord) {
        throw new Error('Unable to initialize guest account.');
      }

      const existingLists = await tx
        .select({ id: lists.id })
        .from(lists)
        .where(eq(lists.userId, userRecord.id))
        .limit(1);

      if (existingLists.length === 0) {
        const today = new Date();
        const formatOffsetDate = (offsetDays: number) => {
          const d = new Date(today);
          d.setDate(d.getDate() + offsetDays);
          return d.toISOString().slice(0, 10);
        };

        const [gettingStartedList, sprintList] = await tx
          .insert(lists)
          .values([
            {
              userId: userRecord.id,
              name: 'Getting Started',
              description: 'Sample tasks to explore your HatchTask workspace',
            },
            {
              userId: userRecord.id,
              name: 'Weekly Sprint',
              description: 'Example checklist for upcoming team milestones',
            },
          ])
          .returning({ id: lists.id });

        if (gettingStartedList && sprintList) {
          await tx.insert(tasks).values([
            {
              userId: userRecord.id,
              listId: gettingStartedList.id,
              title: 'Try filtering tasks by All, Open, or Done',
              isCompleted: true,
              dueDate: null,
            },
            {
              userId: userRecord.id,
              listId: gettingStartedList.id,
              title: 'Double-click any task to edit its title or due date',
              isCompleted: false,
              dueDate: formatOffsetDate(2),
            },
            {
              userId: userRecord.id,
              listId: gettingStartedList.id,
              title: 'Create a new task list from the left sidebar',
              isCompleted: false,
              dueDate: formatOffsetDate(5),
            },
            {
              userId: userRecord.id,
              listId: sprintList.id,
              title: 'Publish release checklist to engineering channel',
              isCompleted: true,
              dueDate: formatOffsetDate(-1),
            },
            {
              userId: userRecord.id,
              listId: sprintList.id,
              title: 'Review Q4 launch readiness items',
              isCompleted: false,
              dueDate: formatOffsetDate(3),
            },
          ]);
        }
      }

      return userRecord;
    });
  } catch (error) {
    console.error('Failed to initialize demo user:', error);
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
