# Contributing to Bilo

Thank you for contributing to **Bilo**! This guide outlines local development setup, architecture conventions, testing expectations, and the PR workflow.

---

## 1. Local Development Setup

```bash
# Install dependencies
npm ci

# Start local dev server (http://localhost:4200)
npm start

# Type-check & lint
npm run lint

# Run unit tests (Vitest)
npm test

# Run E2E tests (Playwright Chromium)
npm run test:e2e

# Production build
CI=true npm run build
```

---

## 2. Engineering Conventions

- **Angular 21 Standalone Components & Signals**: Prefer `signal()`, `computed()`, and `effect()` for reactive state.
- **Backward-Compatible Dependency Injection**: When adding a new service dependency to an existing component or service that is directly instantiated in unit tests, add it as an **optional trailing constructor parameter** (`public myService?: MyService`).
- **Network-Only Persistence**: Do not introduce offline mutation queues. All writes go directly to Supabase with `PGRST204` optional-column fallback and `ErrorMonitorService.captureSyncFailure(...)` retry hooks.
- **Server-Side Security First**: Any new table or permission must include a migration in `supabase/migrations/` with Row-Level Security (RLS) using `public.has_project_permission(...)`.

---

## 3. Adding a Feature Checklist

1. **Database**: Add a timestamped migration in `supabase/migrations/` with RLS policies.
2. **Models & Utils**: Add pure, easily unit-tested logic in `src/app/core/utils/` and types in `src/app/core/models/project.model.ts`.
3. **Services**: Implement persistence and state signals in `src/app/core/services/`.
4. **UI**: Integrate into the appropriate workspace (`01 TODAY`–`07 PLANNING`).
5. **Tests**: Add Vitest unit tests (`*.spec.ts`) and Playwright E2E coverage (`e2e/`) where applicable.
6. **Version Bump**: Keep all 6 version references in sync (`package.json`, `package-lock.json`, `src/app/app.ts`, `src/app/features/landing/landing-page.ts`, `public/sw.js`, `README.md`).

---

## 4. Pull Request Process

1. Create a feature branch (e.g. `feat/BIL-120-oauth-login`).
2. Ensure `npm run lint`, `npm test`, and `CI=true npm run build` all pass locally.
3. Open a PR against `main` using the repository PR template; GitHub Actions will run Lint → Unit Tests → Build → E2E → Deploy Preview automatically.
