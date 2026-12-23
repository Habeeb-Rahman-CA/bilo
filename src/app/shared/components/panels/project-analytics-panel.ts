import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { PlanningService } from '../../../core/services/project/planning.service';
import { computeProjectAnalytics } from '../../../core/utils/project/analytics.util';

@Component({
  selector: 'app-project-analytics-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="analytics-panel paper-panel font-mono">
      <div class="analytics-header">
        <div class="analytics-header-left">
          <i class="fi fi-rr-stats text-cyan"></i>
          <h3>Project Analytics</h3>
          <span class="badge-mono text-cyan">LIVE METRICS</span>
        </div>
        <span class="analytics-release-badge badge-mono">
          Release Readiness: {{ analytics().releaseProgress.percent }}%
        </span>
      </div>

      <!-- PROJECT HEALTH EXECUTIVE SUMMARY -->
      @let health = analytics().projectHealth;
      <div class="health-summary-card">
        <div class="health-top-bar">
          <div class="health-title-group">
            <i class="fi fi-rr-heart-rate" [ngClass]="{
              'text-emerald': health.overall === 'Healthy',
              'text-amber': health.overall === 'At Risk',
              'text-rose': health.overall === 'Critical'
            }"></i>
            <span class="health-heading">PROJECT HEALTH</span>
            <span class="badge-mono" [ngClass]="{
              'badge-emerald': health.overall === 'Healthy',
              'badge-amber': health.overall === 'At Risk',
              'badge-rose': health.overall === 'Critical'
            }">
              Overall: {{ health.overall }} ({{ health.score }}/100)
            </span>
          </div>
          <span class="health-progress-text">Progress: <strong>{{ health.progressPercent }}%</strong></span>
        </div>

        <div class="health-metrics-strip">
          <div class="hm-pill"><span class="hm-k">Tasks</span><strong class="hm-v">{{ health.completedTasks }} / {{ health.totalTasks }}</strong></div>
          <div class="hm-pill"><span class="hm-k">Overdue</span><strong class="hm-v" [class.text-rose]="health.overdueCount > 0">{{ health.overdueCount }}</strong></div>
          <div class="hm-pill"><span class="hm-k">Blocked</span><strong class="hm-v" [class.text-rose]="health.blockedCount > 0">{{ health.blockedCount }}</strong></div>
          <div class="hm-pill"><span class="hm-k">Unassigned</span><strong class="hm-v" [class.text-amber]="health.unassignedCount > 0">{{ health.unassignedCount }}</strong></div>
          <div class="hm-pill"><span class="hm-k">Sprint</span><strong class="hm-v text-emerald">{{ health.sprintPercent !== null ? (health.sprintPercent + '%') : '—' }}</strong></div>
          <div class="hm-pill"><span class="hm-k">Milestone</span><strong class="hm-v text-cyan">{{ health.milestonePercent }}%</strong></div>
          <div class="hm-pill"><span class="hm-k">Team capacity</span><strong class="hm-v" [class.text-rose]="health.teamCapacityPercent > 100">{{ health.teamCapacityPercent }}%</strong></div>
        </div>

        <!-- Risks Section -->
        @if (health.risks.length > 0) {
          <div class="health-risks-list">
            <div class="risks-label">ACTIVE RISKS ({{ health.risks.length }})</div>
            @for (risk of health.risks; track risk.id) {
              <div class="risk-item" [class.risk-high]="risk.severity === 'high'">
                <i [class]="risk.severity === 'high' ? 'fi fi-rr-triangle-warning text-rose' : 'fi fi-rr-info text-amber'"></i>
                <div class="risk-text">
                  <strong>{{ risk.title }}</strong>
                  <span class="risk-detail">{{ risk.detail }}</span>
                </div>
              </div>
            }
          </div>
        } @else {
          <div class="health-clear-banner">
            <i class="fi fi-rr-check-circle text-emerald"></i>
            <span>No active delivery risks — no blocked tasks, overdue critical bugs, or over-capacity bottlenecks.</span>
          </div>
        }
      </div>

      <!-- Flow & Health KPI Grid -->
      <div class="analytics-kpi-grid">
        <div class="a-kpi">
          <span class="a-kpi-label">VELOCITY</span>
          <span class="a-kpi-val text-cyan">{{ analytics().velocityPoints }} SP</span>
          <span class="a-kpi-sub">{{ analytics().velocityTasks7d }} tasks / 7d</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">THROUGHPUT</span>
          <span class="a-kpi-val">{{ analytics().throughputPerWeek }}/wk</span>
          <span class="a-kpi-sub">4-week rolling avg</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">CYCLE TIME</span>
          <span class="a-kpi-val">{{ analytics().avgCycleTimeDays }}d</span>
          <span class="a-kpi-sub">Start &rarr; Done avg</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">LEAD TIME</span>
          <span class="a-kpi-val">{{ analytics().avgLeadTimeDays }}d</span>
          <span class="a-kpi-sub">Created &rarr; Done avg</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">TASK AGING</span>
          <span class="a-kpi-val">{{ analytics().avgTaskAgeDays }}d</span>
          <span class="a-kpi-sub">Oldest open: {{ analytics().oldestOpenTaskDays }}d</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">OVERDUE</span>
          <span class="a-kpi-val" [class.text-rose]="analytics().overdueCount > 0">{{ analytics().overdueCount }}</span>
          <span class="a-kpi-sub">1-3d: {{ analytics().overdueBuckets.d1to3 }} &middot; 4-7d: {{ analytics().overdueBuckets.d4to7 }} &middot; 8d+: {{ analytics().overdueBuckets.d8plus }}</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">BLOCKED TASKS</span>
          <span class="a-kpi-val" [class.text-rose]="analytics().blockedCount > 0">{{ analytics().blockedCount }}</span>
          <span class="a-kpi-sub">Active dependency blocks</span>
        </div>

        <div class="a-kpi">
          <span class="a-kpi-label">RELEASE PROGRESS</span>
          <span class="a-kpi-val text-emerald">{{ analytics().releaseProgress.percent }}%</span>
          <span class="a-kpi-sub">{{ analytics().releaseProgress.completedTasks }}/{{ analytics().releaseProgress.totalTasks }} tasks &middot; {{ analytics().releaseProgress.completedMilestones }}/{{ analytics().releaseProgress.totalMilestones }} MS</span>
        </div>
      </div>

      <!-- Lower Row: Work Distribution + Sprint & Milestone Progress -->
      <div class="analytics-lower-grid">
        <!-- Work Distribution -->
        <div class="a-card">
          <div class="a-card-title">WORK DISTRIBUTION</div>
          @if (analytics().workByAssignee.length === 0) {
            <div class="a-empty">No tasks in this workspace yet.</div>
          } @else {
            @for (asg of analytics().workByAssignee; track asg.name) {
              <div class="bar-row">
                <span class="bar-label">{{ asg.name }}</span>
                <div class="bar-track">
                  <div class="bar-fill" [style.width.%]="asg.percent"></div>
                </div>
                <span class="bar-val">{{ asg.completed }}/{{ asg.total }}</span>
              </div>
            }
          }

          @if (analytics().workByType.length > 0) {
            <div class="type-pills-row">
              @for (tp of analytics().workByType; track tp.type) {
                <span class="badge-mono">{{ tp.type.toUpperCase() }}: {{ tp.count }} ({{ tp.percent }}%)</span>
              }
            </div>
          }
        </div>

        <!-- Sprint & Milestone Progress -->
        <div class="a-card">
          <div class="a-card-title">SPRINT &amp; MILESTONE PROGRESS</div>

          @if (analytics().activeSprint; as sp) {
            <div class="bar-row">
              <span class="bar-label text-emerald"><strong>{{ sp.name }}</strong></span>
              <div class="bar-track">
                <div class="bar-fill" [style.width.%]="sp.percent" style="background: #10b981;"></div>
              </div>
              <span class="bar-val">{{ sp.percent }}%</span>
            </div>
          } @else {
            <div class="a-empty" style="margin-bottom: 6px;">No active sprint.</div>
          }

          @if (analytics().milestones.length === 0) {
            <div class="a-empty">No milestones defined yet.</div>
          } @else {
            @for (ms of analytics().milestones.slice(0, 5); track ms.id) {
              <div class="bar-row">
                <span class="bar-label">{{ ms.title }}</span>
                <div class="bar-track">
                  <div class="bar-fill" [style.width.%]="ms.percent" [style.background]="ms.color"></div>
                </div>
                <span class="bar-val">{{ ms.percent }}%</span>
              </div>
            }
          }
        </div>
      </div>

      <!-- Team Workload & Capacity Card -->
      <div class="a-card">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
          <div class="a-card-title">WORKLOAD &amp; TEAM CAPACITY</div>
          <div style="display: flex; align-items: center; gap: 6px; font-size: 0.7rem; color: var(--text-muted);">
            <span>Default Weekly Capacity:</span>
            <input
              type="number"
              min="1"
              max="168"
              class="form-input font-mono"
              style="width: 64px; padding: 2px 6px; font-size: 0.72rem;"
              [ngModel]="weeklyCapacityHours()"
              (ngModelChange)="setWeeklyCapacity($event)"
            />
            <span>h/wk</span>
          </div>
        </div>

        @if (analytics().teamCapacity.length === 0) {
          <div class="a-empty">Assign open tasks to team members to monitor workload and capacity utilization.</div>
        } @else {
          @for (member of analytics().teamCapacity; track member.name) {
            <div class="cap-row">
              <div class="cap-name-col">
                <strong>{{ member.name }}</strong>
                <span class="cap-meta">{{ member.assignedTasks }} tasks &middot; {{ member.estimatedHours }}h / {{ member.availableCapacityHours }}h</span>
              </div>
              <div class="bar-track">
                <div
                  class="bar-fill"
                  [style.width.%]="member.utilizationPercent > 100 ? 100 : member.utilizationPercent"
                  [style.background]="member.isOverCapacity ? '#f43f5e' : member.utilizationPercent >= 85 ? '#f59e0b' : '#10b981'"
                ></div>
              </div>
              <div class="cap-pct-col">
                <span [class.text-rose]="member.isOverCapacity" [class.text-amber]="!member.isOverCapacity && member.utilizationPercent >= 85" [class.text-emerald]="member.utilizationPercent < 85">
                  {{ member.utilizationPercent }}%
                </span>
                @if (member.isOverCapacity) {
                  <span class="badge-mono badge-rose" style="font-size: 0.6rem; margin-left: 4px;">OVER</span>
                }
              </div>
            </div>
          }
        }
      </div>
    </section>
  `,
  styles: [`
    .analytics-panel {
      padding: 16px;
      margin-top: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .health-summary-card {
      padding: 0.85rem 1rem;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.7rem;
    }
    .health-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      flex-wrap: wrap;
    }
    .health-title-group {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .health-heading {
      font-size: 0.82rem;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .health-progress-text {
      font-size: 0.78rem;
      color: var(--text-muted);
    }
    .health-metrics-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
      gap: 0.5rem;
    }
    .hm-pill {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      padding: 0.45rem 0.6rem;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
    }
    .hm-k {
      font-size: 0.64rem;
      color: var(--text-muted);
      text-transform: uppercase;
    }
    .hm-v {
      font-size: 0.88rem;
      color: var(--text-main);
    }
    .health-risks-list {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      padding-top: 0.45rem;
      border-top: 1px solid var(--border-subtle);
    }
    .risks-label {
      font-size: 0.65rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }
    .risk-item {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      padding: 0.45rem 0.65rem;
      border-radius: var(--radius-xs);
      border-left: 3px solid var(--accent-amber, #f59e0b);
      background: var(--bg-surface);
      font-size: 0.74rem;
    }
    .risk-item.risk-high {
      border-left-color: var(--accent-rose, #f43f5e);
    }
    .risk-text {
      display: flex;
      flex-direction: column;
      gap: 0.12rem;
    }
    .risk-detail {
      font-size: 0.68rem;
      color: var(--text-muted);
    }
    .health-clear-banner {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.72rem;
      color: var(--text-muted);
      padding-top: 0.35rem;
      border-top: 1px solid var(--border-subtle);
    }

    .analytics-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .analytics-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .analytics-header h3 {
      margin: 0;
      font-size: 0.92rem;
      font-weight: 700;
    }

    .analytics-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }

    .a-kpi {
      padding: 10px 12px;
      border: 1px solid var(--border-color);
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .a-kpi-label {
      font-size: 0.65rem;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }

    .a-kpi-val {
      font-size: 1.25rem;
      font-weight: 700;
    }

    .a-kpi-sub {
      font-size: 0.66rem;
      color: var(--text-muted);
    }

    .analytics-lower-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .a-card {
      padding: 12px;
      border: 1px solid var(--border-color);
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .a-card-title {
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }

    .bar-row {
      display: grid;
      grid-template-columns: 120px 1fr 48px;
      align-items: center;
      gap: 8px;
      font-size: 0.74rem;
    }

    .bar-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .bar-track {
      height: 8px;
      border-radius: 999px;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.2));
      overflow: hidden;
    }

    .bar-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent-cyan, #06b6d4);
      transition: width 0.25s ease;
    }

    .bar-val {
      text-align: right;
      font-weight: 700;
      font-size: 0.72rem;
    }

    .type-pills-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 4px;
      padding-top: 6px;
      border-top: 1px dashed var(--border-color);
    }

    .a-empty {
      font-size: 0.74rem;
      color: var(--text-muted);
      font-style: italic;
    }

    .cap-row {
      display: grid;
      grid-template-columns: 200px 1fr 96px;
      align-items: center;
      gap: 10px;
      font-size: 0.74rem;
    }

    .cap-name-col {
      display: flex;
      flex-direction: column;
      gap: 1px;
      overflow: hidden;
    }

    .cap-meta {
      font-size: 0.65rem;
      color: var(--text-muted);
    }

    .cap-pct-col {
      text-align: right;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: flex-end;
    }

    @media (max-width: 900px) {
      .cap-row {
        grid-template-columns: 1fr;
        gap: 4px;
      }
      .cap-pct-col {
        justify-content: flex-start;
      }
    }

    @media (max-width: 900px) {
      .analytics-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .analytics-lower-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class ProjectAnalyticsPanelComponent {
  weeklyCapacityHours = signal<number>(this.loadSavedCapacity());

  private loadSavedCapacity(): number {
    if (typeof localStorage === 'undefined') return 40;
    const saved = Number(localStorage.getItem('bilo_weekly_capacity_hours'));
    return saved && saved > 0 ? saved : 40;
  }

  setWeeklyCapacity(val: any) {
    const num = Number(val);
    if (!isNaN(num) && num >= 1 && num <= 168) {
      this.weeklyCapacityHours.set(num);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('bilo_weekly_capacity_hours', String(num));
      }
    }
  }

  analytics = computed(() => {
    const pid = this.projectService.activeProject()?.id || this.projectService.projects()[0]?.id || '';
    const tasks = this.taskService.tasks().filter(t => !pid || t.project_id === pid);
    const milestones = this.planningService.getMilestonesForProject(pid);
    const sprints = this.planningService.getSprintsForProject(pid);
    const blockedIds = new Set<string>(
      tasks.filter(t => this.taskService.isTaskBlocked(t.id)).map(t => t.id)
    );
    return computeProjectAnalytics(tasks, milestones, sprints, blockedIds, Date.now(), this.weeklyCapacityHours());
  });

  constructor(
    private taskService: TaskService,
    private projectService: ProjectService,
    private planningService: PlanningService
  ) {}
}
