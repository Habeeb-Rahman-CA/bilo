# Bilo — WCAG 2.1 AA Accessibility Audit (`v2.0.37`)

## Summary

| Audit Criterion | WCAG Ref | Status | Implementation |
| :--- | :--- | :---: | :--- |
| **Keyboard Navigation** | 2.1.1 (A) | PASS | Skip-to-main link (`.skip-to-main-link`), global Command Palette (`⌘K`), keyboard shortcuts modal (`?`), focusable Kanban cards (`tabindex="0"`). |
| **Focus Management** | 2.4.3 / 2.4.7 (AA) | PASS | High-contrast `:focus-visible` outlines across light and dark themes in `src/styles.css`; `<main id="main-workspace" tabindex="-1">` landmark target. |
| **Modal Focus Trapping** | 2.1.2 (A) | PASS | `modal-stack.util.ts`, `trapFocusInContainer()` in `a11y.util.ts`, `Escape` dismissal, and `role="dialog" aria-modal="true"` across modals. |
| **Screen-Reader Support** | 4.1.3 (AA) | PASS | Dual `sr-only` live regions (`aria-live="polite"` & `role="alert" aria-live="assertive"`) powered by `A11yAnnouncerService`. |
| **ARIA Labels & Landmarks** | 1.3.1 / 4.1.2 (A) | PASS | Descriptive `aria-label` on icon-only buttons, Kanban cards (`role="article"`), dialogs, and navigation landmarks. |
| **Color Contrast** | 1.4.3 (AA) | PASS | Verified ≥ 4.5:1 ratio in `a11y.util.spec.ts` for Light (`#1c1917`, `#44403c`, `#57534e` on `#ffffff` / `#f8f6f0`) and Dark (`#fafafa`, `#d4d4d8`, `#a1a1aa` on `#141416` / `#09090b`). |
| **Reduced Motion** | 2.3.3 (AAA) | PASS | Global `@media (prefers-reduced-motion: reduce)` in `src/styles.css` & `app.css` + Playwright E2E spec (`e2e/reduced-motion.spec.ts`). |
| **Error Announcements** | 3.3.1 / 4.1.3 (AA) | PASS | `role="alert"` on sync failure banner, auth/form error banners, and `A11yAnnouncerService.announceError(...)`. |
| **Kanban Drag/Drop Keyboard Alternative** | 2.5.7 (AA) | PASS | Focused Kanban card supports `Shift + ArrowLeft` / `Shift + ArrowRight` (move column), `Shift + D` (Mark Done), `Enter`/`Space` (open detail), plus screen-reader announcements and status dropdowns inside the detail modal. |

---

## Keyboard Shortcuts for Kanban Movement (Drag-and-Drop Alternative)

Focus any task card on **03 TASKS** using `Tab`:
- `Enter` or `Space`: Open Task Detail modal
- `Shift + ArrowRight`: Move task to the next workflow column (respects workflow transition rules)
- `Shift + ArrowLeft`: Move task to the previous workflow column
- `Shift + D`: Mark task as **Done**

Every movement triggers a polite screen-reader announcement (e.g. `"Moved BIL-102 to In Review"`), and restricted workflow transitions trigger an assertive error announcement.
