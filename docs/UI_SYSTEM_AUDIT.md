# Bilo — Code Duplication & Unified UI Component System Audit (`v2.0.41`)

## 1. Duplicate Code & Pattern Findings

| Area | Duplicate Pattern Found | Resolution |
| :--- | :--- | :--- |
| **Date Formatting** | 5 separate `formatDate()` methods across `settings.ts`, `archive.ts`, `today.ts`, `activity-modal.ts`, and `task-detail-modal.ts` | Unified into `formatShortDate()` & `formatDateTime()` in `src/app/core/utils/ui/date.util.ts`. |
| **Crypto / Hashing** | Inline `sha256Hex()` & `hmacSha256Hex()` inside `WebhookService` | Extracted into `src/app/core/utils/security/crypto.util.ts`. |
| **Dialogs / Modals** | 17 separate `.modal-overlay` + `modal-stack` + `Escape` + focus-trap shells | Created uniform `<app-ui-dialog>` (`src/app/shared/components/ui/ui-dialog.ts`) with built-in z-index stack, `role="dialog"`, `aria-modal="true"`, `Escape`, and `trapFocusInContainer()`. |
| **Tabs / Segmented Controls** | Inline `today-tab-switcher`, `mw-scope-toggle`, `mode-tab-btn`, `wf-tab-btn` | Created uniform `<app-ui-tabs>` (`ui-tabs.ts`) supporting `segmented` & `underline` variants + full `role="tablist"`/`role="tab"` ARIA; adopted in `01 TODAY` & `MyWorkPanel`. |
| **Buttons** | Repeated icon + loading spinner + disabled button boilerplate | Created uniform `<app-ui-button>` (`ui-button.ts`) supporting `primary | secondary | ghost | danger`, `xs | sm | md`, `loading`, and `fullWidth`. |
| **Chips / Tags / Badges** | 158 ad-hoc `.tag-pill`, `.badge-mono`, `.col-nav-chip`, `.webhook-ev-chip` spans | Created uniform `<app-ui-chip>` (`ui-chip.ts`) supporting 6 semantic variants, selectable, and removable chips. |
| **Checkboxes** | 17 raw `<input type="checkbox">` controls | Created uniform `<app-ui-checkbox>` (`ui-checkbox.ts`) with `indeterminate` and accessible label support. |
| **Dropdowns / Offset Popovers** | Ad-hoc absolute-positioned menus with custom click-outside handlers | Created uniform `<app-ui-dropdown>` (`ui-dropdown.ts`) with configurable `align` (`left | right`), `offsetPx`, `role="menu"`, Escape & outside-click dismissal (complementing existing `<app-select>`). |

---

## 2. Complete Reusable UI Primitive Catalog (`@shared/components`)

| Component | Selector | File |
| :--- | :--- | :--- |
| **Dialog / Modal Shell** | `<app-ui-dialog>` | `src/app/shared/components/ui/ui-dialog.ts` |
| **Button** | `<app-ui-button>` | `src/app/shared/components/ui/ui-button.ts` |
| **Tabs / Segmented Control** | `<app-ui-tabs>` | `src/app/shared/components/ui/ui-tabs.ts` |
| **Chip / Tag / Badge** | `<app-ui-chip>` | `src/app/shared/components/ui/ui-chip.ts` |
| **Checkbox** | `<app-ui-checkbox>` | `src/app/shared/components/ui/ui-checkbox.ts` |
| **Dropdown / Offset Menu** | `<app-ui-dropdown>` | `src/app/shared/components/ui/ui-dropdown.ts` |
| **Searchable Select** | `<app-select>` | `src/app/shared/components/ui/select.ts` |
| **Date Picker** | `<app-date-picker>` | `src/app/shared/components/ui/date-picker.ts` |
| **Color Picker** | `<app-color-picker>` | `src/app/shared/components/ui/color-picker.ts` |
| **Rich Markdown Editor** | `<app-rich-editor>` | `src/app/shared/components/ui/rich-editor.ts` |
| **Command Palette** | `<app-command-palette>` | `src/app/shared/components/ui/command-palette.ts` |
| **Progress Overlay** | `<app-progress-overlay>` | `src/app/shared/components/ui/progress-overlay.ts` |
