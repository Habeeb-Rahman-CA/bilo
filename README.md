<p align="center">
  <img src="public/bilo-icon-dark.png" width="120" height="120" alt="Bilo Logo">
</p>

<h1 align="center">Bilo</h1>

<p align="center">
  <strong>High-Velocity, Minimalist Project Management & Focus Workspace</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.1.0-06b6d4.svg?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/license-MIT-10b981.svg?style=flat-square" alt="License">
  <img src="https://img.shields.io/badge/offline-first%20PWA-8b5cf6.svg?style=flat-square" alt="Offline Ready">
  <img src="https://img.shields.io/badge/keyboard-driven-f59e0b.svg?style=flat-square" alt="Keyboard Driven">
  <img src="https://img.shields.io/badge/input%20latency-%3C10ms-emerald.svg?style=flat-square" alt="Speed">
</p>

---

## What is Bilo?

**Bilo** is a sleek, distraction-free project manager crafted specifically for developers, creators, and teams who want speed, clarity, and zero friction.

Traditional issue trackers are often weighed down by bloated menus, slow loading times, and complex configurations that interrupt your flow. Bilo strips away that noise. Built around a clean craft-paper aesthetic with lightning-fast interactions, Bilo helps you answer one essential question every day:

> **"What should I focus on next?"**

Whether you are working online at your desk or completely offline on a flight, Bilo keeps your tasks organized, your workflows flexible, and your momentum unbroken.

---

## Why You'll Love Bilo

- **Sub-10ms UI Latency**: Zero spinners, instant keyboard-driven reactions, and a distraction-free craft paper aesthetic in dark and light modes.
- **Network-Only Cloud Sync & Realtime Collaboration**: Direct Supabase PostgreSQL persistence with live multi-user presence, `postgres_changes` sync, and one-click retryable error recovery.
- **Keyboard-First Navigation**: Fly through your workspace with global hotkeys: press `⌘K` / `Ctrl+K` for the Command Palette, `1`–`6` to jump between views, and `N` to create a task.
- **Installable PWA**: Install Bilo as a native desktop or mobile application with mobile gesture support, touch scheduling, and pull-to-refresh.
- **Multi-Project Workspaces**: Seamlessly switch between side projects, client work, or team products using the top workspace switcher.
- **Parent-Child Subtask Hierarchies**: Break down complex Epics and Stories into trackable subtasks with clear progress states.
- **Visual Velocity & Reporting**: Review 7-day completion velocity charts and export styled, multi-sheet Excel (`.xlsx`) audit workbooks with one click.
- **Privacy & Data Isolation**: Secure cloud workspaces backed by isolated database policies and cryptographic invite links.

---

## Workspaces Tour

Bilo organizes your workflow into six dedicated views accessible via the sidebar or hotkeys `1`–`6`:

```
┌────────────┬─────────────┬────────────┬──────────────┬─────────────┬──────────────┐
│  01 TODAY  │ 02 BACKLOG  │  03 BOARD  │ 04 CALENDAR  │ 05 ARCHIVE  │ 06 SETTINGS  │
│ Focus Hub  │  Planning   │   Kanban   │  Scheduler   │ Audits & XL │  Workflows   │
└────────────┴─────────────┴────────────┴──────────────┴─────────────┴──────────────┘
```

| Workspace | Key | What It Does for You |
| :--- | :---: | :--- |
| **01 TODAY** | `1` | **Your Daily Focus Hub.** Highlights overdue tasks, items due today, and your immediate queued priority list so you always start your day with absolute clarity. |
| **02 BACKLOG** | `2` | **High-Velocity Ideation & Sprint Planning.** Capture new ideas, manage parent-child subtasks, filter by tags or assignees, and track 7-day velocity performance trends. |
| **03 BOARD** | `3` | **Interactive Kanban Pipeline.** Smooth drag-and-drop board for active development. Move task cards between customizable status columns (e.g. *To Do*, *In Progress*, *Review*, *Done*). |
| **04 CALENDAR** | `4` | **Visual Schedule & Deadlines.** Monthly visual calendar. Slide open the *Schedule* drawer and drag unscheduled tasks directly onto any calendar day to assign due dates. |
| **05 ARCHIVE** | `5` | **Completed Work History & Audit Trail.** Review closed tasks, inspect the chronological activity feed, and download comprehensive, beautifully styled multi-sheet Excel (`.xlsx`) reports. |
| **06 SETTINGS** | `6` | **Workspace & Workflow Customization.** Configure custom status columns and colors, define workflow transition rules, invite workspace members, and manage notification preferences. |

---

## Everyday User Workflows

### 1. Creating and Structuring Tasks
- **Quick Create**: Press <kbd>N</kbd> anywhere or tap the **+** button in the header/mobile navigation.
- **Rich Details**: Set task titles, issue types (*Story*, *Bug*, *Task*, *Epic*), priority levels (*Low*, *Medium*, *High*, *Urgent*), assignees, due dates, and custom tags (`#frontend`, `#api`).
- **Markdown Descriptions**: Use Markdown syntax or the formatting toolbar to write clean specs, checklists, code blocks, and formatted notes.

### 2. Managing Subtasks & Hierarchies
- Open any task to view its detail modal.
- Click **Add Subtask** to break large stories or epics into smaller actionable steps.
- Track completion progress directly from the parent task view without losing your place.

### 3. Switching Between Workspaces & Projects
- Click the **Workspace Switcher** pill in the top navigation bar (or press `⌘K` and type a workspace name).
- Jump between different software projects instantly, each with its own task prefix (`BILO-1`, `API-14`) and dedicated workflow columns.

### 4. Scheduling on the Calendar
- Switch to **04 CALENDAR** (or press <kbd>4</kbd>).
- Open the **Schedule Drawer** to see all unscheduled backlog tasks.
- Drag any task card onto a calendar date to instantly set its deadline. On touchscreens, simply touch and slide tasks onto your target date.

### 5. Exporting Multi-Sheet Excel Reports
- Navigate to **05 ARCHIVE** (press <kbd>5</kbd>) and click **Export Excel**.
- Instantly download an automated `.xlsx` workbook featuring separate formatted sheets:
  - *Completed Tasks*
  - *All Workspace Tasks*
  - *Projects Summary*
  - *Activity Stream Audit*

### 6. Working Offline & Reconnecting
- You never have to worry about a flaky network connection. Bilo detects connection changes instantly.
- When offline, a status indicator shows your queued local changes (e.g., `OFFLINE (3)`).
- When back online, Bilo automatically replays and synchronizes your changes with the cloud database in the background.

---

## Keyboard Shortcuts Reference

Bilo is optimized for maximum keyboard velocity. You rarely need to touch the mouse:

### Navigation Hotkeys
| Key | Action |
| :--- | :--- |
| <kbd>1</kbd> | Jump to **01 TODAY** (Focus Dashboard) |
| <kbd>2</kbd> | Jump to **02 BACKLOG** (Backlog & Planning) |
| <kbd>3</kbd> | Jump to **03 BOARD** (Kanban Workflow) |
| <kbd>4</kbd> | Jump to **04 CALENDAR** (Monthly Scheduler) |
| <kbd>5</kbd> | Jump to **05 ARCHIVE** (History & Excel Exports) |
| <kbd>6</kbd> | Jump to **06 SETTINGS** (Workspace Settings) |

### Global Actions
| Shortcut | Action |
| :--- | :--- |
| <kbd>⌘</kbd> + <kbd>K</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open the **Command Palette** (search tasks, switch workspaces, run commands) |
| <kbd>N</kbd> | **Create New Task** modal |
| <kbd>T</kbd> | **Toggle Theme** between Dark and Light mode |
| <kbd>?</kbd> | Open the **Keyboard Shortcuts & Help Guide** |
| <kbd>Esc</kbd> | Close any open modal, drawer, or dropdown overlay |

---

## Install Bilo (Desktop & Mobile PWA)

Bilo can run as an installable standalone app across your devices:

- **Desktop (macOS, Windows, Linux)**: Click the **Install** button in your browser address bar or header to run Bilo as a distraction-free windowed desktop app.
- **Mobile (iOS & Android)**: Open Bilo in your mobile browser, tap **Share** (iOS) or the menu (Android), and select **Add to Home Screen**.
- **Mobile Gestures**: Pull down on any screen to trigger **Pull-to-Refresh**, and navigate effortlessly with the bottom navigation bar.

---

## Quick Start (Running Locally)

Want to run your own local instance or contribute to Bilo?

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+ recommended)
- [npm](https://www.npmjs.com/)

### 1. Clone & Install
```bash
git clone https://github.com/Habeeb-Rahman-CA/bilo.git
cd bilo
npm install
```

### 2. Start Development Server
```bash
npm start
```
Navigate to `http://localhost:4200` in your browser.

> [!NOTE]
> Bilo runs out-of-the-box in **Local Storage Mode** if no cloud database is configured. All your data is saved safely in your browser!

### 3. (Optional) Connect to Cloud Database
To enable real-time multi-device cloud synchronization, configure your Supabase credentials in your environment configuration:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

---

## Technical Architecture & Developer Docs

For developers, contributors, and technical deep-dives, see the **Documentation Index** below.

---

## License

Bilo is open-source software licensed under the [MIT License](LICENSE). Built with craft paper precision by the **Bilo** team.


---

## Documentation Index

| Guide | Topics Covered |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System architecture diagram, Angular 21 Signals SPA, Network-Only sync & Realtime, Workflow & Automation engines, Error Monitoring |
| [docs/DATABASE.md](./docs/DATABASE.md) | Entity-Relationship Diagram (ERD), complete Task Model reference, and SQL migrations inventory |
| [docs/AUTH_AND_PERMISSIONS.md](./docs/AUTH_AND_PERMISSIONS.md) | Email/Password, Magic Link, GitHub/Google/Microsoft OAuth, TOTP MFA, Session Revocation, Account Deletion, and server-side RBAC matrix |
| [docs/API.md](./docs/API.md) | Internal Angular services API + External REST API (`bilo-api`: Projects, Tasks, Comments) & Webhook payloads |
| [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) | GitHub/GitLab Branch & PR linking, CI/CD status, HMAC-SHA256 Webhooks, Jira/Linear/Trello/GitHub Issues portability |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | GitHub Actions CI/CD pipeline, Supabase migrations & Edge Function deployment, OAuth & VAPID Web Push setup |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Local development, coding conventions, testing (Vitest & Playwright), and PR checklist |
| [docs/ACCESSIBILITY_AUDIT.md](./docs/ACCESSIBILITY_AUDIT.md) | Formal WCAG 2.1 AA audit, contrast verification, ARIA live regions, and Kanban keyboard movement |
| [docs/UI_SYSTEM_AUDIT.md](./docs/UI_SYSTEM_AUDIT.md) | Duplicate code audit & unified reusable UI component kit (Dialog, Button, Tabs, Chip, Checkbox, Dropdown, Select) |
