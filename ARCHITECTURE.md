# Bilo — System Architecture (`v2.0.37`)

## 0. Conceptual Domain Model & Product Scope

```text
BILO
│
├── PROJECT
│   ├── Goals / Objectives
│   ├── Roadmap
│   ├── Milestones
│   ├── Releases
│   ├── Sprints
│   ├── Epics
│   ├── Tasks
│   │   ├── Subtasks
│   │   ├── Dependencies
│   │   ├── Comments
│   │   ├── Attachments
│   │   ├── Activity
│   │   ├── Estimates
│   │   ├── Labels
│   │   └── Custom Fields
│   └── Analytics / Health
│
└── Execution Views
    ├── Kanban
    ├── Backlog
    ├── Calendar
    ├── Timeline
    └── My Work
```

### Product Non-Goals (Intentional Focus Boundaries)
Bilo is deliberately focused on **minimalist, developer-first project management**. The following generic all-in-one capabilities are **out of scope**:
- Chat / instant messaging
- Whiteboards / diagramming suites
- Large wiki / document suites
- CRM, Invoicing, or Expense management
- HR or Time-off management
- Heavy BI reporting suites or generic third-party widget ecosystems

---

## 1. High-Level System Architecture

Bilo is a client-side **Angular 21 Standalone SPA / PWA** backed by **Supabase PostgreSQL**, **Supabase Auth**, **Supabase Realtime**, **Supabase Storage**, and **Supabase Edge Functions** (`bilo-api`).

```mermaid
flowchart TB
    subgraph Client["Angular 21 SPA / PWA (Browser & Mobile)"]
        UI["Workspaces UI (Today, Backlog, Kanban, Calendar/Gantt, Archive, Settings, Planning)"]
        Signals["Reactive Signals State (ProjectService, TaskService, WorkflowService, PlanningService)"]
        Engines["Domain Engines (AutomationService, WebhookService, RealtimeService, ErrorMonitorService)"]
        SW["Service Worker (sw.js — App Shell, VAPID Push Actions, Share Target, Deep Links)"]
    end

    subgraph Supabase["Supabase Cloud Platform"]
        Auth["Supabase Auth (Email, Magic Link, GitHub/Google/Microsoft OAuth, TOTP MFA)"]
        PG["PostgreSQL + Row-Level Security (RBAC Matrix & Triggers)"]
        RT["Supabase Realtime (postgres_changes & Presence)"]
        Storage["Supabase Storage (Avatars & Attachments)"]
        Edge["Edge Function: bilo-api (Projects, Tasks & Comments REST API)"]
    end

    subgraph External["External Developer Systems"]
        Git["GitHub / GitLab (Branches, PRs, Commits, CI/CD)"]
        Hooks["Outbound Webhook Receivers (HMAC-SHA256 Signed)"]
    end

    UI <--> Signals
    Signals <--> Engines
    UI <--> SW
    Signals -->|Direct Network-Only HTTPS| PG
    Signals -->|Auth & MFA| Auth
    Signals <-->|WebSocket Sync & Presence| RT
    Signals -->|Media Uploads| Storage
    Engines -->|Signed HTTP POST| Hooks
    Edge -->|Service Role + API Key SHA-256| PG
    Edge -->|Signed HTTP POST| Hooks
    Git -.->|Branch/PR/CI Metadata & Linking| Signals
```

---

## 2. Frontend Architecture & Folder Map

```text
src/app/
├── core/
│   ├── models/                # Domain interfaces & types (+ index.ts)
│   ├── services/
│   │   ├── auth/              # AuthService, SupabaseService, RealtimeService
│   │   ├── project/           # ProjectService, TaskService, WorkflowService, PlanningService, SavedViewService, TimeTrackerService
│   │   ├── integrations/      # AutomationService, WebhookService, PortabilityService, ExcelExportService
│   │   ├── platform/          # PushNotificationService, PwaInstallService, UpdateService, ErrorMonitorService, GlobalErrorHandler, A11yAnnouncerService
│   │   └── ui/                # WorkspaceService, ThemeService, ToastService, ProgressService, TaskShareService
│   ├── utils/
│   │   ├── task/              # task-key, task-query, task-templates, recurrence, mention, label, attachment, my-work
│   │   ├── project/           # analytics, project-templates, git-integration, automation-engine, portability
│   │   ├── security/          # permissions, invite-token, auth-error, rate-limiter, data-validator
│   │   └── ui/                # a11y, clipboard, date, image-compressor, modal-stack, pwa-deeplink, uuid
│   └── workers/               # excel-export.worker.ts
├── features/                  # 1 folder per workspace/page (today, backlog, tasks, calendar, archive, settings, planning, projects, auth, landing, maintenance)
└── shared/
    ├── components/
    │   ├── modals/            # All modal dialogs
    │   ├── panels/            # gantt-timeline, my-work-panel, project-analytics-panel
    │   └── ui/                # Reusable UI primitives (select, date-picker, color-picker, rich-editor, command-palette, etc.)
    └── directives/            # lazy-image.directive.ts
```

Path aliases (`@core/*`, `@shared/*`, `@features/*`) and barrel `index.ts` exports are configured in `tsconfig.json`.

- **Framework**: Angular 21 (`@angular/core`, standalone components, zoneless-ready Signals, `withHashLocation()`).
- **Workspaces (`WorkspaceService`)**:
  - `01 TODAY`: Focus dashboard, Project Analytics (velocity, cycle/lead time, throughput, aging, blocked count), Workload & Team Capacity.
  - `02 BACKLOG`: Searchable/filterable table with structured query language (`assignee:me priority:urgent`), Saved Views, and batch operations.
  - `03 TASKS`: Drag-and-drop Kanban board (`@angular/cdk/drag-drop`), mobile scroll-snap columns, and touch swipe task actions.
  - `04 CALENDAR`: Month Calendar and interactive Gantt / Timeline view (drag-to-move, drag-to-resize, milestones, SVG dependency arrows).
  - `05 ARCHIVE`: Completed tasks, CSV/Excel/JSON/PDF export, Jira/Linear/Trello/GitHub Issues import, and recoverable Trash Bin with retention policy.
  - `06 SETTINGS`: Workspace metadata, Status Workflow & transitions, Custom Fields, Push Notifications, RBAC Permissions Matrix, Account & Security, API & Webhooks, WHEN/IF/THEN Automation Engine, and Monitoring & Diagnostics.
  - `07 PLANNING`: Project Goals & Objectives, Roadmap (Timeline & Quarters), Milestones, Epics Hierarchy, Sprints/Iterations, and Releases/Versions.

---

## 3. Network-Only Synchronization & Realtime Collaboration

> **Architecture Decision (since `v1.3.0`)**: Bilo intentionally removed local offline mutation queues (`SyncService`) in favor of a **strict Network-Only persistence model** paired with **Supabase Realtime** and **retryable error recovery**.

```mermaid
sequenceDiagram
    participant UserA as User A (Browser)
    participant TaskSvc as TaskService
    participant ErrMon as ErrorMonitorService
    participant PG as Supabase PostgreSQL
    participant RT as Supabase Realtime
    participant UserB as User B (Browser)

    UserA->>TaskSvc: Update task (BIL-102 -> In Review)
    TaskSvc->>PG: Direct HTTPS UPDATE (RLS enforced)
    alt Network / DB Error
        PG-->>TaskSvc: Error (e.g. 504 / RLS)
        TaskSvc->>ErrMon: captureSyncFailure("BIL-102", "UPDATE_TASK", retryFn)
        ErrMon-->>UserA: Banner: "Sync failed — BIL-102 UPDATE_TASK — Retry / View details"
    else Success
        PG-->>TaskSvc: 200 OK
        PG->>RT: Broadcast postgres_changes event
        RT->>UserB: Live state update + Presence indicator
    end
```

- **Read Cache**: Lightweight `localStorage` snapshots speed up initial paint; all writes require active connectivity (`SupabaseService.isOnline()`).
- **Network Loss UX**: When `navigator.onLine` drops, the top bar surfaces a `NO NETWORK` badge with a one-click `Retry` connectivity probe.
- **Failed Write Recovery**: `ErrorMonitorService` captures failed `CREATE_TASK` / `UPDATE_TASK` calls and presents an actionable banner (`Sync failed — BIL-102 UPDATE_TASK — Retry / View details`).

---

## 4. Workflow Engine & Automation Engine (WHEN / IF / THEN)

```mermaid
flowchart LR
    Event["Task Event (Created / Status / Priority / Assignee / PR Merged / Comment)"]
    WF["WorkflowService Transition Guard (allow_all or allowed_transitions)"]
    Auto["AutomationService Rule Matcher (WHEN + IF conditions)"]
    Act["THEN Actions (Set Status, Archive, Assign, Add Label, Notify Reporter/Admin/Assignee)"]
    Hook["WebhookService Outbound Dispatcher (HMAC-SHA256)"]

    Event --> WF
    WF -->|Allowed| Auto
    Auto -->|Matched & Loop-Guarded| Act
    Event --> Hook
```

- **Workflow Engine (`WorkflowService`)**: Per-project custom columns (`Backlog`, `To Do`, `In Progress`, `Code Review`, `Testing`, `Done`, etc.) with `allow_all_transitions` or strict transition matrices and 1-click Sequential Pipeline presets.
- **Automation Engine (`AutomationService` + `automation-engine.util.ts`)**: Evaluates `WHEN` triggers + `IF` conditions (`equals`, `not_equals`, `contains`) and executes multi-step `THEN` actions with loop-prevention guards (`executingTaskIds`).

---

## 5. Error & Performance Monitoring

- **`GlobalErrorHandler`**: Captures unhandled Angular exceptions.
- **`ErrorMonitorService`**: Tracks runtime errors (`window.error`, `unhandledrejection`), API errors, failed syncs with retry closures, Service Worker failures (`UpdateService`), and Web Vitals / API latency metrics (`TTFB`, `DOM_LOAD`, `FCP`, slow queries).
