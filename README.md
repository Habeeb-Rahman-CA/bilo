<p align="center">
  <img src="public/bilo-icon-dark.png" width="120" height="120" alt="Bilo Logo">
</p>

<h1 align="center">Bilo</h1>

<p align="center">
  <strong>Minimalist, Keyboard-Driven Developer Project Management & Execution Workspace</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.1.6-06b6d4.svg?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Angular-21-dd0031.svg?style=flat-square" alt="Angular 21">
  <img src="https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Realtime-10b981.svg?style=flat-square" alt="Supabase">
  <img src="https://img.shields.io/badge/PWA-Installable-8b5cf6.svg?style=flat-square" alt="Installable PWA">
  <img src="https://img.shields.io/badge/keyboard--driven-100%25-f59e0b.svg?style=flat-square" alt="Keyboard Driven">
  <img src="https://img.shields.io/badge/license-MIT-64748b.svg?style=flat-square" alt="License">
</p>

---

## Overview

**Bilo** is a fast, distraction-free project management workspace built for software engineers and product teams. Designed around a crisp craft-paper aesthetic (Dark & Light modes) and full keyboard-first navigation, Bilo connects strategic planning directly to daily execution:

```text
Project → Goals & Objectives → Roadmap → Milestones & Releases → Sprints → Epics → Stories / Tasks / Subtasks → Execution
```

Bilo runs on a **network-only Supabase PostgreSQL + Realtime** architecture—every mutation persists directly to the cloud with Row-Level Security (RLS), live multi-user presence, instant state updates across collaborators, and interactive error recovery.

---

## Core Capabilities

### 1. Project Planning & Strategy (`02 PLANNING`)
- **Goals & Objectives**: Define measurable project goals with trackable objectives and automatic progress rollups.
- **Roadmap**: Visual timeline across milestones and epics with target dates, owners, status, and progress bars.
- **Milestones**: Track target dates, owners, progress, and linked epics/tasks.
- **Sprints / Iterations**: Create, start, and close sprints with sprint goals, progress tracking, sprint history, and automatic rollover of unfinished tasks.
- **Releases / Versions**: Group issues into versioned releases with target dates, release progress, and generated release notes.
- **Workload & Team Capacity**: Monitor assigned tasks, estimated hours, available capacity, and over-capacity warnings per team member.
- **Project Templates**: Spin up new workspaces from 6 presets (*Blank*, *Software Development*, *Angular*, *NestJS*, *Bug Tracking*, *Agile/Scrum*).

### 2. Daily Focus, My Work & Project Health (`01 TODAY`)
- **My Work**: Personal cross-project execution view grouping *Due Today*, *In Progress*, *Up Next*, *Overdue*, *Urgent / Blocked*, and *Recently Completed* tasks with a 5-card KPI strip and scope toggle (`Assigned to Me` ↔ `All Accessible Projects`).
- **Project Health & Analytics**: Live project health score, completion progress, velocity, cycle time, lead time, throughput, task aging, overdue/blocked trends, work distribution, and active risk alerts.

### 3. Developer-First Task Engine (`03 BACKLOG` & `04 BOARD`)
- **Hierarchy & Types**: Full `Epic → Story → Subtask` (`parent_task_id`) hierarchy with completion counts (e.g., `3/5 subtasks`), supporting *Epic*, *Story*, *Task*, and *Bug* types.
- **Task Dependencies**: Link tasks with `Blocks`, `Blocked by`, `Depends on`, `Related to`, and `Duplicate of` relationships.
- **Structured Acceptance Criteria**: Dedicated checkable acceptance criteria alongside rich Markdown descriptions.
- **Estimation & Time Tracking**: Story points, original estimate, remaining estimate, actual effort, and an interactive start/pause/stop work timer.
- **Recurring Tasks**: Daily, weekly, monthly, and custom recurrence schedules.
- **Custom Fields & Task Templates**: Project-scoped custom fields (*Text*, *Number*, *Boolean*, *Select*, *Multi-select*, *Date*, *User*, *URL*) plus reusable Bug and Feature templates.
- **Structured Search & Saved Views**: Query tasks with operators like `assignee:me priority:urgent status:"In Progress" type:bug label:frontend due:<2026-10-01`, and save reusable filtered/sorted views.
- **Collaboration & Audit Trail**: Real-time Supabase presence and live updates, `@user` mentions with notifications, chronological task activity timeline, and recoverable **Trash / Restore** with retention controls.

### 4. Schedule & Gantt Timeline (`05 CALENDAR`)
- **Monthly Calendar**: Visual deadline overview with a slide-out Schedule Drawer supporting drag-and-drop and touch scheduling.
- **Gantt / Timeline View**: Toggle with `V` to view task durations, dependencies, and milestones with drag-to-move and drag-to-resize scheduling.

### 5. Developer Integrations, Automation & Portability
- **GitHub / GitLab & CI/CD Integration**: Link branches, commits, and pull requests automatically by task key (e.g., `fix/BIL-104-auth`), and display build, test, and deployment statuses (*GitHub Actions*, *GitLab CI*, *Jenkins*, *Azure DevOps*).
- **Automation Engine (`WHEN / IF / THEN`)**: Automate workflow transitions and notifications (e.g., auto-archive on Done, alert admins on Urgent priority, move task to Done when a PR merges).
- **External REST API & Webhooks**: Supabase Edge Function (`supabase/functions/bilo-api`) exposing Projects, Tasks, and Comments endpoints authenticated via SHA-256 API keys, plus HMAC-SHA256 signed webhooks (`task.created`, `task.updated`, `task.completed`, `task.assigned`, `comment.created`).
- **Import & Export**: Styled multi-sheet Excel (`.xlsx`), CSV, JSON, and PDF reports, plus importers for **Jira**, **Linear**, **Trello**, and **GitHub Issues**.

### 6. Security, Auth & Permissions
- **Authentication**: Email/Password, Magic Link, **GitHub / Google / Microsoft OAuth**, password reset, email verification, **TOTP MFA/2FA**, active session revocation, and self-service account deletion.
- **Server-Side RBAC**: `Owner`, `Admin`, `Member`, and `Viewer` role matrix enforced both in the UI and server-side via PostgreSQL RLS policies, triggers, and RPCs (`get_project_role`, `has_project_permission`, `transfer_project_ownership`).

### 7. Installable PWA & Accessibility
- **PWA**: Installable on desktop and mobile with swipe task actions, mobile Kanban scroll-snap, camera attachments, Web Share Target, deep links, pull-to-refresh, and VAPID Web Push notifications with `Open` / `Mark Done` actions.
- **WCAG 2.1 AA**: Skip-to-main navigation, screen-reader live regions, modal focus trapping, verified color contrast, reduced-motion support, and full keyboard alternatives for Kanban drag-and-drop.

---

## Workspaces Overview

Bilo organizes all functionality into **7 sequential workspaces**, accessible from the sidebar or directly via keys `1`–`7` (or `G` chords):

| Workspace | Key | Chord | Focus |
| :--- | :---: | :---: | :--- |
| **01 TODAY** | `1` | `G` → `T` | Personal **My Work** stream (`V` toggles to Project **Overview & Health**). |
| **02 PLANNING** | `2` | `G` → `P` | Goals, Roadmap, Milestones, Releases, Sprints, and Team Workload/Capacity. |
| **03 BACKLOG** | `3` | `G` → `L` | Filterable backlog table, Saved Views, bulk actions, and structured query search. |
| **04 BOARD** | `4` | `G` → `B` | Drag-and-drop & keyboard-driven Kanban pipeline with custom workflow columns. |
| **05 CALENDAR** | `5` | `G` → `C` | Monthly schedule calendar (`V` toggles to interactive **Gantt Timeline**). |
| **06 ARCHIVE** | `6` | `G` → `A` | Completed task history, activity audit trail, Trash/Restore, and Excel/CSV/JSON/PDF exports. |
| **07 SETTINGS** | `7` | `G` → `S` | Workflow rules, RBAC team access, Custom Fields, Templates, Automations, Git/CI, API & Webhooks, Diagnostics, and Account/MFA. |

---

## Keyboard Shortcuts Reference

Every visible on-screen control in Bilo is keyboard-accessible. Press `?` anywhere to open the interactive shortcuts guide.

### Navigation & Top Bar
| Shortcut | Action |
| :--- | :--- |
| <kbd>1</kbd> – <kbd>7</kbd> | Jump directly to workspaces `01 TODAY` through `07 SETTINGS` |
| <kbd>G</kbd> then <kbd>T/P/L/B/C/A/S</kbd> | Go-To chord navigation with live chord HUD |
| <kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> | Open **Command Palette** (search tasks, switch workspaces, run commands) |
| <kbd>/</kbd> | Focus active view search/filter input |
| <kbd>W</kbd> | Toggle **Project Workspace Switcher** |
| <kbd>I</kbd> | Toggle **Notifications Center** |
| <kbd>U</kbd> | Toggle **User Profile & Theme Menu** |
| <kbd>R</kbd> | **Refresh** workspace data |
| <kbd>[</kbd> | Collapse / expand sidebar |
| <kbd>T</kbd> | Toggle Dark / Light theme |
| <kbd>?</kbd> | Open **Keyboard Shortcuts Modal** |
| <kbd>Esc</kbd> | Close active modal, drawer, or popover |

### Task Creation, Lists & Execution
| Shortcut | Action |
| :--- | :--- |
| <kbd>N</kbd> or <kbd>C</kbd> | Create **New Task** |
| <kbd>Shift</kbd> + <kbd>N</kbd> | Create **New Project** |
| <kbd>V</kbd> | Toggle view mode (`My Work ↔ Overview` in Today, `Calendar ↔ Gantt` in Calendar) |
| <kbd>M</kbd> | Toggle My Work scope (`Assigned to Me ↔ All Accessible Projects`) |
| <kbd>J</kbd> / <kbd>K</kbd> | Move focus down / up in **My Work** & **Backlog** lists |
| <kbd>Enter</kbd> | Open focused task details |
| <kbd>D</kbd> | Mark focused task **Done** |
| <kbd>X</kbd> | Toggle selection on focused Backlog row |
| <kbd>Shift</kbd> + <kbd>←</kbd> / <kbd>→</kbd> / <kbd>D</kbd> | Move focused Kanban card left, right, or mark Done |
| <kbd>Backspace</kbd> | Return from any Settings sub-section to Settings Overview |

---

## Project Architecture

```text
bilo/
├── src/app/
│   ├── core/
│   │   ├── models/              # Domain models (Project, Task, Planning, Workflow, etc.)
│   │   ├── services/
│   │   │   ├── auth/            # AuthService, SupabaseService, RealtimeService
│   │   │   ├── project/         # ProjectService, TaskService, WorkflowService, PlanningService,
│   │   │   │                    #   CustomFieldService, AutomationService, SavedViewService
│   │   │   ├── integrations/    # GitIntegrationService, WebhookService, ImportExportService
│   │   │   ├── platform/        # ErrorMonitorService, PushNotificationService, PwaInstallService
│   │   │   └── ui/              # WorkspaceService, KeyboardShortcutService, ThemeService, A11yAnnouncerService
│   │   └── utils/               # Pure utilities grouped by task/, project/, security/, ui/
│   ├── shared/components/
│   │   ├── ui/                  # Reusable UI Kit (ui-dialog, ui-button, ui-tabs, ui-chip, ui-checkbox, ui-dropdown, etc.)
│   │   ├── modals/              # Task detail/create, Project/Access, Shortcuts, Activity, Error details
│   │   └── panels/              # My Work, Project Analytics/Health, Planning panels
│   └── features/                # Standalone workspace views: today, planning, backlog, tasks, calendar, archive, settings, landing
├── supabase/
│   ├── migrations/              # PostgreSQL schema, RLS policies, RBAC RPCs, webhooks, automations
│   └── functions/bilo-api/      # External REST API Edge Function (Deno)
├── e2e/                         # Playwright end-to-end test suites
├── public/                      # PWA manifest, service worker (sw.js), icons
└── .github/workflows/ci-cd.yml  # Lint → Unit Tests → Build → E2E → Deploy pipeline
```

---

## Local Development

### Prerequisites
- **Node.js** v20+ and **npm** v10+
- A **Supabase** project (URL + Anon Key) for authentication, PostgreSQL persistence, and Realtime

### 1. Install Dependencies
```bash
git clone https://github.com/Habeeb-Rahman-CA/bilo.git
cd bilo
npm install
```

### 2. Configure Environment
Update [src/environments/environment.development.ts](src/environments/environment.development.ts) (and `environment.ts` for production) with your Supabase credentials:
- `supabaseUrl`
- `supabaseAnonKey`

Apply the SQL migrations in `supabase/migrations/` to your Supabase database.

### 3. Run Locally
```bash
npm start
```
Open `http://localhost:4200` in your browser.

### 4. Available Scripts
| Script | Description |
| :--- | :--- |
| `npm start` | Start Angular dev server (`http://localhost:4200`) |
| `npm run build` | Production build to `dist/bilo` |
| `npm run lint` | TypeScript strict type-check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit test suite (63 test files, 500+ tests) |
| `npm run test:coverage` | Run Vitest with coverage report |
| `npm run test:e2e` | Run Playwright end-to-end test suite |
| `npm run format:check` | Check formatting with Prettier |

---

## License

Bilo is open-source software licensed under the **MIT License**. Built by the **Bilet** team.
