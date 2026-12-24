import { Component, Output, EventEmitter, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { AuthService } from '../../../core/services/auth/auth.service';
import { KeyboardShortcutService } from '../../../core/services/ui/keyboard-shortcut.service';
import { Task } from '../../../core/models/project.model';
import { getTaskKey } from '../../../core/utils/task/task-key.util';
import { buildMyWorkBuckets } from '../../../core/utils/task/my-work.util';
import { UiTabsComponent, UiTabOption } from '../ui/ui-tabs';

@Component({
  selector: 'app-my-work-panel',
  standalone: true,
  imports: [CommonModule, UiTabsComponent],
  template: `
    <div class="my-work-container font-mono">
      <!-- Top Control Bar -->
      <div class="mw-toolbar paper-panel">
        <div class="mw-toolbar-left">
          <span class="badge-mono badge-cyan">MY WORK</span>
          <span class="mw-subtitle">
            Personal execution stream across <strong>{{ buckets().projectCount }}</strong> project(s)
          </span>
        </div>

        <app-ui-tabs
          [options]="scopeOptions"
          [value]="scope()"
          (valueChange)="scope.set($event)"
          ariaLabel="My Work task scope"
        />
      </div>

      <!-- Compact 5-Card KPI Strip -->
      <div class="mw-kpi-strip">
        <div class="mw-kpi-card paper-panel" [class.kpi-warn]="buckets().dueToday.length > 0">
          <div class="mw-kpi-top">
            <span class="mw-kpi-label">DUE TODAY</span>
            <i class="fi fi-rr-sun text-amber"></i>
          </div>
          <div class="mw-kpi-val" [class.text-amber]="buckets().dueToday.length > 0">
            {{ buckets().dueToday.length }}
          </div>
        </div>

        <div class="mw-kpi-card paper-panel" [class.kpi-active]="buckets().inProgress.length > 0">
          <div class="mw-kpi-top">
            <span class="mw-kpi-label">IN PROGRESS</span>
            <i class="fi fi-rr-play-circle text-cyan"></i>
          </div>
          <div class="mw-kpi-val text-cyan">{{ buckets().inProgress.length }}</div>
        </div>

        <div class="mw-kpi-card paper-panel">
          <div class="mw-kpi-top">
            <span class="mw-kpi-label">UP NEXT</span>
            <i class="fi fi-rr-arrow-right text-purple"></i>
          </div>
          <div class="mw-kpi-val">{{ buckets().upNext.length }}</div>
        </div>

        <div class="mw-kpi-card paper-panel" [class.kpi-danger]="buckets().overdue.length > 0 || buckets().urgentOrBlocked.length > 0">
          <div class="mw-kpi-top">
            <span class="mw-kpi-label">OVERDUE / BLOCKED</span>
            <i class="fi fi-rr-triangle-warning" [ngClass]="(buckets().overdue.length + buckets().urgentOrBlocked.length) > 0 ? 'text-rose' : 'text-muted'"></i>
          </div>
          <div class="mw-kpi-val" [class.text-rose]="(buckets().overdue.length + buckets().urgentOrBlocked.length) > 0">
            {{ buckets().overdue.length }} <span class="mw-kpi-sep">/</span> {{ buckets().urgentOrBlocked.length }}
          </div>
        </div>

        <div class="mw-kpi-card paper-panel">
          <div class="mw-kpi-top">
            <span class="mw-kpi-label">DONE (7D)</span>
            <i class="fi fi-rr-check-circle text-emerald"></i>
          </div>
          <div class="mw-kpi-val text-emerald">{{ buckets().recentlyCompleted.length }}</div>
        </div>
      </div>

      <!-- Balanced 2-Column Asymmetric Execution Layout -->
      <div class="mw-layout-2col">
        <!-- LEFT PRIMARY COLUMN (Active Execution Stream) -->
        <div class="mw-main-col">
          <!-- 1. IN PROGRESS -->
          <section class="mw-card paper-panel" aria-label="In progress tasks">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <span class="status-dot dot-cyan"></span>
                <h4>IN PROGRESS</h4>
              </div>
              <span class="badge-mono badge-cyan">{{ buckets().inProgress.length }}</span>
            </header>

            @if (buckets().inProgress.length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-check-circle text-muted"></i>
                <span>Nothing currently in progress. Pick a task from Up Next below.</span>
              </div>
            } @else {
              <div class="mw-list">
                @for (t of buckets().inProgress; track t.id) {
                  <div class="mw-row" [class.kb-focused]="focusedTaskId() === t.id" (click)="selectTask.emit(t)">
                    <button
                      type="button"
                      class="mw-check-btn"
                      title="Mark Done"
                      aria-label="Mark task done"
                      (click)="markDone($event, t)"
                    >
                      <i class="fi fi-rr-check"></i>
                    </button>
                    <span class="mw-priority-dot" [ngClass]="'prio-' + (t.priority || 'medium').toLowerCase()" [title]="'Priority: ' + (t.priority || 'medium')"></span>
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    <span class="badge-mono mw-status-tag">{{ t.status }}</span>
                    <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                      {{ projectName(t.project_id) }}
                    </span>
                  </div>
                }
              </div>
            }
          </section>

          <!-- 2. DUE TODAY -->
          <section class="mw-card paper-panel" aria-label="Tasks due today">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <i class="fi fi-rr-sun text-amber"></i>
                <h4>TODAY</h4>
              </div>
              <span class="badge-mono" [ngClass]="buckets().dueToday.length > 0 ? 'badge-amber' : ''">
                {{ buckets().dueToday.length }} due today
              </span>
            </header>

            @if (buckets().dueToday.length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-sparkles text-emerald"></i>
                <span>No tasks due today — clear schedule.</span>
              </div>
            } @else {
              <div class="mw-list">
                @for (t of buckets().dueToday; track t.id) {
                  <div class="mw-row" [class.kb-focused]="focusedTaskId() === t.id" (click)="selectTask.emit(t)">
                    <button
                      type="button"
                      class="mw-check-btn"
                      title="Mark Done"
                      aria-label="Mark task done"
                      (click)="markDone($event, t)"
                    >
                      <i class="fi fi-rr-check"></i>
                    </button>
                    <span class="mw-priority-dot" [ngClass]="'prio-' + (t.priority || 'medium').toLowerCase()"></span>
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                      {{ projectName(t.project_id) }}
                    </span>
                  </div>
                }
              </div>
            }
          </section>

          <!-- 3. UP NEXT (with Project Filter Pills & Compact Scroll) -->
          <section class="mw-card paper-panel" aria-label="Upcoming tasks">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <i class="fi fi-rr-arrow-right text-purple"></i>
                <h4>UP NEXT</h4>
              </div>
              <span class="badge-mono">{{ filteredUpNext().length }}</span>
            </header>

            @if (upNextProjects().length > 1) {
              <div class="mw-proj-filter-bar">
                <button
                  type="button"
                  class="mw-filter-chip"
                  [class.active]="selectedUpNextProjectId() === 'ALL'"
                  (click)="selectedUpNextProjectId.set('ALL')"
                >
                  All ({{ buckets().upNext.length }})
                </button>
                @for (p of upNextProjects(); track p.id) {
                  <button
                    type="button"
                    class="mw-filter-chip"
                    [class.active]="selectedUpNextProjectId() === p.id"
                    (click)="selectedUpNextProjectId.set(p.id)"
                  >
                    <span class="chip-dot" [style.background-color]="p.color"></span>
                    {{ p.name }} ({{ p.count }})
                  </button>
                }
              </div>
            }

            @if (filteredUpNext().length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-check text-emerald"></i>
                <span>Queue is clear — no upcoming tasks.</span>
              </div>
            } @else {
              <div class="mw-list mw-list-scroll">
                @for (t of visibleUpNext(); track t.id) {
                  <div class="mw-row" [class.kb-focused]="focusedTaskId() === t.id" (click)="selectTask.emit(t)">
                    <button
                      type="button"
                      class="mw-check-btn"
                      title="Mark Done"
                      aria-label="Mark task done"
                      (click)="markDone($event, t)"
                    >
                      <i class="fi fi-rr-check"></i>
                    </button>
                    <span class="mw-priority-dot" [ngClass]="'prio-' + (t.priority || 'medium').toLowerCase()"></span>
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    @if (t.due_date) {
                      <span class="mw-due">{{ t.due_date }}</span>
                    }
                    <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                      {{ projectName(t.project_id) }}
                    </span>
                  </div>
                }
              </div>

              @if (filteredUpNext().length > 8) {
                <div class="mw-show-more-bar">
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs font-mono"
                    (click)="showAllUpNext.set(!showAllUpNext())"
                  >
                    {{ showAllUpNext() ? 'Show less' : ('Show all ' + filteredUpNext().length + ' tasks') }}
                  </button>
                </div>
              }
            }
          </section>
        </div>

        <!-- RIGHT RAIL (Alerts, Risks & Recent Wins) -->
        <aside class="mw-side-col" aria-label="Attention and recent completions">
          <!-- 4. OVERDUE -->
          <section class="mw-card paper-panel" [class.card-alert]="buckets().overdue.length > 0" aria-label="Overdue tasks">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <i class="fi fi-rr-triangle-warning" [ngClass]="buckets().overdue.length > 0 ? 'text-rose' : 'text-muted'"></i>
                <h4>OVERDUE</h4>
              </div>
              <span class="badge-mono" [ngClass]="buckets().overdue.length > 0 ? 'badge-rose' : 'badge-emerald'">
                {{ buckets().overdue.length }}
              </span>
            </header>

            @if (buckets().overdue.length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-shield-check text-emerald"></i>
                <span>Zero overdue tasks — great pace!</span>
              </div>
            } @else {
              <div class="mw-list">
                @for (t of buckets().overdue; track t.id) {
                  <div class="mw-row" [class.kb-focused]="focusedTaskId() === t.id" (click)="selectTask.emit(t)">
                    <button
                      type="button"
                      class="mw-check-btn"
                      title="Mark Done"
                      aria-label="Mark overdue task done"
                      (click)="markDone($event, t)"
                    >
                      <i class="fi fi-rr-check"></i>
                    </button>
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    <span class="mw-due text-rose">{{ t.due_date }}</span>
                  </div>
                }
              </div>
            }
          </section>

          <!-- 5. URGENT / BLOCKED -->
          <section class="mw-card paper-panel" [class.card-alert]="buckets().urgentOrBlocked.length > 0" aria-label="Urgent and blocked work">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <i class="fi fi-rr-flame" [ngClass]="buckets().urgentOrBlocked.length > 0 ? 'text-rose' : 'text-muted'"></i>
                <h4>URGENT / BLOCKED</h4>
              </div>
              <span class="badge-mono" [ngClass]="buckets().urgentOrBlocked.length > 0 ? 'badge-rose' : ''">
                {{ buckets().urgentOrBlocked.length }}
              </span>
            </header>

            @if (buckets().urgentOrBlocked.length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-check-circle text-emerald"></i>
                <span>No urgent or blocked items.</span>
              </div>
            } @else {
              <div class="mw-list">
                @for (t of buckets().urgentOrBlocked; track t.id) {
                  <div class="mw-row" [class.kb-focused]="focusedTaskId() === t.id" (click)="selectTask.emit(t)">
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    @if (isBlocked(t.id)) {
                      <span class="badge-mono badge-rose">BLOCKED</span>
                    }
                    @if ((t.priority || '').toLowerCase() === 'urgent') {
                      <span class="badge-mono badge-amber">URGENT</span>
                    }
                  </div>
                }
              </div>
            }
          </section>

          <!-- 6. RECENTLY COMPLETED -->
          <section class="mw-card paper-panel" aria-label="Recently completed tasks">
            <header class="mw-card-header">
              <div class="mw-card-title">
                <i class="fi fi-rr-check-circle text-emerald"></i>
                <h4>RECENTLY COMPLETED</h4>
              </div>
              <span class="badge-mono badge-emerald">{{ buckets().recentlyCompleted.length }}</span>
            </header>

            @if (buckets().recentlyCompleted.length === 0) {
              <div class="mw-empty-inline">
                <i class="fi fi-rr-clock text-muted"></i>
                <span>No tasks completed in the last 7 days.</span>
              </div>
            } @else {
              <div class="mw-list">
                @for (t of buckets().recentlyCompleted.slice(0, 8); track t.id) {
                  <div class="mw-row mw-row-done" (click)="selectTask.emit(t)">
                    <i class="fi fi-rr-check text-emerald"></i>
                    <span class="mw-key">{{ taskKey(t) }}</span>
                    <span class="mw-title">{{ t.title }}</span>
                    <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                      {{ projectName(t.project_id) }}
                    </span>
                  </div>
                }
              </div>
            }
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: [`
    .my-work-container {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }

    /* Top Toolbar */
    .mw-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.65rem 1rem;
      flex-wrap: wrap;
    }
    .mw-toolbar-left {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      flex-wrap: wrap;
    }
    .mw-subtitle {
      font-size: 0.74rem;
      color: var(--text-muted);
    }

    /* 5-Card KPI Strip */
    .mw-kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 0.75rem;
    }
    .mw-kpi-card {
      padding: 0.7rem 0.9rem;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      border-top: 2px solid transparent;
    }
    .mw-kpi-card.kpi-active { border-top-color: var(--accent-cyan); }
    .mw-kpi-card.kpi-warn { border-top-color: var(--accent-amber); }
    .mw-kpi-card.kpi-danger { border-top-color: var(--accent-rose); }
    .mw-kpi-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.66rem;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }
    .mw-kpi-val {
      font-size: 1.35rem;
      font-weight: 700;
      line-height: 1.1;
      color: var(--text-main);
    }
    .mw-kpi-sep {
      font-size: 0.9rem;
      opacity: 0.45;
      font-weight: 400;
    }

    /* Balanced 2-Column Asymmetric Layout */
    .mw-layout-2col {
      display: grid;
      grid-template-columns: minmax(0, 1.65fr) minmax(300px, 1fr);
      gap: 0.85rem;
      align-items: start;
    }
    .mw-main-col,
    .mw-side-col {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      min-width: 0;
    }

    /* Section Cards */
    .mw-card {
      padding: 0.85rem 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }
    .mw-card.card-alert {
      border-left: 3px solid var(--accent-rose);
    }
    .mw-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid var(--border-subtle);
    }
    .mw-card-title {
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .mw-card-title h4 {
      margin: 0;
      font-size: 0.76rem;
      font-weight: 700;
      letter-spacing: 0.05em;
    }
    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      display: inline-block;
    }
    .dot-cyan { background: var(--accent-cyan); }

    /* Compact Inline Empty State */
    .mw-empty-inline {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 0.2rem;
      font-size: 0.74rem;
      color: var(--text-muted);
    }

    /* Project Filter Bar for Up Next */
    .mw-proj-filter-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .mw-filter-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.2rem 0.55rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 0.67rem;
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .mw-filter-chip:hover {
      color: var(--text-main);
      border-color: var(--border-medium);
    }
    .mw-filter-chip.active {
      background: var(--bg-surface-active);
      color: var(--text-main);
      border-color: var(--accent-cyan);
      font-weight: 700;
    }
    .chip-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    /* Task Rows */
    .mw-list {
      display: flex;
      flex-direction: column;
      gap: 0.38rem;
    }
    .mw-list-scroll {
      max-height: 440px;
      overflow-y: auto;
      padding-right: 0.15rem;
    }
    .mw-row {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.5rem 0.65rem;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      cursor: pointer;
      font-size: 0.76rem;
      transition: var(--transition-fast);
    }
    .mw-row:hover,
    .mw-row.kb-focused {
      border-color: var(--accent-cyan);
      background: var(--bg-surface-hover);
      box-shadow: inset 3px 0 0 var(--accent-cyan);
    }
    .mw-row-done .mw-title {
      text-decoration: line-through;
      opacity: 0.72;
    }
    .mw-check-btn {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 1px solid var(--border-medium);
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      font-size: 0.62rem;
    }
    .mw-check-btn:hover {
      border-color: var(--accent-emerald);
      color: var(--accent-emerald);
      background: rgba(34, 197, 94, 0.1);
    }
    .mw-priority-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .prio-urgent { background: var(--accent-rose); }
    .prio-high { background: var(--accent-amber); }
    .prio-medium { background: var(--accent-cyan); }
    .prio-low { background: var(--text-subtle); }

    .mw-key {
      font-weight: 700;
      color: var(--accent-cyan);
      flex-shrink: 0;
      min-width: 52px;
    }
    .mw-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-main);
    }
    .mw-status-tag {
      font-size: 0.64rem;
      flex-shrink: 0;
    }
    .mw-due {
      font-size: 0.68rem;
      color: var(--text-muted);
      flex-shrink: 0;
    }
    .mw-proj-pill {
      font-size: 0.65rem;
      padding: 0.12rem 0.45rem;
      border-radius: 3px;
      border-left: 3px solid var(--accent-cyan);
      background: var(--bg-surface);
      color: var(--text-muted);
      flex-shrink: 0;
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mw-show-more-bar {
      display: flex;
      justify-content: center;
      padding-top: 0.25rem;
    }

    @media (max-width: 1024px) {
      .mw-kpi-strip {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .mw-layout-2col {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 640px) {
      .mw-kpi-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .mw-status-tag {
        display: none;
      }
    }
  `]
})
export class MyWorkPanelComponent {
  @Output() selectTask = new EventEmitter<Task>();

  scope = signal<'mine' | 'all'>('all');
  selectedUpNextProjectId = signal<string>('ALL');
  showAllUpNext = signal<boolean>(false);
  focusedTaskId = signal<string | null>(null);

  private navigableTasks = computed<Task[]>(() => {
    const b = this.buckets();
    const seen = new Set<string>();
    const ordered: Task[] = [];
    for (const list of [b.inProgress, b.dueToday, this.visibleUpNext(), b.overdue, b.urgentOrBlocked]) {
      for (const t of list) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          ordered.push(t);
        }
      }
    }
    return ordered;
  });

  readonly scopeOptions: UiTabOption<'mine' | 'all'>[] = [
    { value: 'mine', label: 'Assigned to Me' },
    { value: 'all', label: 'All Accessible Projects' }
  ];

  private blockedIds = computed(() => {
    const tasks = this.taskService.tasks();
    const set = new Set<string>();
    for (const t of tasks) {
      if (this.taskService.isTaskBlocked(t.id)) {
        set.add(t.id);
      }
    }
    return set;
  });

  buckets = computed(() => {
    const user = this.authService.user();
    const accessibleIds = new Set(this.projectService.projects().map(p => p.id));
    return buildMyWorkBuckets(
      this.taskService.tasks(),
      accessibleIds,
      this.blockedIds(),
      {
        id: user?.id,
        email: this.authService.userEmail(),
        name: this.authService.userName()
      },
      { scope: this.scope() }
    );
  });

  upNextProjects = computed(() => {
    const counts = new Map<string, number>();
    for (const t of this.buckets().upNext) {
      if (t.project_id) {
        counts.set(t.project_id, (counts.get(t.project_id) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([id, count]) => ({
      id,
      name: this.projectName(id),
      color: this.projectColor(id),
      count
    }));
  });

  filteredUpNext = computed(() => {
    const projId = this.selectedUpNextProjectId();
    const list = this.buckets().upNext;
    if (projId === 'ALL') return list;
    return list.filter(t => t.project_id === projId);
  });

  visibleUpNext = computed(() => {
    const list = this.filteredUpNext();
    return this.showAllUpNext() ? list : list.slice(0, 8);
  });

  constructor(
    public taskService: TaskService,
    public projectService: ProjectService,
    public authService: AuthService,
    private keyboardService?: KeyboardShortcutService
  ) {
    effect(() => {
      const action = this.keyboardService?.lastAction();
      if (!action) return;
      if (action.type === 'toggle_my_work_scope') {
        this.scope.update(s => (s === 'mine' ? 'all' : 'mine'));
        return;
      }
      const list = this.navigableTasks();
      if (list.length === 0) return;

      const currIdx = list.findIndex(t => t.id === this.focusedTaskId());

      if (action.type === 'nav_next') {
        const nextIdx = currIdx < 0 ? 0 : (currIdx + 1) % list.length;
        this.focusedTaskId.set(list[nextIdx].id);
      } else if (action.type === 'nav_prev') {
        const prevIdx = currIdx <= 0 ? list.length - 1 : currIdx - 1;
        this.focusedTaskId.set(list[prevIdx].id);
      } else if (action.type === 'open_focused' && currIdx >= 0) {
        this.selectTask.emit(list[currIdx]);
      } else if (action.type === 'mark_done' && currIdx >= 0) {
        this.taskService.updateTask(list[currIdx].id, { status: 'Done', completed: true });
      }
    });
  }

  taskKey(task: Task): string {
    return getTaskKey(task, this.projectService.projects(), this.taskService.tasks());
  }

  projectName(projectId: string): string {
    return this.projectService.projects().find(p => p.id === projectId)?.name || 'Workspace';
  }

  projectColor(projectId: string): string {
    return this.projectService.projects().find(p => p.id === projectId)?.color || '#06b6d4';
  }

  isBlocked(taskId: string): boolean {
    return this.blockedIds().has(taskId);
  }

  async markDone(event: Event, task: Task) {
    event.stopPropagation();
    await this.taskService.updateTask(task.id, { status: 'Done', completed: true });
  }
}
