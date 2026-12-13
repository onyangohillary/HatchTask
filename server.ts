import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  clearSessionCookie,
  hashPassword,
  parseSessionCookie,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './src/lib/session.ts';
import {
  clearCompletedTasks,
  createList,
  createLocalUser,
  createTask,
  deleteList,
  deleteTask,
  findUserByEmail,
  getListsWithCounts,
  getOrCreateDemoUser,
  getOrCreateUser,
  getTasksForList,
  updateList,
  updateTask,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT']) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

function parsePositiveId(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string') return null;
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  return trimmed;
}

function normalizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'HatchTask') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function parseDueDate(value: unknown): { valid: boolean; value: string | null } {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: null };
  }
  if (typeof value !== 'string') {
    return { valid: false, value: null };
  }
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { valid: false, value: null };
  }
  return { valid: true, value: trimmed };
}

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
  return getOrCreateUser(uid, email, displayName);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(400).json({ error: 'Invalid request origin.' });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const displayName = normalizeOptionalText(req.body?.displayName, 100);
    const passwordHash = hashPassword(password);
    const created = await createLocalUser(email, passwordHash, displayName);
    if (!created) {
      res.status(409).json({
        error: 'An account with this email already exists. Try signing in instead.',
      });
      return;
    }

    const token = signSessionToken({
      uid: created.uid,
      email: created.email,
      name: created.displayName,
    });
    setSessionCookie(req, res, token);

    res.status(201).json({
      token,
      user: created,
    });
  } catch (error) {
    console.error('Error in POST /api/auth/register:', error);
    res.status(500).json({ error: 'Unable to register account. Please try again.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(400).json({ error: 'Invalid request origin.' });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password || password.length > 128) {
      res.status(400).json({ error: 'Please enter both your email address and password.' });
      return;
    }

    const existing = await findUserByEmail(email);
    if (!existing) {
      res.status(401).json({
        error: 'Invalid email or password. Please check your credentials and try again.',
      });
      return;
    }

    if (!existing.passwordHash) {
      res.status(401).json({
        error:
          existing.authProvider === 'demo'
            ? 'Use the "Continue with Guest Account" button to sign in to the guest account.'
            : 'This email is registered with Google Sign-In. Click "Continue with Google".',
      });
      return;
    }

    if (!verifyPassword(password, existing.passwordHash)) {
      res.status(401).json({
        error: 'Invalid email or password. Please check your credentials and try again.',
      });
      return;
    }

    const token = signSessionToken({
      uid: existing.uid,
      email: existing.email,
      name: existing.displayName,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: {
        id: existing.id,
        uid: existing.uid,
        email: existing.email,
        displayName: existing.displayName,
      },
    });
  } catch (error) {
    console.error('Error in POST /api/auth/login:', error);
    res.status(500).json({ error: 'Unable to sign in. Please try again.' });
  }
});

app.get('/api/auth/session', async (req: Request, res: Response) => {
  try {
    const cookieToken = parseSessionCookie(req);
    if (!cookieToken) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const payload = verifySessionToken(cookieToken);
    if (!payload) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false, user: null });
      return;
    }

    const user = await getOrCreateUser(payload.uid, payload.email, payload.name);
    const refreshedToken = signSessionToken({
      uid: user.uid,
      email: user.email,
      name: user.displayName,
    });
    setSessionCookie(req, res, refreshedToken);

    res.json({
      authenticated: true,
      token: refreshedToken,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      },
    });
  } catch (error) {
    console.error('Error in GET /api/auth/session:', error);
    res.status(500).json({ error: 'Unable to verify session.' });
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  if (!isSameOriginOrCustomHeader(req)) {
    res.status(400).json({ error: 'Invalid request origin.' });
    return;
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/demo', async (req: Request, res: Response) => {
  try {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(400).json({ error: 'Invalid request origin.' });
      return;
    }

    const demoUser = await getOrCreateDemoUser();
    const token = signSessionToken({
      uid: demoUser.uid,
      email: demoUser.email,
      name: demoUser.displayName,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: demoUser,
    });
  } catch (error) {
    console.error('Error in POST /api/auth/demo:', error);
    res.status(500).json({ error: 'Unable to sign in to guest account. Please try again.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveCurrentUser(req);
    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      },
    });
  } catch (error) {
    console.error('Error in GET /api/me:', error);
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

app.get('/api/lists', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveCurrentUser(req);
    const lists = await getListsWithCounts(user.id);
    res.json({ lists });
  } catch (error) {
    console.error('Error in GET /api/lists:', error);
    res.status(500).json({ error: 'Unable to load task lists.' });
  }
});

app.post('/api/lists', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const name = normalizeText(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'List name is required (1-100 characters).' });
      return;
    }
    const description = normalizeOptionalText(req.body?.description, 500);
    const user = await resolveCurrentUser(req);
    const list = await createList(user.id, name, description);
    res.status(201).json({ list });
  } catch (error) {
    console.error('Error in POST /api/lists:', error);
    res.status(500).json({ error: 'Unable to create task list.' });
  }
});

app.patch('/api/lists/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const listId = parsePositiveId(req.params['id']);
    if (!listId) {
      res.status(400).json({ error: 'Invalid list ID.' });
      return;
    }
    const name = normalizeText(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'List name is required (1-100 characters).' });
      return;
    }
    const description = normalizeOptionalText(req.body?.description, 500);
    const user = await resolveCurrentUser(req);
    const updated = await updateList(user.id, listId, name, description);
    if (!updated) {
      res.status(404).json({ error: 'Task list not found.' });
      return;
    }
    res.json({ list: updated });
  } catch (error) {
    console.error('Error in PATCH /api/lists/:id:', error);
    res.status(500).json({ error: 'Unable to update task list.' });
  }
});

app.delete('/api/lists/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const listId = parsePositiveId(req.params['id']);
    if (!listId) {
      res.status(400).json({ error: 'Invalid list ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const deleted = await deleteList(user.id, listId);
    if (!deleted) {
      res.status(404).json({ error: 'Task list not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error in DELETE /api/lists/:id:', error);
    res.status(500).json({ error: 'Unable to delete task list.' });
  }
});

app.get('/api/lists/:id/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const listId = parsePositiveId(req.params['id']);
    if (!listId) {
      res.status(400).json({ error: 'Invalid list ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const result = await getTasksForList(user.id, listId);
    if (!result) {
      res.status(404).json({ error: 'Task list not found.' });
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Error in GET /api/lists/:id/tasks:', error);
    res.status(500).json({ error: 'Unable to load tasks.' });
  }
});

app.post('/api/lists/:id/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const listId = parsePositiveId(req.params['id']);
    if (!listId) {
      res.status(400).json({ error: 'Invalid list ID.' });
      return;
    }
    const title = normalizeText(req.body?.title, 300);
    if (!title) {
      res.status(400).json({ error: 'Task description is required (1-300 characters).' });
      return;
    }
    const dueDateParsed = parseDueDate(req.body?.dueDate);
    if (!dueDateParsed.valid) {
      res.status(400).json({ error: 'Invalid due date format (expected YYYY-MM-DD).' });
      return;
    }

    const user = await resolveCurrentUser(req);
    const task = await createTask(user.id, listId, title, dueDateParsed.value);
    if (!task) {
      res.status(404).json({ error: 'Task list not found.' });
      return;
    }
    res.status(201).json({ task });
  } catch (error) {
    console.error('Error in POST /api/lists/:id/tasks:', error);
    res.status(500).json({ error: 'Unable to create task.' });
  }
});

app.post(
  '/api/lists/:id/clear-completed',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const listId = parsePositiveId(req.params['id']);
      if (!listId) {
        res.status(400).json({ error: 'Invalid list ID.' });
        return;
      }
      const user = await resolveCurrentUser(req);
      const removedCount = await clearCompletedTasks(user.id, listId);
      if (removedCount === null) {
        res.status(404).json({ error: 'Task list not found.' });
        return;
      }
      res.json({ removedCount });
    } catch (error) {
      console.error('Error in POST /api/lists/:id/clear-completed:', error);
      res.status(500).json({ error: 'Unable to clear completed tasks.' });
    }
  },
);

app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const taskId = parsePositiveId(req.params['id']);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const updates: { title?: string; isCompleted?: boolean; dueDate?: string | null } = {};

    if ('title' in (req.body ?? {})) {
      const title = normalizeText(req.body.title, 300);
      if (!title) {
        res.status(400).json({ error: 'Task description must be 1-300 characters.' });
        return;
      }
      updates.title = title;
    }

    if ('isCompleted' in (req.body ?? {})) {
      if (typeof req.body.isCompleted !== 'boolean') {
        res.status(400).json({ error: 'isCompleted must be a boolean.' });
        return;
      }
      updates.isCompleted = req.body.isCompleted;
    }

    if ('dueDate' in (req.body ?? {})) {
      const dueDateParsed = parseDueDate(req.body.dueDate);
      if (!dueDateParsed.valid) {
        res.status(400).json({ error: 'Invalid due date format (expected YYYY-MM-DD).' });
        return;
      }
      updates.dueDate = dueDateParsed.value;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'No valid update fields provided.' });
      return;
    }

    const user = await resolveCurrentUser(req);
    const task = await updateTask(user.id, taskId, updates);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ task });
  } catch (error) {
    console.error('Error in PATCH /api/tasks/:id:', error);
    res.status(500).json({ error: 'Unable to update task.' });
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const taskId = parsePositiveId(req.params['id']);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = await resolveCurrentUser(req);
    const deleted = await deleteTask(user.id, taskId);
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error in DELETE /api/tasks/:id:', error);
    res.status(500).json({ error: 'Unable to delete task.' });
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
