# Bilo — Deployment & Operations Guide

## 1. CI/CD Pipeline Architecture (GitHub Actions)

Configured in [`.github/workflows/ci-cd.yml`](../.github/workflows/ci-cd.yml):

```mermaid
flowchart LR
    PR["Pull Request / Push to main"] --> Lint["1. Lint & Typecheck (tsc)"]
    Lint --> Unit["2. Unit Tests (Vitest)"]
    Unit --> Build["3. Production Build (ng build)"]
    Build --> E2E["4. E2E Tests (Playwright)"]
    E2E -->|PR| Preview["5a. Deploy Preview"]
    E2E -->|main| Prod["5b. Supabase Migrations + Deploy Production"]
```

---

## 2. Supabase Backend Setup

1. **Apply SQL Migrations**:
   ```bash
   npx supabase link --project-ref <YOUR_PROJECT_REF>
   npx supabase db push
   ```
   Or run migrations sequentially in **Supabase Dashboard → SQL Editor** (`supabase/migrations/20260826*` through `20261223000017*`).
2. **Deploy External REST API Edge Function**:
   ```bash
   npx supabase functions deploy bilo-api
   ```
3. **Configure OAuth Providers**:
   In **Supabase Dashboard → Authentication → Providers**, enable and configure Client ID/Secret for:
   - **GitHub** (recommended)
   - **Google**
   - **Azure (Microsoft)**
   Add your production URL to **Authentication → URL Configuration → Redirect URLs**.
4. **Enable Realtime**:
   Verify `tasks`, `task_comments`, and `project_activities` are enabled in the `supabase_realtime` publication (handled by `20261223000009_enable_realtime.sql`).

---

## 3. Frontend SPA / PWA Hosting

Bilo compiles to a static Angular 21 bundle in `dist/bilo/browser/`:
```bash
CI=true npm run build
```

### Required GitHub Secrets (for automated deploys)
| Secret | Purpose |
| :--- | :--- |
| `VERCEL_TOKEN` | Vercel deployment token (Preview & Production) |
| `VERCEL_ORG_ID` | Vercel organization ID |
| `VERCEL_PROJECT_ID` | Vercel project ID |
| `SUPABASE_ACCESS_TOKEN` | Optional — runs `supabase db push` on `main` |
| `SUPABASE_PROJECT_REF` | Optional — target Supabase project ref |

---

## 4. PWA & VAPID Web Push Notes

- Serve over **HTTPS** so the Service Worker (`public/sw.js`), Web Share Target (`public/manifest.webmanifest`), and PushManager work on desktop and mobile.
- Configure your **VAPID public key** via `PushNotificationService.setVapidPublicKey(...)` to enable background Web Push subscriptions with **Open** and **Mark Done** actions.
