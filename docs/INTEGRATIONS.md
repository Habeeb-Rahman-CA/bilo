# Bilo — Integrations, API & Webhooks

## 1. GitHub & GitLab Integration

Every project stores a `repository_url` (GitHub or GitLab). Tasks automatically derive suggested branch names (e.g., `fix/BIL-104-authentication`) and support linking:
- **Branches** (with one-click `git checkout -b ...` copy)
- **Pull Requests / Merge Requests** (`#number`, URL, status: `draft`, `open`, `approved`, `merged`, `closed`)
- **Commits** (SHA + direct commit link)
- **Auto-complete on PR Merge**: Automatically transitions a task to `Done` when a linked PR is merged (via `TaskService.processGitWorkflowEvent()` or the Automation Engine).

---

## 2. CI/CD Pipeline Status Tracking

Tasks track pipeline status directly on `tasks.git_links`:
- **Supported Providers**: GitHub Actions, GitLab CI, Jenkins, Azure DevOps.
- **Signals**: `build_status`, `test_status`, `deployment_status` (`staging` / `production` / `failed`), and `pipeline_url`.
- **UI Strip**: Live summary badges (e.g. `Build ✓ Passed • Tests ✓ Passed • Deploy ✓ Production`).

---

## 3. External REST API (`supabase/functions/bilo-api`)

Generate project-scoped API keys under **06 SETTINGS → API & Webhooks**. Raw keys (`bilo_live_...`) are displayed once and stored hashed (SHA-256) in `project_api_keys`.

```bash
# List project tasks
curl -H "Authorization: Bearer bilo_live_<YOUR_KEY>" \
  https://<PROJECT_REF>.supabase.co/functions/v1/bilo-api/projects/<PROJECT_ID>/tasks

# Create a task (automatically emits task.created webhook)
curl -X POST -H "Authorization: Bearer bilo_live_<YOUR_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Fix OAuth callback","priority":"high","type":"bug"}' \
  https://<PROJECT_REF>.supabase.co/functions/v1/bilo-api/projects/<PROJECT_ID>/tasks
```

See [docs/API.md](./API.md) for the full Projects, Tasks, and Comments endpoint specification.

---

## 4. Outbound Webhooks & Signature Verification

Configure webhooks in **06 SETTINGS → API & Webhooks** for:
- `task.created`
- `task.updated`
- `task.completed`
- `task.assigned`
- `comment.created`

When a signing secret is configured, verify `X-Bilo-Signature` (`sha256=<hex>`) using HMAC-SHA256 over the raw request body:

```ts
import crypto from 'node:crypto';

export function verifyBiloWebhook(rawBody: string, signatureHeader: string, secret: string): boolean {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
}
```

---

## 5. Data Portability (Import / Export)

Available under **05 ARCHIVE**:
- **Exports**: Excel (`.xlsx`), CSV, JSON, and printable PDF reports.
- **Imports**: Smart auto-mapping importers for **Jira**, **Linear**, **Trello**, **GitHub Issues**, CSV, Excel, and JSON.
