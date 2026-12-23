import { Component, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { AuthService } from '../../../core/services/auth/auth.service';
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
      <!-- Top Summary & Scope Strip -->
      <div class="my-work-header paper-panel">
        <div class="mw-title-wrap">
          <span class="badge-mono badge-cyan">MY WORK</span>
          <span class="mw-summary-text">
            <strong>{{ buckets().dueToday.length }}</strong> due today •
            <strong>{{ buckets().inProgress.length }}</strong> in progress •
            <strong [class.text-rose]="buckets().overdue.length > 0">{{ buckets().overdue.length }}</strong> overdue •
            across <strong>{{ buckets().projectCount }}</strong> project(s)
          </span>
        </div>

        <app-ui-tabs
          [options]="scopeOptions"
          [value]="scope()"
          (valueChange)="scope.set($event)"
          ariaLabel="My Work task scope"
        />
      </div>

      <!-- Execution Buckets Grid -->
      <div class="my-work-grid">
        <!-- 1. TODAY -->
        <section class="mw-section paper-panel" aria-label="Tasks due today">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-sun text-amber"></i> TODAY</h4>
            <span class="badge-mono badge-amber">{{ buckets().dueToday.length }} tasks due today</span>
          </div>
          @if (buckets().dueToday.length === 0) {
            <p class="mw-empty">No tasks due today.</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().dueToday; track t.id) {
                <div class="mw-row" (click)="selectTask.emit(t)">
                  <button
                    type="button"
                    class="mw-check-btn"
                    title="Mark Done"
                    aria-label="Mark task done"
                    (click)="markDone($event, t)"
                  >
                    <i class="fi fi-rr-check"></i>
                  </button>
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

        <!-- 2. URGENT / BLOCKED -->
        <section class="mw-section paper-panel" [class.has-alert]="buckets().urgentOrBlocked.length > 0" aria-label="Urgent and blocked work">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-flame text-rose"></i> URGENT / BLOCKED</h4>
            <span class="badge-mono" [ngClass]="buckets().urgentOrBlocked.length > 0 ? 'badge-rose' : ''">
              {{ buckets().urgentOrBlocked.length }}
            </span>
          </div>
          @if (buckets().urgentOrBlocked.length === 0) {
            <p class="mw-empty">No urgent or blocked tasks.</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().urgentOrBlocked; track t.id) {
                <div class="mw-row" (click)="selectTask.emit(t)">
                  <span class="mw-key">{{ taskKey(t) }}</span>
                  <span class="mw-title">{{ t.title }}</span>
                  @if (isBlocked(t.id)) {
                    <span class="badge-mono badge-rose">BLOCKED</span>
                  }
                  @if ((t.priority || '').toLowerCase() === 'urgent') {
                    <span class="badge-mono badge-amber">URGENT</span>
                  }
                  <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                    {{ projectName(t.project_id) }}
                  </span>
                </div>
              }
            </div>
          }
        </section>

        <!-- 3. IN PROGRESS -->
        <section class="mw-section paper-panel" aria-label="In progress tasks">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-play-circle text-cyan"></i> IN PROGRESS</h4>
            <span class="badge-mono badge-cyan">{{ buckets().inProgress.length }}</span>
          </div>
          @if (buckets().inProgress.length === 0) {
            <p class="mw-empty">No tasks currently in progress.</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().inProgress; track t.id) {
                <div class="mw-row" (click)="selectTask.emit(t)">
                  <button
                    type="button"
                    class="mw-check-btn"
                    title="Mark Done"
                    aria-label="Mark task done"
                    (click)="markDone($event, t)"
                  >
                    <i class="fi fi-rr-check"></i>
                  </button>
                  <span class="mw-key">{{ taskKey(t) }}</span>
                  <span class="mw-title">{{ t.title }}</span>
                  <span class="badge-mono">{{ t.status }}</span>
                  <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                    {{ projectName(t.project_id) }}
                  </span>
                </div>
              }
            </div>
          }
        </section>

        <!-- 4. UP NEXT -->
        <section class="mw-section paper-panel" aria-label="Upcoming tasks">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-arrow-right text-purple"></i> UP NEXT</h4>
            <span class="badge-mono">{{ buckets().upNext.length }}</span>
          </div>
          @if (buckets().upNext.length === 0) {
            <p class="mw-empty">Queue is clear — no upcoming tasks.</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().upNext.slice(0, 12); track t.id) {
                <div class="mw-row" (click)="selectTask.emit(t)">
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
          }
        </section>

        <!-- 5. OVERDUE -->
        <section class="mw-section paper-panel" [class.has-alert]="buckets().overdue.length > 0" aria-label="Overdue tasks">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-triangle-warning text-rose"></i> OVERDUE</h4>
            <span class="badge-mono" [ngClass]="buckets().overdue.length > 0 ? 'badge-rose' : ''">
              {{ buckets().overdue.length }}
            </span>
          </div>
          @if (buckets().overdue.length === 0) {
            <p class="mw-empty">Zero overdue tasks — great pace!</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().overdue; track t.id) {
                <div class="mw-row" (click)="selectTask.emit(t)">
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
                  <span class="mw-proj-pill" [style.border-left-color]="projectColor(t.project_id)">
                    {{ projectName(t.project_id) }}
                  </span>
                </div>
              }
            </div>
          }
        </section>

        <!-- 6. RECENTLY COMPLETED -->
        <section class="mw-section paper-panel" aria-label="Recently completed tasks">
          <div class="mw-section-header">
            <h4><i class="fi fi-rr-check-circle text-emerald"></i> RECENTLY COMPLETED</h4>
            <span class="badge-mono badge-emerald">{{ buckets().recentlyCompleted.length }}</span>
          </div>
          @if (buckets().recentlyCompleted.length === 0) {
            <p class="mw-empty">No tasks completed in the last 7 days.</p>
          } @else {
            <div class="mw-list">
              @for (t of buckets().recentlyCompleted.slice(0, 10); track t.id) {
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
      </div>
    </div>
  `,
  styles: [`
    .my-work-container {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }
    .my-work-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      flex-wrap: wrap;
    }
    .mw-title-wrap {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .mw-summary-text {
      font-size: 0.76rem;
      color: var(--text-muted);
    }
    .mw-scope-toggle {
      display: inline-flex;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      overflow: hidden;
    }
    .scope-btn {
      padding: 0.3rem 0.65rem;
      font-size: 0.7rem;
      font-family: var(--font-mono);
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
    }
    .scope-btn.active {
      background: var(--bg-surface-active);
      color: var(--text-main);
      font-weight: 700;
    }
    .my-work-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
      gap: 0.9rem;
    }
    .mw-section {
      padding: 0.85rem 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .mw-section.has-alert {
      border-left: 3px solid var(--accent-rose, #f43f5e);
    }
    .mw-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .mw-section-header h4 {
      margin: 0;
      font-size: 0.8rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .mw-empty {
      margin: 0;
      font-size: 0.74rem;
      color: var(--text-muted);
      padding: 0.4rem 0;
    }
    .mw-list {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .mw-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.6rem;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      cursor: pointer;
      font-size: 0.75rem;
      transition: var(--transition-fast);
    }
    .mw-row:hover {
      border-color: var(--accent-cyan, #06b6d4);
      background: var(--bg-surface-hover);
    }
    .mw-row-done .mw-title {
      text-decoration: line-through;
      opacity: 0.75;
    }
    .mw-check-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid var(--border-medium);
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    .mw-check-btn:hover {
      border-color: var(--accent-emerald);
      color: var(--accent-emerald);
    }
    .mw-key {
      font-weight: 700;
      color: var(--accent-cyan);
      flex-shrink: 0;
    }
    .mw-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-main);
    }
    .mw-due {
      font-size: 0.68rem;
      color: var(--text-muted);
      flex-shrink: 0;
    }
    .mw-proj-pill {
      font-size: 0.65rem;
      padding: 0.1rem 0.4rem;
      border-radius: 3px;
      border-left: 3px solid var(--accent-cyan);
      background: var(--bg-surface);
      color: var(--text-muted);
      flex-shrink: 0;
      max-width: 110px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `]
})
export class MyWorkPanelComponent {
  @Output() selectTask = new EventEmitter<Task>();

  scope = signal<'mine' | 'all'>('all');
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

  constructor(
    public taskService: TaskService,
    public projectService: ProjectService,
    public authService: AuthService
  ) {}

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
