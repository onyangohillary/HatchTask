# HatchTask — Full-Stack To-Do List Workspace

HatchTask is a responsive, database-backed full-stack task management web application with multi-list organization, user authentication, per-user data isolation, live search and status filtering, due date tracking, and light/dark mode support.

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React
- **Backend**: Node.js, Express (`server.ts`)
- **Database**: PostgreSQL (Cloud SQL) with Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`)
- **Authentication**: Firebase Authentication (`firebase` client SDK + `firebase-admin` ID token verification)

## Features Implemented

- **Authentication & Route Protection**:
  - Google Sign-In (`signInWithPopup`) and Email/Password login and registration flows.
  - Password visibility toggles, inline client-side validation, loading indicators, and accessible error banners.
  - Session persistence across refreshes via Firebase Auth, with automatic redirects between `/login` / `/register` and the protected workspace.
  - Every `/api/*` endpoint verifies a short-lived Firebase ID token via `firebase-admin` (`Authorization: Bearer <token>`).
- **List Management**:
  - Create, rename, edit descriptions, and delete lists (with confirmation modal).
  - Real-time open-task count per list and workspace-wide completion progress.
  - Strict server-side ownership enforcement (`user_id` checked on all reads, updates, and deletes).
- **Task Management**:
  - Create tasks with optional due dates (`YYYY-MM-DD`) and overdue indicators.
  - Toggle task completion (`Open` ↔ `Done`), inline edit title/due date, and delete individual tasks.
  - Filter tasks by **All**, **Open**, or **Done**, search within the active list, and bulk-remove completed items via **Clear Completed**.
- **Design & Accessibility**:
  - Responsive desktop sidebar and mobile slide-over navigation.
  - Persistent Light and Dark theme switch.
  - Keyboard-accessible controls, visible focus states, and tabular numerals for counters.

## Project Structure

- `server.ts` — Express server, validated REST API (`/api/me`, `/api/lists`, `/api/tasks`), and Vite dev/prod serving
- `src/db/schema.ts` — PostgreSQL Drizzle schema (`users`, `lists`, `tasks` with foreign keys and indexes)
- `src/db/index.ts` — Lazy `pg.Pool` connection pool using `SQL_*` environment variables
- `src/db/queries.ts` — Parameterized, user-scoped Drizzle query layer
- `src/db/drizzle.config.ts` — Drizzle Kit push configuration
- `src/middleware/auth.ts` — Express middleware verifying Firebase ID tokens
- `src/lib/firebase.ts` & `src/lib/firebase-admin.ts` — Client and server Firebase SDK initialization
- `src/components/` — `AuthScreen`, `Sidebar`, `TaskWorkspace`, `ListModal`, `ConfirmDialog`

## Environment Variable Configuration

Copy `.env.example` or configure the following runtime variables (automatically injected when running in AI Studio):

- `SQL_HOST` — PostgreSQL host or Unix socket directory
- `SQL_USER` — PostgreSQL application read/write user
- `SQL_PASSWORD` — PostgreSQL application user password
- `SQL_DB_NAME` — PostgreSQL database name
- `SQL_ADMIN_USER` — PostgreSQL admin user (used by Drizzle Kit schema push)
- `SQL_ADMIN_PASSWORD` — PostgreSQL admin password
- `PORT` — Server port (defaults to `3000`)

Firebase client/project configuration is loaded from `firebase-applet-config.json`.

## Installation & Database Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Push the PostgreSQL schema via Drizzle Kit:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts --force
   ```

## Local Development & Production Build

- Start the full-stack development server (Express + Vite middleware on port `3000`):
  ```bash
  npm run dev
  ```
- Type-check the codebase:
  ```bash
  npm run lint
  ```
- Build the frontend bundle and run the production server:
  ```bash
  npm run build
  npm start
  ```

## Known Limitations

- **Database Hosting**: This project uses PostgreSQL via Cloud SQL with Drizzle ORM rather than external Supabase hosting.
- **Guest Account**: Use the **Continue with Guest Account** button on the sign-in screen to enter a pre-seeded PostgreSQL guest workspace (`demo@hatchtask.app`) with sample lists and tasks without any hardcoded passwords, or register your own account / sign in with Google.

