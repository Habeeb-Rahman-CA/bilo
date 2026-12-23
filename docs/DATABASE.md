# Bilo — Database Schema & Task Model

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ PROJECTS : owns
    USERS ||--o{ PROJECT_MEMBERS : belongs_to
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ WORKFLOWS : defines
    PROJECTS ||--o{ PROJECT_GOALS : has
    PROJECTS ||--o{ PROJECT_MILESTONES : has
    PROJECTS ||--o{ PROJECT_SPRINTS : has
    PROJECTS ||--o{ PROJECT_RELEASES : has
    PROJECTS ||--o{ TASKS : contains
    PROJECTS ||--o{ TASK_DEPENDENCIES : tracks
    PROJECTS ||--o{ SAVED_VIEWS : stores
    PROJECTS ||--o{ PROJECT_AUTOMATIONS : runs
    PROJECTS ||--o{ PROJECT_API_KEYS : authenticates
    PROJECTS ||--o{ PROJECT_WEBHOOKS : dispatches
    PROJECT_WEBHOOKS ||--o{ WEBHOOK_DELIVERIES : logs
    TASKS ||--o{ TASKS : parent_subtask
    TASKS ||--o{ TASK_COMMENTS : discusses
    TASKS ||--o{ TASK_STATUS_HISTORY : audits
    PROJECT_MILESTONES ||--o{ TASKS : groups
    PROJECT_SPRINTS ||--o{ TASKS : schedules
    PROJECT_RELEASES ||--o{ TASKS : ships
```

---

## 2. Complete Task Model (`public.tasks`)

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key |
| `project_id` | `uuid` | Parent project (`projects.id`, `ON DELETE CASCADE`) |
| `user_id` | `uuid` | Creator / owner (`auth.users.id`) |
| `task_number` | `integer` | Sequential per-project issue number (e.g. `BIL-104`) |
| `title` / `description` | `text` | Task summary & Markdown description |
| `type` | `text` | `story`, `bug`, `task`, `epic` |
| `status` / `workflow_id` | `text` / `uuid` | Current workflow column name & ID |
| `priority` | `text` | `low`, `medium`, `high`, `urgent` |
| `severity` / `reproducibility` | `text` | Bug triage metadata (`critical`..`trivial`, `always`..`unable`) |
| `assignee` / `reporter` | `text` | Assigned developer & reporter |
| `parent_id` | `uuid` | Self-referencing FK for `Epic → Story → Subtask` hierarchy |
| `milestone_id` / `sprint_id` / `release_id` | `uuid` | Planning associations |
| `story_points` | `numeric` | Agile effort estimate |
| `estimated_hours` / `remaining_hours` / `logged_hours` | `numeric` | Effort & timer tracking |
| `start_date` / `due_date` | `date` / `text` | Schedule dates (Calendar & Gantt) |
| `recurrence_rule` / `_interval` / `_unit` / `_end_date` | `text` / `int` | Recurring task schedule (`daily`, `weekly`, `monthly`, `custom`) |
| `labels` / `attachments` | `text[]` | Tags and image URLs/data URIs |
| `custom_field_values` | `jsonb` | Key-value map for project-defined custom fields |
| `acceptance_criteria` | `jsonb` | Structured checklist (`{ id, text, completed }[]`) |
| `git_links` | `jsonb` | Linked branch, PR `#`/status, commit SHA, CI/CD provider, build/test/deploy status |
| `completed` | `boolean` | Completion flag |
| `deleted_at` | `timestamptz` | Soft-delete timestamp (Trash / Restore; `NULL` = active) |

---

## 3. SQL Migrations Inventory (`supabase/migrations/`)

| Migration | Purpose |
| :--- | :--- |
| `20260826*` – `20260923*` | Core schema (`projects`, `workflows`, `tasks`, `task_comments`, `user_profiles`, initial RLS) |
| `20261223000000_project_planning.sql` | `project_goals`, `project_milestones`, `tasks.milestone_id`, `tasks.parent_id` |
| `20261223000001_task_dependencies.sql` | `task_dependencies` (`blocks`, `blocked_by`, `depends_on`, `related_to`, `duplicate_of`) |
| `20261223000002_sprints.sql` | `project_sprints`, `tasks.sprint_id` |
| `20261223000003_effort_tracking.sql` | `story_points`, `estimated_hours`, `remaining_hours`, `logged_hours` |
| `20261223000004_task_start_date.sql` | `tasks.start_date` for Gantt timeline |
| `20261223000005_recurring_tasks.sql` | Recurrence columns on `tasks` |
| `20261223000006_custom_fields.sql` | `projects.custom_fields` & `tasks.custom_field_values` |
| `20261223000007_acceptance_criteria.sql` | `tasks.acceptance_criteria` JSONB |
| `20261223000008_saved_views.sql` | `saved_views` table + RLS |
| `20261223000009_enable_realtime.sql` | Adds `tasks`, `task_comments`, `project_activities` to `supabase_realtime` |
| `20261223000010_git_integration.sql` | `tasks.git_links` JSONB |
| `20261223000011_goal_objectives.sql` | `project_goals.objectives` JSONB |
| `20261223000012_releases.sql` | `project_releases`, `tasks.release_id` |
| `20261223000013_trash_soft_delete.sql` | `tasks.deleted_at` soft-delete index |
| `20261223000014_rbac_permissions.sql` | Server-side RBAC matrix helpers, strict RLS policies, triggers & `transfer_project_ownership` RPC |
| `20261223000015_account_deletion.sql` | `delete_current_user_account()` RPC |
| `20261223000016_api_keys_and_webhooks.sql` | `project_api_keys`, `project_webhooks`, `webhook_deliveries` |
| `20261223000017_automation_rules.sql` | `project_automations` (WHEN / IF / THEN rules) |
