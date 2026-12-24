import { Component, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlanningService } from '../../core/services/project/planning.service';
import { ProjectService } from '../../core/services/project/project.service';
import { TaskService } from '../../core/services/project/task.service';
import { WorkspaceService } from '../../core/services/ui/workspace.service';
import { ToastService } from '../../core/services/ui/toast.service';
import {
  ProjectGoal,
  ProjectMilestone,
  ProjectSprint,
  ProjectRelease,
  GoalStatus,
  MilestoneStatus,
  ReleaseStatus,
  Task,
  TaskType
} from '../../core/models/project.model';
import { getTaskKey } from '../../core/utils/task/task-key.util';
import { SelectComponent, SelectOption } from '../../shared/components/ui/select';
import { DatePickerComponent } from '../../shared/components/ui/date-picker';
import { ColorPickerComponent } from '../../shared/components/ui/color-picker';
import { ConfirmModalComponent } from '../../shared/components/modals/confirm-modal';
import { TaskModalComponent } from '../../shared/components/modals/task-modal';
import { TaskDetailModalComponent } from '../../shared/components/modals/task-detail-modal';

type PlanningTab = 'goals' | 'roadmap' | 'milestones' | 'epics' | 'sprints' | 'releases';
type RoadmapViewMode = 'timeline' | 'quarters';
type RoadmapItemFilter = 'all' | 'milestones' | 'epics';

interface RoadmapMonth {
  label: string;
  year: number;
  month: number;
  startMs: number;
  endMs: number;
}

interface RoadmapEntry {
  id: string;
  kind: 'milestone' | 'epic';
  title: string;
  subtitle: string;
  owner: string;
  status: string;
  statusClass: string;
  color: string;
  startDate?: string;
  targetDate?: string;
  quarterLabel: string;
  leftPercent: number;
  widthPercent: number;
  progress: number;
  taskCount: number;
  completedCount: number;
  hasDates: boolean;
  milestone?: ProjectMilestone;
  epic?: Task;
}

interface RoadmapQuarterGroup {
  quarter: string;
  items: RoadmapEntry[];
  avgProgress: number;
}

@Component({
  selector: 'app-planning',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SelectComponent,
    DatePickerComponent,
    ColorPickerComponent,
    ConfirmModalComponent,
    TaskModalComponent,
    TaskDetailModalComponent
  ],
  template: `
    <div class="planning-workspace font-mono">
      <!-- Top Header Strip -->
      <div class="view-header-strip paper-panel">
        <div class="view-header-left">
          <span class="badge-mono">02 PLANNING</span>
          <h2 class="view-header-title">Project Planning</h2>
          @if (activeProject(); as proj) {
            <span class="badge-mono text-cyan">{{ proj.name }}</span>
          }
        </div>

        <div class="view-header-right">
          <button class="btn btn-secondary btn-sm" (click)="openGoalModal()">
            <i class="fi fi-rr-bullseye"></i> New Goal
          </button>
          <button class="btn btn-secondary btn-sm" (click)="openMilestoneModal()">
            <i class="fi fi-rr-flag"></i> New Milestone
          </button>
          <button class="btn btn-primary btn-sm" (click)="openSprintModal()">
            <i class="fi fi-rr-refresh"></i> New Sprint
          </button>
        </div>
      </div>

      <!-- Planning Flow Breadcrumb & KPI Strip -->
      <div class="planning-kpi-grid">
        <div class="kpi-card paper-panel" (click)="activeTab.set('goals')">
          <div class="kpi-label">GOALS</div>
          <div class="kpi-value">{{ projectGoals().length }}</div>
          <div class="kpi-sub">{{ achievedGoalsCount() }} achieved</div>
        </div>

        <div class="kpi-card paper-panel" (click)="activeTab.set('milestones')">
          <div class="kpi-label">MILESTONES</div>
          <div class="kpi-value">{{ projectMilestones().length }}</div>
          <div class="kpi-sub">{{ activeMilestonesCount() }} active &middot; {{ completedMilestonesCount() }} done</div>
        </div>

        <div class="kpi-card paper-panel" (click)="activeTab.set('epics')">
          <div class="kpi-label">EPICS</div>
          <div class="kpi-value">{{ projectEpics().length }}</div>
          <div class="kpi-sub">{{ projectTasks().length }} total work items</div>
        </div>

        <div class="kpi-card paper-panel" (click)="activeTab.set('roadmap')">
          <div class="kpi-label">EXECUTION ROLLUP</div>
          <div class="kpi-value text-cyan">{{ overallProgressPercent() }}%</div>
          <div class="kpi-progress-track">
            <div class="kpi-progress-fill" [style.width.%]="overallProgressPercent()"></div>
          </div>
        </div>
      </div>

      <!-- Sub-Navigation Tabs -->
      <div class="planning-tabs paper-panel">
        <button class="planning-tab-btn" [class.active]="activeTab() === 'goals'" (click)="activeTab.set('goals')">
          <i class="fi fi-rr-bullseye"></i> Goals
          <span class="tab-count">{{ projectGoals().length }}</span>
        </button>
        <button class="planning-tab-btn" [class.active]="activeTab() === 'roadmap'" (click)="activeTab.set('roadmap')">
          <i class="fi fi-rr-chart-gantt"></i> Roadmap
        </button>
        <button class="planning-tab-btn" [class.active]="activeTab() === 'milestones'" (click)="activeTab.set('milestones')">
          <i class="fi fi-rr-flag"></i> Milestones
          <span class="tab-count">{{ projectMilestones().length }}</span>
        </button>
        <button class="planning-tab-btn" [class.active]="activeTab() === 'epics'" (click)="activeTab.set('epics')">
          <i class="fi fi-rr-rocket"></i> Epics &amp; Rollup
          <span class="tab-count">{{ projectEpics().length }}</span>
        </button>
        <button class="planning-tab-btn" [class.active]="activeTab() === 'sprints'" (click)="activeTab.set('sprints')">
          <i class="fi fi-rr-refresh"></i> Sprints
          <span class="tab-count">{{ projectSprints().length }}</span>
        </button>
        <button class="planning-tab-btn" [class.active]="activeTab() === 'releases'" (click)="activeTab.set('releases')">
          <i class="fi fi-rr-tags"></i> Releases
          <span class="tab-count">{{ projectReleases().length }}</span>
        </button>

        <div class="tabs-flow-hint desktop-only">
          <span>Project &rarr; Goals &rarr; Roadmap &rarr; Milestones &rarr; Epics &rarr; Tasks</span>
        </div>
      </div>

      <!-- ==================== TAB 1: GOALS ==================== -->
      @if (activeTab() === 'goals') {
        <div class="planning-section">
          @if (projectGoals().length === 0) {
            <div class="empty-state paper-panel">
              <i class="fi fi-rr-bullseye empty-icon text-cyan"></i>
              <h3>No Project Goals Yet</h3>
              <p>Define strategic goals to align your roadmap, milestones, epics, and day-to-day execution.</p>
              <button class="btn btn-primary btn-sm" (click)="openGoalModal()">
                <i class="fi fi-rr-plus"></i> Create First Goal
              </button>
            </div>
          } @else {
            <div class="goals-grid">
              @for (goal of projectGoals(); track goal.id) {
                @let gp = getGoalProgress(goal.id);
                @let linkedMs = getMilestonesForGoal(goal.id);
                <div class="goal-card paper-panel" [style.border-left-color]="goal.color">
                  <div class="card-top-row">
                    <div class="card-title-group">
                      <span class="color-dot" [style.background]="goal.color"></span>
                      <h3 class="card-title">{{ goal.title }}</h3>
                    </div>
                    <div class="card-actions">
                      <span class="status-pill" [ngClass]="'status-' + goal.status">{{ formatStatus(goal.status) }}</span>
                      <button class="btn btn-ghost btn-xs" (click)="openGoalModal(goal)" title="Edit Goal">
                        <i class="fi fi-rr-edit"></i>
                      </button>
                      <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteGoal(goal)" title="Delete Goal">
                        <i class="fi fi-rr-trash"></i>
                      </button>
                    </div>
                  </div>

                  @if (goal.description) {
                    <p class="card-desc">{{ goal.description }}</p>
                  }

                  <div class="card-meta-row">
                    @if (goal.target_date) {
                      <span class="meta-chip"><i class="fi fi-rr-calendar"></i> Target: {{ goal.target_date }}</span>
                    }
                    <span class="meta-chip"><i class="fi fi-rr-flag"></i> {{ gp.completedMilestones }}/{{ gp.totalMilestones }} Milestones</span>
                    <span class="meta-chip"><i class="fi fi-rr-checkbox"></i> {{ gp.completedTasks }}/{{ gp.totalTasks }} Tasks</span>
                  </div>

                  <div class="progress-block">
                    <div class="progress-header">
                      <span>PROGRESS</span>
                      <span class="progress-pct">{{ gp.percent }}%</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" [style.width.%]="gp.percent" [style.background]="goal.color"></div>
                    </div>
                  </div>

                  <!-- Measurable Objectives / Key Results -->
                  <div class="linked-list">
                    <div class="linked-list-header">
                      <span>OBJECTIVES ({{ (goal.objectives || []).length }})</span>
                    </div>
                    @if ((goal.objectives || []).length > 0) {
                      <div style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px;">
                        @for (obj of goal.objectives || []; track obj.id) {
                          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px; border-radius: 5px; font-size: 0.75rem;">
                            <label style="display: flex; align-items: center; gap: 6px; flex: 1; cursor: pointer;">
                              <input type="checkbox" [checked]="obj.completed" (change)="toggleGoalObjective(goal.id, obj.id)" />
                              <span [class.completed-text]="obj.completed">{{ obj.title }}</span>
                            </label>
                            <button type="button" class="btn btn-ghost btn-xs text-rose" style="padding: 1px 4px;" (click)="removeGoalObjective(goal.id, obj.id)" title="Remove objective">
                              <i class="fi fi-rr-cross-small"></i>
                            </button>
                          </div>
                        }
                      </div>
                    }
                    <div style="display: flex; gap: 6px; align-items: center;">
                      <input
                        type="text"
                        class="form-input font-mono"
                        style="flex: 1; padding: 4px 8px; font-size: 0.74rem;"
                        [ngModel]="goalObjectiveInputs()[goal.id] || ''"
                        (ngModelChange)="setGoalObjectiveInput(goal.id, $event)"
                        (keydown.enter)="addGoalObjective(goal.id)"
                        placeholder="Add objective (e.g. 95% test coverage)..."
                      />
                      <button
                        type="button"
                        class="btn btn-secondary btn-xs"
                        (click)="addGoalObjective(goal.id)"
                        [disabled]="!(goalObjectiveInputs()[goal.id] || '').trim()"
                      >+ Add</button>
                    </div>
                  </div>

                  <!-- Linked Milestones -->
                  <div class="linked-list">
                    <div class="linked-list-header">
                      <span>LINKED MILESTONES</span>
                      <button class="btn btn-ghost btn-xs text-cyan" (click)="openMilestoneModal(null, goal.id)">
                        <i class="fi fi-rr-plus"></i> Add Milestone
                      </button>
                    </div>
                    @if (linkedMs.length === 0) {
                      <div class="linked-empty">No milestones linked to this goal yet.</div>
                    } @else {
                      @for (ms of linkedMs; track ms.id) {
                        @let mp = getMilestoneProgress(ms.id);
                        <div class="linked-item" (click)="activeTab.set('milestones')">
                          <span class="color-dot-sm" [style.background]="ms.color"></span>
                          <span class="linked-item-title">{{ ms.title }}</span>
                          @if (ms.target_date) {
                            <span class="linked-item-date">{{ ms.target_date }}</span>
                          }
                          <span class="badge-mono">{{ mp.percent }}%</span>
                        </div>
                      }
                    }
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- ==================== TAB 2: ROADMAP (TIMELINE & QUARTERS) ==================== -->
      @if (activeTab() === 'roadmap') {
        <div class="planning-section">
          <div class="roadmap-panel paper-panel">
            <div class="roadmap-toolbar">
              <div class="roadmap-toolbar-left">
                <h3 class="section-subtitle">Project Roadmap</h3>
                <div class="roadmap-segmented">
                  <button class="seg-btn" [class.active]="roadmapViewMode() === 'timeline'" (click)="roadmapViewMode.set('timeline')">
                    <i class="fi fi-rr-chart-gantt"></i> Timeline
                  </button>
                  <button class="seg-btn" [class.active]="roadmapViewMode() === 'quarters'" (click)="roadmapViewMode.set('quarters')">
                    <i class="fi fi-rr-calendar-lines"></i> Quarters
                  </button>
                </div>
                <div class="roadmap-segmented">
                  <button class="seg-btn" [class.active]="roadmapFilter() === 'all'" (click)="roadmapFilter.set('all')">All</button>
                  <button class="seg-btn" [class.active]="roadmapFilter() === 'milestones'" (click)="roadmapFilter.set('milestones')">Milestones</button>
                  <button class="seg-btn" [class.active]="roadmapFilter() === 'epics'" (click)="roadmapFilter.set('epics')">Epics</button>
                </div>
              </div>
              @if (roadmapViewMode() === 'timeline') {
                <div class="roadmap-toolbar-right">
                  <span class="text-muted">{{ roadmapRangeLabel() }}</span>
                  <button class="btn btn-ghost btn-xs" (click)="shiftRoadmapMonths(-2)" title="Previous 2 months">
                    <i class="fi fi-rr-angle-left"></i> Prev
                  </button>
                  <button class="btn btn-ghost btn-xs" (click)="resetRoadmapRange()">Today</button>
                  <button class="btn btn-ghost btn-xs" (click)="shiftRoadmapMonths(2)" title="Next 2 months">
                    Next <i class="fi fi-rr-angle-right"></i>
                  </button>
                </div>
              }
            </div>

            @if (filteredRoadmapEntries().length === 0) {
              <div class="empty-state-inline">
                <p>Add milestones or epics with target dates to visualize your project roadmap.</p>
                <div class="epics-toolbar-actions">
                  <button class="btn btn-primary btn-sm" (click)="openMilestoneModal()">
                    <i class="fi fi-rr-flag"></i> Add Milestone
                  </button>
                  <button class="btn btn-secondary btn-sm" (click)="openCreateTaskForMilestone('', 'epic')">
                    <i class="fi fi-rr-rocket"></i> Add Epic
                  </button>
                </div>
              </div>
            } @else if (roadmapViewMode() === 'timeline') {
              <div class="roadmap-scroll">
                <!-- Month Header Row -->
                <div class="roadmap-grid-header">
                  <div class="roadmap-label-col">MILESTONE / EPIC &bull; STATUS &bull; OWNER &bull; TARGET</div>
                  <div class="roadmap-timeline-col">
                    @for (m of roadmapMonths(); track m.label) {
                      <div class="roadmap-month-cell">{{ m.label }}</div>
                    }
                  </div>
                </div>

                <!-- Timeline Rows -->
                <div class="roadmap-rows">
                  @for (item of filteredRoadmapEntries(); track item.id) {
                    <div class="roadmap-row">
                      <div class="roadmap-label-col" (click)="openRoadmapEntry(item)">
                        <div class="roadmap-ms-name">
                          <span class="task-type-tag" [ngClass]="item.kind === 'epic' ? 'type-epic' : 'type-milestone'">
                            {{ item.kind === 'epic' ? 'EPIC' : 'MS' }}
                          </span>
                          <span class="roadmap-item-title-text">{{ item.title }}</span>
                          <span class="status-pill" [ngClass]="item.statusClass">{{ formatStatus(item.status) }}</span>
                        </div>
                        <div class="roadmap-ms-meta">
                          <span>{{ item.subtitle }}</span>
                          @if (item.owner) {
                            <span>&middot; <i class="fi fi-rr-user"></i> {{ item.owner }}</span>
                          }
                          @if (item.targetDate) {
                            <span>&middot; <i class="fi fi-rr-calendar"></i> {{ item.targetDate }}</span>
                          }
                        </div>
                      </div>

                      <div class="roadmap-timeline-col roadmap-track-area">
                        <!-- Month Gridlines -->
                        <div class="roadmap-gridlines">
                          @for (m of roadmapMonths(); track m.label) {
                            <div class="roadmap-gridline"></div>
                          }
                        </div>

                        <!-- Today Marker -->
                        @if (todayMarkerPercent() !== null) {
                          <div class="roadmap-today-line" [style.left.%]="todayMarkerPercent()" title="Today"></div>
                        }

                        @if (item.hasDates) {
                          <div
                            class="roadmap-bar"
                            [style.left.%]="item.leftPercent"
                            [style.width.%]="item.widthPercent"
                            [style.border-color]="item.color"
                            (click)="openRoadmapEntry(item)"
                            [title]="item.title + ' (' + (item.startDate || '—') + ' → ' + (item.targetDate || '—') + ') • ' + item.progress + '%'"
                          >
                            <div class="roadmap-bar-fill" [style.width.%]="item.progress" [style.background]="item.color"></div>
                            <span class="roadmap-bar-label">{{ item.title }} ({{ item.progress }}%)</span>
                          </div>
                        } @else {
                          <div class="roadmap-unscheduled" (click)="openRoadmapEntry(item)">
                            <span>No target date set — click to schedule on roadmap</span>
                          </div>
                        }
                      </div>
                    </div>
                  }
                </div>
              </div>
            } @else {
              <!-- Quarter Summary View (e.g. 2026 Q4) -->
              <div class="quarter-groups">
                @for (group of roadmapQuarterGroups(); track group.quarter) {
                  <div class="quarter-block">
                    <div class="quarter-header">
                      <span class="quarter-title">{{ group.quarter }}</span>
                      <span class="badge-mono text-cyan">{{ group.items.length }} items &middot; {{ group.avgProgress }}% avg</span>
                    </div>
                    <div class="quarter-rows">
                      @for (item of group.items; track item.id) {
                        <div class="quarter-row" (click)="openRoadmapEntry(item)">
                          <div class="quarter-row-left">
                            <span class="task-type-tag" [ngClass]="item.kind === 'epic' ? 'type-epic' : 'type-milestone'">
                              {{ item.kind === 'epic' ? 'EPIC' : 'MS' }}
                            </span>
                            <span class="quarter-row-title">{{ item.title }}</span>
                            <span class="status-pill" [ngClass]="item.statusClass">{{ formatStatus(item.status) }}</span>
                          </div>

                          <div class="quarter-row-meta">
                            @if (item.owner) {
                              <span class="meta-chip"><i class="fi fi-rr-user"></i> {{ item.owner }}</span>
                            }
                            @if (item.targetDate) {
                              <span class="meta-chip"><i class="fi fi-rr-calendar"></i> {{ item.targetDate }}</span>
                            }
                          </div>

                          <div class="quarter-row-progress">
                            <div class="quarter-progress-bar">
                              <div class="quarter-progress-fill" [style.width.%]="item.progress" [style.background]="item.color"></div>
                            </div>
                            <span class="quarter-progress-pct">{{ item.progress }}%</span>
                          </div>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- ==================== TAB 3: MILESTONES ==================== -->
      @if (activeTab() === 'milestones') {
        <div class="planning-section">
          @if (projectMilestones().length === 0) {
            <div class="empty-state paper-panel">
              <i class="fi fi-rr-flag empty-icon text-cyan"></i>
              <h3>No Milestones Yet</h3>
              <p>Break your project goals into time-bound milestones and attach Epics or Tasks to track delivery.</p>
              <button class="btn btn-primary btn-sm" (click)="openMilestoneModal()">
                <i class="fi fi-rr-plus"></i> Create First Milestone
              </button>
            </div>
          } @else {
            <div class="milestones-list">
              @for (ms of projectMilestones(); track ms.id) {
                @let mp = getMilestoneProgress(ms.id);
                @let msTasks = getTasksForMilestone(ms.id);
                @let linkedGoal = getGoalById(ms.goal_id);
                <div class="milestone-card paper-panel" [style.border-left-color]="ms.color">
                  <div class="card-top-row">
                    <div class="card-title-group">
                      <span class="color-dot" [style.background]="ms.color"></span>
                      <h3 class="card-title">{{ ms.title }}</h3>
                      @if (linkedGoal) {
                        <span class="goal-chip" [style.border-color]="linkedGoal.color">
                          <i class="fi fi-rr-bullseye"></i> {{ linkedGoal.title }}
                        </span>
                      }
                    </div>
                    <div class="card-actions">
                      <span class="status-pill" [ngClass]="'status-' + ms.status">{{ formatStatus(ms.status) }}</span>
                      <button class="btn btn-secondary btn-xs" (click)="openCreateTaskForMilestone(ms.id, 'epic')" title="Add Epic to Milestone">
                        <i class="fi fi-rr-rocket"></i> + Epic
                      </button>
                      <button class="btn btn-secondary btn-xs" (click)="openCreateTaskForMilestone(ms.id, 'task')" title="Add Task to Milestone">
                        <i class="fi fi-rr-plus"></i> + Task
                      </button>
                      <button class="btn btn-ghost btn-xs" (click)="openMilestoneModal(ms)" title="Edit Milestone">
                        <i class="fi fi-rr-edit"></i>
                      </button>
                      <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteMilestone(ms)" title="Delete Milestone">
                        <i class="fi fi-rr-trash"></i>
                      </button>
                    </div>
                  </div>

                  @if (ms.description) {
                    <p class="card-desc">{{ ms.description }}</p>
                  }

                  <div class="card-meta-row">
                    @if (ms.owner) {
                      <span class="meta-chip"><i class="fi fi-rr-user"></i> Owner: {{ ms.owner }}</span>
                    }
                    @if (ms.start_date || ms.target_date) {
                      <span class="meta-chip">
                        <i class="fi fi-rr-calendar"></i>
                        {{ ms.start_date || 'Start TBD' }} &rarr; {{ ms.target_date || 'Target TBD' }}
                      </span>
                    }
                    <span class="meta-chip"><i class="fi fi-rr-checkbox"></i> {{ mp.completed }}/{{ mp.total }} completed ({{ mp.percent }}%)</span>
                  </div>

                  <div class="progress-track" style="margin-bottom: 12px;">
                    <div class="progress-fill" [style.width.%]="mp.percent" [style.background]="ms.color"></div>
                  </div>

                  <!-- Linked Work Items -->
                  @if (msTasks.length === 0) {
                    <div class="linked-empty">No epics or tasks assigned to this milestone yet.</div>
                  } @else {
                    <div class="ms-tasks-list">
                      @for (t of msTasks; track t.id) {
                        <div class="ms-task-row" (click)="selectedTask.set(t)">
                          <span class="task-type-tag" [ngClass]="'type-' + t.type">{{ t.type.toUpperCase() }}</span>
                          <span class="task-key-tag">{{ getTaskKeyStr(t) }}</span>
                          <span class="ms-task-title" [class.completed-text]="t.completed">{{ t.title }}</span>
                          <span class="badge-mono">{{ t.status }}</span>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- ==================== TAB 4: EPICS & HIERARCHY ROLLUP ==================== -->
      @if (activeTab() === 'epics') {
        <div class="planning-section">
          <div class="epics-toolbar paper-panel">
            <div>
              <h3 class="section-subtitle">Epics &rarr; Stories / Tasks Execution Rollup</h3>
              <span class="text-muted">Click any item to inspect or jump straight to the Kanban Board.</span>
            </div>
            <div class="epics-toolbar-actions">
              <button class="btn btn-secondary btn-sm" (click)="workspaceService.setWorkspace('04 TASKS')">
                <i class="fi fi-rr-layout-fluid"></i> Open Board
              </button>
              <button class="btn btn-primary btn-sm" (click)="openCreateTaskForMilestone('', 'epic')">
                <i class="fi fi-rr-rocket"></i> New Epic
              </button>
            </div>
          </div>

          @if (projectEpics().length === 0) {
            <div class="empty-state paper-panel">
              <i class="fi fi-rr-rocket empty-icon text-amber"></i>
              <h3>No Epics in This Project</h3>
              <p>Create an Epic to group related Stories, Tasks, and Bugs under your Milestones and Goals.</p>
              <button class="btn btn-primary btn-sm" (click)="openCreateTaskForMilestone('', 'epic')">
                <i class="fi fi-rr-plus"></i> Create First Epic
              </button>
            </div>
          } @else {
            <div class="epics-list">
              @for (epic of projectEpics(); track epic.id) {
                @let children = getChildTasks(epic.id);
                @let epicSubProg = getEpicSubtaskProgress(epic);
                @let ms = getMilestoneById(epic.milestone_id);
                @let goal = ms ? getGoalById(ms.goal_id) : undefined;
                <div class="epic-card paper-panel">
                  <div class="card-top-row">
                    <div class="card-title-group" style="cursor: pointer;" (click)="selectedTask.set(epic)">
                      <span class="task-type-tag type-epic">EPIC</span>
                      <span class="task-key-tag">{{ getTaskKeyStr(epic) }}</span>
                      <h3 class="card-title">{{ epic.title }}</h3>
                    </div>
                    <div class="card-actions">
                      @if (goal) {
                        <span class="goal-chip" [style.border-color]="goal.color">
                          <i class="fi fi-rr-bullseye"></i> {{ goal.title }}
                        </span>
                      }
                      @if (ms) {
                        <span class="goal-chip" [style.border-color]="ms.color">
                          <i class="fi fi-rr-flag"></i> {{ ms.title }}
                        </span>
                      }
                      <span class="badge-mono">{{ epic.status }}</span>
                      @if (epicSubProg.total > 0) {
                        <span class="badge-mono text-cyan">{{ epicSubProg.completed }}/{{ epicSubProg.total }} subtasks completed ({{ epicSubProg.percent }}%)</span>
                      } @else {
                        <span class="badge-mono text-cyan">{{ epicSubProg.percent }}%</span>
                      }
                    </div>
                  </div>

                  <div class="progress-track" style="margin: 10px 0 12px;">
                    <div class="progress-fill" [style.width.%]="epicSubProg.percent" style="background: var(--accent-cyan, #06b6d4);"></div>
                  </div>

                  @if (children.length === 0) {
                    <div class="linked-empty">No child stories or subtasks linked to this epic yet.</div>
                  } @else {
                    <div class="ms-tasks-list">
                      @for (child of children; track child.id) {
                        @let grandChildren = getChildTasks(child.id);
                        @let childSubProg = getSubtaskProgress(child.id);
                        <div class="ms-task-row" (click)="selectedTask.set(child)">
                          <span class="tree-branch">├──</span>
                          <span class="task-type-tag" [ngClass]="'type-' + child.type">{{ child.type.toUpperCase() }}</span>
                          <span class="task-key-tag">{{ getTaskKeyStr(child) }}</span>
                          <span class="ms-task-title" [class.completed-text]="child.completed">{{ child.title }}</span>
                          @if (childSubProg.total > 0) {
                            <span class="badge-mono text-cyan">{{ childSubProg.completed }}/{{ childSubProg.total }} subtasks</span>
                          }
                          <span class="badge-mono">{{ child.status }}</span>
                        </div>
                        @if (grandChildren.length > 0) {
                          <div class="subtask-indent-list">
                            @for (sub of grandChildren; track sub.id) {
                              <div class="ms-task-row subtask-leaf-row" (click)="selectedTask.set(sub)">
                                <span class="tree-branch">└──</span>
                                <span class="task-type-tag" [ngClass]="'type-' + sub.type">{{ sub.type.toUpperCase() }}</span>
                                <span class="task-key-tag">{{ getTaskKeyStr(sub) }}</span>
                                <span class="ms-task-title" [class.completed-text]="sub.completed">{{ sub.title }}</span>
                                <span class="badge-mono">{{ sub.status }}</span>
                              </div>
                            }
                          </div>
                        }
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- ==================== TAB 5: SPRINTS / ITERATIONS ==================== -->
      @if (activeTab() === 'sprints') {
        <div class="planning-section">
          @if (projectSprints().length === 0) {
            <div class="empty-state paper-panel">
              <i class="fi fi-rr-refresh empty-icon text-cyan"></i>
              <h3>No Sprints / Iterations Yet</h3>
              <p>Create time-boxed sprints with goals, move tasks from your backlog, track progress, and carry unfinished work forward.</p>
              <button class="btn btn-primary btn-sm" (click)="openSprintModal()">
                <i class="fi fi-rr-plus"></i> Create First Sprint
              </button>
            </div>
          } @else {
            <!-- Active & Planned Sprints -->
            <div class="milestones-list">
              @for (sprint of openSprints(); track sprint.id) {
                @let sp = getSprintProgress(sprint.id);
                @let sprintTasks = getTasksForSprint(sprint.id);
                <div class="milestone-card paper-panel" [style.border-left-color]="sprint.status === 'active' ? '#10b981' : '#06b6d4'">
                  <div class="card-top-row">
                    <div class="card-title-group">
                      <span class="color-dot" [style.background]="sprint.status === 'active' ? '#10b981' : '#06b6d4'"></span>
                      <h3 class="card-title">{{ sprint.name }}</h3>
                      <span class="status-pill" [ngClass]="'status-' + sprint.status">{{ sprint.status }}</span>
                    </div>
                    <div class="card-actions">
                      @if (sprint.status === 'planned') {
                        <button class="btn btn-primary btn-xs" (click)="startSprint(sprint)">
                          <i class="fi fi-rr-play"></i> Start Sprint
                        </button>
                      } @else if (sprint.status === 'active') {
                        <button class="btn btn-secondary btn-xs" (click)="openEndSprintModal(sprint)">
                          <i class="fi fi-rr-check-circle"></i> End Sprint
                        </button>
                      }
                      <button class="btn btn-ghost btn-xs" (click)="openSprintModal(sprint)" title="Edit Sprint">
                        <i class="fi fi-rr-edit"></i>
                      </button>
                      <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteSprint(sprint)" title="Delete Sprint">
                        <i class="fi fi-rr-trash"></i>
                      </button>
                    </div>
                  </div>

                  @if (sprint.goal) {
                    <p class="card-desc"><strong>Goal:</strong> {{ sprint.goal }}</p>
                  }

                  <div class="card-meta-row">
                    @if (sprint.start_date || sprint.end_date) {
                      <span class="meta-chip"><i class="fi fi-rr-calendar"></i> {{ sprint.start_date || 'Start TBD' }} &rarr; {{ sprint.end_date || 'End TBD' }}</span>
                    }
                    <span class="meta-chip"><i class="fi fi-rr-list-check"></i> {{ sp.total }} tasks &mdash; {{ sp.completed }} completed &mdash; {{ sp.remaining }} remaining ({{ sp.percent }}%)</span>
                  </div>

                  <div class="progress-track" style="margin-bottom: 12px;">
                    <div class="progress-fill" [style.width.%]="sp.percent" [style.background]="sprint.status === 'active' ? '#10b981' : '#06b6d4'"></div>
                  </div>

                  <!-- Move Backlog Task into Sprint -->
                  @if (unassignedBacklogOptions().length > 0) {
                    <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px; flex-wrap: wrap;">
                      <div style="flex: 1; min-width: 200px;">
                        <app-select
                          [options]="unassignedBacklogOptions()"
                          [value]="sprintTaskPicker()[sprint.id] || ''"
                          (valueChange)="setSprintTaskPicker(sprint.id, $event)"
                          placeholder="Move task from backlog into this sprint..."
                          [compact]="true"
                        ></app-select>
                      </div>
                      <button class="btn btn-secondary btn-xs" (click)="addPickedTaskToSprint(sprint.id)" [disabled]="!sprintTaskPicker()[sprint.id]">
                        <i class="fi fi-rr-plus"></i> Add to Sprint
                      </button>
                    </div>
                  }

                  <!-- Sprint Backlog -->
                  @if (sprintTasks.length === 0) {
                    <div class="linked-empty">Sprint backlog is empty. Move tasks from the backlog above to plan this iteration.</div>
                  } @else {
                    <div class="ms-tasks-list">
                      @for (t of sprintTasks; track t.id) {
                        <div class="ms-task-row" (click)="selectedTask.set(t)">
                          <span class="task-type-tag" [ngClass]="'type-' + t.type">{{ t.type.toUpperCase() }}</span>
                          <span class="task-key-tag">{{ getTaskKeyStr(t) }}</span>
                          <span class="ms-task-title" [class.completed-text]="t.completed">{{ t.title }}</span>
                          <span class="badge-mono">{{ t.status }}</span>
                          <button class="btn btn-ghost btn-xs text-muted" (click)="removeTaskFromSprint(t.id, $event)" title="Move back to Backlog">
                            <i class="fi fi-rr-cross-small"></i>
                          </button>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Sprint History (Completed Sprints) -->
            @if (completedSprints().length > 0) {
              <div style="margin-top: 20px;">
                <h3 class="section-subtitle" style="margin-bottom: 10px;">Sprint History</h3>
                <div class="milestones-list">
                  @for (sprint of completedSprints(); track sprint.id) {
                    @let sp = getSprintProgress(sprint.id);
                    <div class="milestone-card paper-panel" style="border-left-color: #64748b; opacity: 0.9;">
                      <div class="card-top-row">
                        <div class="card-title-group">
                          <h3 class="card-title">{{ sprint.name }}</h3>
                          <span class="status-pill status-completed">completed</span>
                        </div>
                        <div class="card-actions">
                          <span class="badge-mono text-cyan">{{ sp.completed }}/{{ sp.total }} completed ({{ sp.percent }}%)</span>
                          <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteSprint(sprint)" title="Delete Sprint">
                            <i class="fi fi-rr-trash"></i>
                          </button>
                        </div>
                      </div>
                      @if (sprint.goal) {
                        <p class="card-desc"><strong>Goal:</strong> {{ sprint.goal }}</p>
                      }
                      <div class="card-meta-row">
                        @if (sprint.start_date || sprint.end_date) {
                          <span class="meta-chip"><i class="fi fi-rr-calendar"></i> {{ sprint.start_date || '—' }} &rarr; {{ sprint.end_date || '—' }}</span>
                        }
                        <span class="meta-chip"><i class="fi fi-rr-checkbox"></i> {{ sp.total }} tasks &mdash; {{ sp.completed }} completed &mdash; {{ sp.remaining }} remaining</span>
                      </div>
                    </div>
                  }
                </div>
              </div>
            }
          }
        </div>
      }

      <!-- ==================== SPRINT MODAL ==================== -->
      @if (sprintModalOpen()) {
        <div class="modal-backdrop" (click)="closeSprintModal()">
          <div class="modal-dialog paper-panel font-mono" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h3>{{ editingSprint() ? 'Edit Sprint' : 'Create Sprint' }}</h3>
              <button class="btn btn-ghost btn-xs" (click)="closeSprintModal()"><i class="fi fi-rr-cross"></i></button>
            </div>
            <form (ngSubmit)="saveSprint()" class="modal-body">
              <div class="form-group">
                <label class="form-label">SPRINT NAME *</label>
                <input type="text" class="form-input" [(ngModel)]="sprintForm.name" name="sprintName" placeholder="e.g. Sprint 12" required />
              </div>
              <div class="form-group">
                <label class="form-label">SPRINT GOAL</label>
                <textarea class="form-input" rows="2" [(ngModel)]="sprintForm.goal" name="sprintGoal" placeholder="What outcome should the team deliver this sprint?"></textarea>
              </div>
              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">START DATE</label>
                  <app-date-picker [value]="sprintForm.start_date" (valueChange)="sprintForm.start_date = $event" placeholder="Start date..."></app-date-picker>
                </div>
                <div class="form-group half">
                  <label class="form-label">END DATE</label>
                  <app-date-picker [value]="sprintForm.end_date" (valueChange)="sprintForm.end_date = $event" placeholder="End date..."></app-date-picker>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-ghost btn-sm" (click)="closeSprintModal()">Cancel</button>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="!sprintForm.name.trim()">
                  {{ editingSprint() ? 'Save Changes' : 'Create Sprint' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- ==================== END SPRINT & CARRY OVER MODAL ==================== -->
      @if (endingSprint(); as spToEnd) {
        @let spProg = getSprintProgress(spToEnd.id);
        <div class="modal-backdrop" (click)="endingSprint.set(null)">
          <div class="modal-dialog paper-panel font-mono" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h3>End {{ spToEnd.name }}</h3>
              <button class="btn btn-ghost btn-xs" (click)="endingSprint.set(null)"><i class="fi fi-rr-cross"></i></button>
            </div>
            <div class="modal-body">
              <p class="card-desc">
                <strong>{{ spProg.completed }}</strong> of <strong>{{ spProg.total }}</strong> tasks completed.
                @if (spProg.remaining > 0) {
                  <span><strong>{{ spProg.remaining }}</strong> unfinished task(s) will be carried over.</span>
                } @else {
                  <span>All tasks in this sprint are complete!</span>
                }
              </p>
              @if (spProg.remaining > 0) {
                <div class="form-group">
                  <label class="form-label">CARRY UNFINISHED TASKS TO</label>
                  <app-select [options]="carryOverSprintOptions()" [(value)]="carryOverTargetSprintId" placeholder="Move to Backlog"></app-select>
                </div>
              }
              <div class="modal-footer">
                <button type="button" class="btn btn-ghost btn-sm" (click)="endingSprint.set(null)">Cancel</button>
                <button type="button" class="btn btn-primary btn-sm" (click)="confirmEndSprint()">
                  <i class="fi fi-rr-check-circle"></i> Complete Sprint
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ==================== TAB 6: RELEASES / VERSIONS ==================== -->
      @if (activeTab() === 'releases') {
        <div class="planning-section">
          <div class="epics-toolbar paper-panel">
            <div>
              <h3 class="section-subtitle">Releases &amp; Version Management</h3>
              <span class="text-muted">Plan versions, assign issues, track readiness, and generate release notes.</span>
            </div>
            <button class="btn btn-primary btn-sm" (click)="openReleaseModal()">
              <i class="fi fi-rr-plus"></i> Create Release
            </button>
          </div>

          @if (projectReleases().length === 0) {
            <div class="empty-state paper-panel">
              <i class="fi fi-rr-tags empty-icon text-cyan"></i>
              <h3>No Releases Yet</h3>
              <p>Create a release (e.g. Release v1.2.0), assign issues, track progress, and publish release notes.</p>
              <button class="btn btn-primary btn-sm" (click)="openReleaseModal()">
                <i class="fi fi-rr-plus"></i> Create First Release
              </button>
            </div>
          } @else {
            <!-- Active & Planned Releases -->
            <div class="milestones-list">
              @for (rel of openReleases(); track rel.id) {
                @let rp = getReleaseProgress(rel.id);
                @let relTasks = getTasksForRelease(rel.id);
                <div class="milestone-card paper-panel" style="border-left-color: #06b6d4;">
                  <div class="card-top-row">
                    <div class="card-title-group">
                      <span class="color-dot" style="background: #06b6d4;"></span>
                      <h3 class="card-title">{{ rel.name }}</h3>
                      <span class="status-pill" [ngClass]="'status-' + rel.status">{{ formatStatus(rel.status) }}</span>
                    </div>
                    <div class="card-actions">
                      <button class="btn btn-secondary btn-xs" (click)="autoGenerateNotes(rel)" title="Generate release notes from assigned issues">
                        <i class="fi fi-rr-document"></i> Generate Notes
                      </button>
                      <button class="btn btn-primary btn-xs" (click)="publishRelease(rel)">
                        <i class="fi fi-rr-rocket"></i> Publish Release
                      </button>
                      <button class="btn btn-ghost btn-xs" (click)="openReleaseModal(rel)" title="Edit Release">
                        <i class="fi fi-rr-edit"></i>
                      </button>
                      <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteRelease(rel)" title="Delete Release">
                        <i class="fi fi-rr-trash"></i>
                      </button>
                    </div>
                  </div>

                  <div class="card-meta-row">
                    @if (rel.target_date) {
                      <span class="meta-chip"><i class="fi fi-rr-calendar"></i> Target: {{ rel.target_date }}</span>
                    }
                    <span class="meta-chip"><i class="fi fi-rr-checkbox"></i> {{ rp.completed }}/{{ rp.total }} issues completed ({{ rp.percent }}%)</span>
                  </div>

                  <div class="progress-track" style="margin-bottom: 10px;">
                    <div class="progress-fill" [style.width.%]="rp.percent" style="background: #06b6d4;"></div>
                  </div>

                  <!-- Assign Task to Release -->
                  @if (unassignedReleaseTaskOptions().length > 0) {
                    <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px; flex-wrap: wrap;">
                      <div style="flex: 1; min-width: 200px;">
                        <app-select
                          [options]="unassignedReleaseTaskOptions()"
                          [value]="releaseTaskPicker()[rel.id] || ''"
                          (valueChange)="setReleaseTaskPicker(rel.id, $event)"
                          placeholder="Assign task to this release..."
                          [compact]="true"
                        ></app-select>
                      </div>
                      <button class="btn btn-secondary btn-xs" (click)="addPickedTaskToRelease(rel.id)" [disabled]="!releaseTaskPicker()[rel.id]">
                        <i class="fi fi-rr-plus"></i> Assign Issue
                      </button>
                    </div>
                  }

                  @if (relTasks.length > 0) {
                    <div class="ms-tasks-list">
                      @for (t of relTasks; track t.id) {
                        <div class="ms-task-row" (click)="selectedTask.set(t)">
                          <span class="task-type-tag" [ngClass]="'type-' + t.type">{{ t.type.toUpperCase() }}</span>
                          <span class="task-key-tag">{{ getTaskKeyStr(t) }}</span>
                          <span class="ms-task-title" [class.completed-text]="t.completed">{{ t.title }}</span>
                          <span class="badge-mono">{{ t.status }}</span>
                          <button class="btn btn-ghost btn-xs text-muted" (click)="removeTaskFromRelease(t.id, $event)" title="Unassign from release">
                            <i class="fi fi-rr-cross-small"></i>
                          </button>
                        </div>
                      }
                    </div>
                  } @else {
                    <div class="linked-empty">No issues assigned to this release yet.</div>
                  }

                  @if (rel.release_notes) {
                    <div style="margin-top: 10px; padding: 10px; border-radius: 6px; background: var(--bg-secondary, rgba(148, 163, 184, 0.08)); font-size: 0.74rem; white-space: pre-wrap;">{{ rel.release_notes }}</div>
                  }
                </div>
              }
            </div>

            <!-- Release History -->
            @if (publishedReleases().length > 0) {
              <div style="margin-top: 20px;">
                <h3 class="section-subtitle" style="margin-bottom: 10px;">Release History</h3>
                <div class="milestones-list">
                  @for (rel of publishedReleases(); track rel.id) {
                    @let rp = getReleaseProgress(rel.id);
                    <div class="milestone-card paper-panel" style="border-left-color: #10b981;">
                      <div class="card-top-row">
                        <div class="card-title-group">
                          <h3 class="card-title">{{ rel.name }}</h3>
                          <span class="status-pill status-completed">{{ rel.status }}</span>
                        </div>
                        <div class="card-actions">
                          <span class="badge-mono text-emerald">{{ rp.completed }}/{{ rp.total }} issues</span>
                          <button class="btn btn-ghost btn-xs" (click)="openReleaseModal(rel)" title="View / Edit Release Notes">
                            <i class="fi fi-rr-edit"></i>
                          </button>
                          <button class="btn btn-ghost btn-xs text-rose" (click)="confirmDeleteRelease(rel)" title="Delete Release">
                            <i class="fi fi-rr-trash"></i>
                          </button>
                        </div>
                      </div>
                      <div class="card-meta-row">
                        @if (rel.released_at) {
                          <span class="meta-chip"><i class="fi fi-rr-calendar"></i> Released: {{ rel.released_at.slice(0, 10) }}</span>
                        } @else if (rel.target_date) {
                          <span class="meta-chip"><i class="fi fi-rr-calendar"></i> Target: {{ rel.target_date }}</span>
                        }
                      </div>
                      @if (rel.release_notes) {
                        <div style="margin-top: 8px; padding: 10px; border-radius: 6px; background: var(--bg-secondary, rgba(148, 163, 184, 0.08)); font-size: 0.74rem; white-space: pre-wrap;">{{ rel.release_notes }}</div>
                      }
                    </div>
                  }
                </div>
              </div>
            }
          }
        </div>
      }

      <!-- ==================== RELEASE MODAL ==================== -->
      @if (releaseModalOpen()) {
        <div class="modal-backdrop" (click)="closeReleaseModal()">
          <div class="modal-dialog paper-panel font-mono" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h3>{{ editingRelease() ? 'Edit Release' : 'Create Release' }}</h3>
              <button class="btn btn-ghost btn-xs" (click)="closeReleaseModal()"><i class="fi fi-rr-cross"></i></button>
            </div>
            <form (ngSubmit)="saveRelease()" class="modal-body">
              <div class="form-group">
                <label class="form-label">RELEASE / VERSION NAME *</label>
                <input type="text" class="form-input" [(ngModel)]="releaseForm.name" name="relName" placeholder="e.g. Release v1.2.0" required />
              </div>
              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">STATUS</label>
                  <app-select [options]="releaseStatusOptions" [(value)]="releaseForm.status" placeholder="Select status..."></app-select>
                </div>
                <div class="form-group half">
                  <label class="form-label">TARGET DATE</label>
                  <app-date-picker [value]="releaseForm.target_date" (valueChange)="releaseForm.target_date = $event" placeholder="Target date..."></app-date-picker>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">RELEASE NOTES</label>
                <textarea class="form-input" rows="5" [(ngModel)]="releaseForm.release_notes" name="relNotes" placeholder="Changelog, highlights, breaking changes..."></textarea>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-ghost btn-sm" (click)="closeReleaseModal()">Cancel</button>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="!releaseForm.name.trim()">
                  {{ editingRelease() ? 'Save Changes' : 'Create Release' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- ==================== GOAL MODAL ==================== -->
      @if (goalModalOpen()) {
        <div class="modal-backdrop" (click)="closeGoalModal()">
          <div class="modal-dialog paper-panel font-mono" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h3>{{ editingGoal() ? 'Edit Project Goal' : 'Create Project Goal' }}</h3>
              <button class="btn btn-ghost btn-xs" (click)="closeGoalModal()"><i class="fi fi-rr-cross"></i></button>
            </div>
            <form (ngSubmit)="saveGoal()" class="modal-body">
              <div class="form-group">
                <label class="form-label">GOAL TITLE *</label>
                <input type="text" class="form-input" [(ngModel)]="goalForm.title" name="goalTitle" placeholder="e.g. Reach 1,000 Weekly Active Developers" required />
              </div>

              <div class="form-group">
                <label class="form-label">DESCRIPTION / OUTCOME</label>
                <textarea class="form-input" rows="3" [(ngModel)]="goalForm.description" name="goalDesc" placeholder="Key results, success criteria, or strategic context..."></textarea>
              </div>

              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">STATUS</label>
                  <app-select [options]="goalStatusOptions" [(value)]="goalForm.status" placeholder="Select status..."></app-select>
                </div>
                <div class="form-group half">
                  <label class="form-label">TARGET DATE</label>
                  <app-date-picker [value]="goalForm.target_date" (valueChange)="goalForm.target_date = $event" placeholder="Select target date..."></app-date-picker>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">ACCENT COLOR</label>
                <app-color-picker [color]="goalForm.color" (colorChange)="goalForm.color = $event"></app-color-picker>
              </div>

              <div class="modal-footer">
                <button type="button" class="btn btn-ghost btn-sm" (click)="closeGoalModal()">Cancel</button>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="!goalForm.title.trim()">
                  {{ editingGoal() ? 'Save Changes' : 'Create Goal' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- ==================== MILESTONE MODAL ==================== -->
      @if (milestoneModalOpen()) {
        <div class="modal-backdrop" (click)="closeMilestoneModal()">
          <div class="modal-dialog paper-panel font-mono" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h3>{{ editingMilestone() ? 'Edit Milestone' : 'Create Milestone' }}</h3>
              <button class="btn btn-ghost btn-xs" (click)="closeMilestoneModal()"><i class="fi fi-rr-cross"></i></button>
            </div>
            <form (ngSubmit)="saveMilestone()" class="modal-body">
              <div class="form-group">
                <label class="form-label">MILESTONE TITLE *</label>
                <input type="text" class="form-input" [(ngModel)]="milestoneForm.title" name="msTitle" placeholder="e.g. v1.4 Public Beta Release" required />
              </div>

              <div class="form-group">
                <label class="form-label">DESCRIPTION</label>
                <textarea class="form-input" rows="2" [(ngModel)]="milestoneForm.description" name="msDesc" placeholder="Deliverables and scope for this milestone..."></textarea>
              </div>

              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">LINKED GOAL</label>
                  <app-select [options]="goalSelectOptions()" [(value)]="milestoneForm.goal_id" placeholder="Optional goal..."></app-select>
                </div>
                <div class="form-group half">
                  <label class="form-label">STATUS</label>
                  <app-select [options]="milestoneStatusOptions" [(value)]="milestoneForm.status" placeholder="Select status..."></app-select>
                </div>
              </div>

              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">START DATE</label>
                  <app-date-picker [value]="milestoneForm.start_date" (valueChange)="milestoneForm.start_date = $event" placeholder="Start date..."></app-date-picker>
                </div>
                <div class="form-group half">
                  <label class="form-label">TARGET DATE</label>
                  <app-date-picker [value]="milestoneForm.target_date" (valueChange)="milestoneForm.target_date = $event" placeholder="Target date..."></app-date-picker>
                </div>
              </div>

              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">OWNER</label>
                  <app-select [options]="ownerOptions()" [(value)]="milestoneForm.owner" placeholder="Select owner..."></app-select>
                </div>
                <div class="form-group half">
                  <label class="form-label">ACCENT COLOR</label>
                  <app-color-picker [color]="milestoneForm.color" (colorChange)="milestoneForm.color = $event"></app-color-picker>
                </div>
              </div>

              <div class="modal-footer">
                <button type="button" class="btn btn-ghost btn-sm" (click)="closeMilestoneModal()">Cancel</button>
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="!milestoneForm.title.trim()">
                  {{ editingMilestone() ? 'Save Changes' : 'Create Milestone' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- Create Task / Epic Modal for Milestone -->
      @if (createTaskModalOpen()) {
        <app-task-modal
          [defaultProjectId]="activeProjectId()"
          [defaultMilestoneId]="createTaskMilestoneId()"
          [defaultType]="createTaskDefaultType()"
          (close)="createTaskModalOpen.set(false)"
        ></app-task-modal>
      }

      <!-- Task Detail Modal -->
      @if (selectedTask(); as task) {
        <app-task-detail-modal
          [task]="task"
          (close)="selectedTask.set(null)"
          (selectTask)="selectedTask.set($event)"
        ></app-task-detail-modal>
      }

      <!-- Delete Confirmation Modal -->
      @if (pendingDelete(); as del) {
        <app-confirm-modal
          [isOpen]="true"
          [title]="del.type === 'goal' ? 'Delete Goal' : del.type === 'milestone' ? 'Delete Milestone' : del.type === 'sprint' ? 'Delete Sprint' : 'Delete Release'"
          [message]="'Are you sure you want to delete &quot;' + del.title + '&quot;? Linked items will be unlinked but not deleted.'"
          confirmText="Delete"
          type="danger"
          (confirm)="executeDelete()"
          (cancel)="pendingDelete.set(null)"
        ></app-confirm-modal>
      }
    </div>
  `,
  styles: [`
    .planning-workspace {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-bottom: 32px;
    }

    .view-header-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      gap: 12px;
      flex-wrap: wrap;
    }

    .view-header-left, .view-header-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .view-header-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
    }

    .planning-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }

    .kpi-card {
      padding: 14px 16px;
      cursor: pointer;
      transition: transform 0.12s ease, border-color 0.12s ease;
    }

    .kpi-card:hover {
      transform: translateY(-1px);
      border-color: var(--accent-cyan, #06b6d4);
    }

    .kpi-label {
      font-size: 0.7rem;
      letter-spacing: 0.08em;
      color: var(--text-muted);
      margin-bottom: 4px;
    }

    .kpi-value {
      font-size: 1.5rem;
      font-weight: 700;
      line-height: 1.2;
    }

    .kpi-sub {
      font-size: 0.72rem;
      color: var(--text-muted);
      margin-top: 4px;
    }

    .kpi-progress-track, .progress-track {
      height: 6px;
      border-radius: 999px;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.2));
      overflow: hidden;
      margin-top: 8px;
    }

    .kpi-progress-fill, .progress-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent-cyan, #06b6d4);
      transition: width 0.25s ease;
    }

    .planning-tabs {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      flex-wrap: wrap;
    }

    .planning-tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-secondary);
      font-family: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }

    .planning-tab-btn:hover {
      background: var(--bg-hover, rgba(148, 163, 184, 0.1));
      color: var(--text-primary);
    }

    .planning-tab-btn.active {
      background: var(--bg-active, rgba(6, 182, 212, 0.14));
      border-color: var(--accent-cyan, #06b6d4);
      color: var(--accent-cyan, #06b6d4);
    }

    .tab-count {
      font-size: 0.7rem;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.18));
    }

    .tabs-flow-hint {
      margin-left: auto;
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    .goals-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 14px;
    }

    .goal-card, .milestone-card, .epic-card {
      padding: 16px;
      border-left: 4px solid var(--accent-cyan, #06b6d4);
    }

    .epic-card {
      border-left-color: #f59e0b;
    }

    .card-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .card-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .card-title {
      margin: 0;
      font-size: 0.95rem;
      font-weight: 700;
    }

    .card-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .card-desc {
      margin: 8px 0;
      font-size: 0.78rem;
      color: var(--text-secondary);
      line-height: 1.45;
    }

    .card-meta-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin: 8px 0;
      font-size: 0.72rem;
      color: var(--text-muted);
    }

    .meta-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .color-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .color-dot-sm {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .status-pill {
      font-size: 0.68rem;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.2));
    }

    .status-achieved, .status-completed {
      background: rgba(16, 185, 129, 0.18);
      color: #10b981;
    }

    .status-in_progress, .status-active {
      background: rgba(6, 182, 212, 0.18);
      color: #06b6d4;
    }

    .status-at_risk, .status-delayed {
      background: rgba(244, 63, 94, 0.18);
      color: #f43f5e;
    }

    .goal-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.7rem;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border-color);
      color: var(--text-secondary);
    }

    .progress-block {
      margin: 10px 0;
    }

    .progress-header {
      display: flex;
      justify-content: space-between;
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    .progress-pct {
      font-weight: 700;
      color: var(--text-primary);
    }

    .linked-list {
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px dashed var(--border-color);
    }

    .linked-list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.7rem;
      color: var(--text-muted);
      margin-bottom: 6px;
    }

    .linked-empty {
      font-size: 0.74rem;
      color: var(--text-muted);
      font-style: italic;
      padding: 6px 0;
    }

    .linked-item, .ms-task-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 6px;
      font-size: 0.76rem;
      cursor: pointer;
    }

    .linked-item:hover, .ms-task-row:hover {
      background: var(--bg-hover, rgba(148, 163, 184, 0.1));
    }

    .linked-item-title, .ms-task-title {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .completed-text {
      text-decoration: line-through;
      opacity: 0.65;
    }

    .linked-item-date {
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    .milestones-list, .epics-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .ms-tasks-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      border-top: 1px dashed var(--border-color);
      padding-top: 8px;
    }

    .tree-branch {
      color: var(--text-muted);
      font-size: 0.72rem;
      user-select: none;
      flex-shrink: 0;
    }

    .subtask-indent-list {
      padding-left: 24px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      border-left: 1px dashed var(--border-color);
      margin-left: 10px;
    }

    .subtask-leaf-row {
      padding-top: 4px;
      padding-bottom: 4px;
    }

    .task-type-tag {
      font-size: 0.65rem;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
      background: rgba(6, 182, 212, 0.16);
      color: #06b6d4;
    }

    .task-type-tag.type-epic {
      background: rgba(245, 158, 11, 0.18);
      color: #f59e0b;
    }

    .task-type-tag.type-bug {
      background: rgba(244, 63, 94, 0.18);
      color: #f43f5e;
    }

    .task-key-tag {
      font-size: 0.72rem;
      color: var(--text-muted);
      font-weight: 600;
    }

    .epics-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .epics-toolbar-actions {
      display: flex;
      gap: 8px;
    }

    .section-subtitle {
      margin: 0;
      font-size: 0.9rem;
      font-weight: 700;
    }

    /* Roadmap Timeline */
    .roadmap-panel {
      padding: 16px;
    }

    .roadmap-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
      flex-wrap: wrap;
    }

    .roadmap-toolbar-left, .roadmap-toolbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .roadmap-scroll {
      overflow-x: auto;
    }

    .roadmap-grid-header, .roadmap-row {
      display: grid;
      grid-template-columns: 310px 1fr;
      min-width: 780px;
      border-bottom: 1px solid var(--border-color);
    }

    .roadmap-segmented {
      display: inline-flex;
      border: 1px solid var(--border-color);
      border-radius: 6px;
      overflow: hidden;
    }

    .seg-btn {
      padding: 4px 10px;
      font-family: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      background: transparent;
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .seg-btn.active {
      background: var(--bg-active, rgba(6, 182, 212, 0.16));
      color: var(--accent-cyan, #06b6d4);
    }

    .task-type-tag.type-milestone {
      background: rgba(139, 92, 246, 0.18);
      color: #8b5cf6;
    }

    .roadmap-item-title-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 150px;
    }

    .quarter-groups {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .quarter-block {
      border: 1px solid var(--border-color);
      border-radius: 8px;
      overflow: hidden;
    }

    .quarter-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: var(--bg-secondary, rgba(148, 163, 184, 0.08));
      border-bottom: 1px solid var(--border-color);
    }

    .quarter-title {
      font-size: 0.85rem;
      font-weight: 700;
      letter-spacing: 0.04em;
    }

    .quarter-rows {
      display: flex;
      flex-direction: column;
    }

    .quarter-row {
      display: grid;
      grid-template-columns: 1.4fr 1fr 220px;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      border-bottom: 1px dashed var(--border-color);
      cursor: pointer;
      font-size: 0.78rem;
    }

    .quarter-row:last-child {
      border-bottom: none;
    }

    .quarter-row:hover {
      background: var(--bg-hover, rgba(148, 163, 184, 0.08));
    }

    .quarter-row-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .quarter-row-title {
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .quarter-row-meta {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 0.72rem;
      color: var(--text-muted);
      flex-wrap: wrap;
    }

    .quarter-row-progress {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .quarter-progress-bar {
      flex: 1;
      height: 10px;
      border-radius: 4px;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.2));
      overflow: hidden;
    }

    .quarter-progress-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.25s ease;
    }

    .quarter-progress-pct {
      width: 38px;
      text-align: right;
      font-weight: 700;
      font-size: 0.76rem;
    }

    @media (max-width: 900px) {
      .quarter-row {
        grid-template-columns: 1fr;
        gap: 6px;
      }
    }

    .roadmap-grid-header {
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--text-muted);
      padding-bottom: 8px;
    }

    .roadmap-label-col {
      padding: 10px 12px 10px 4px;
      cursor: pointer;
    }

    .roadmap-ms-name {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.8rem;
      font-weight: 700;
    }

    .roadmap-ms-meta {
      font-size: 0.68rem;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .roadmap-timeline-col {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      position: relative;
    }

    .roadmap-month-cell {
      text-align: center;
      padding: 4px;
      border-left: 1px dashed var(--border-color);
    }

    .roadmap-track-area {
      display: block;
      position: relative;
      min-height: 52px;
    }

    .roadmap-gridlines {
      position: absolute;
      inset: 0;
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      pointer-events: none;
    }

    .roadmap-gridline {
      border-left: 1px dashed var(--border-color);
    }

    .roadmap-today-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: #f43f5e;
      z-index: 2;
      pointer-events: none;
    }

    .roadmap-bar {
      position: absolute;
      top: 11px;
      height: 28px;
      border-radius: 6px;
      border: 1.5px solid var(--accent-cyan, #06b6d4);
      background: var(--bg-secondary, rgba(15, 23, 42, 0.5));
      overflow: hidden;
      display: flex;
      align-items: center;
      padding: 0 8px;
      cursor: pointer;
      z-index: 3;
      min-width: 48px;
    }

    .roadmap-bar-fill {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      opacity: 0.25;
      pointer-events: none;
    }

    .roadmap-bar-label {
      position: relative;
      z-index: 1;
      font-size: 0.7rem;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .roadmap-unscheduled {
      position: absolute;
      inset: 10px 12px;
      border: 1px dashed var(--border-color);
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.72rem;
      color: var(--text-muted);
      cursor: pointer;
    }

    .empty-state {
      text-align: center;
      padding: 40px 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .empty-state-inline {
      text-align: center;
      padding: 28px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      color: var(--text-muted);
    }

    .empty-icon {
      font-size: 2rem;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1800;
      padding: 16px;
    }

    .modal-dialog {
      width: 100%;
      max-width: 540px;
      max-height: 90vh;
      overflow-y: auto;
      padding: 18px 20px;
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }

    .modal-header h3 {
      margin: 0;
      font-size: 0.95rem;
    }

    .modal-body {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 0.72rem;
      font-weight: 700;
      color: var(--text-muted);
    }

    .form-row {
      display: flex;
      gap: 12px;
    }

    .form-group.half {
      flex: 1;
    }

    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 8px;
    }

    @media (max-width: 900px) {
      .planning-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .goals-grid {
        grid-template-columns: 1fr;
      }
      .form-row {
        flex-direction: column;
      }
    }
  `]
})
export class PlanningComponent {
  activeTab = signal<PlanningTab>('goals');
  roadmapOffsetMonths = signal<number>(0);
  roadmapViewMode = signal<RoadmapViewMode>('timeline');
  roadmapFilter = signal<RoadmapItemFilter>('all');

  // Modals
  goalModalOpen = signal<boolean>(false);
  editingGoal = signal<ProjectGoal | null>(null);
  milestoneModalOpen = signal<boolean>(false);
  editingMilestone = signal<ProjectMilestone | null>(null);
  createTaskModalOpen = signal<boolean>(false);
  createTaskMilestoneId = signal<string>('');
  createTaskDefaultType = signal<TaskType>('task');
  selectedTask = signal<Task | null>(null);
  pendingDelete = signal<{ type: 'goal' | 'milestone' | 'sprint' | 'release'; id: string; title: string } | null>(null);

  // Release modals & picker state
  releaseModalOpen = signal<boolean>(false);
  editingRelease = signal<ProjectRelease | null>(null);
  releaseTaskPicker = signal<Record<string, string>>({});
  releaseForm = {
    name: '',
    status: 'planned' as ReleaseStatus,
    target_date: '',
    release_notes: ''
  };
  readonly releaseStatusOptions: SelectOption[] = [
    { value: 'planned', label: 'Planned' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'released', label: 'Released' },
    { value: 'archived', label: 'Archived' }
  ];

  // Sprint modals & picker state
  sprintModalOpen = signal<boolean>(false);
  editingSprint = signal<ProjectSprint | null>(null);
  endingSprint = signal<ProjectSprint | null>(null);
  carryOverTargetSprintId = '';
  sprintTaskPicker = signal<Record<string, string>>({});
  goalObjectiveInputs = signal<Record<string, string>>({});

  setGoalObjectiveInput(goalId: string, val: string) {
    this.goalObjectiveInputs.update(m => ({ ...m, [goalId]: val }));
  }

  async addGoalObjective(goalId: string) {
    const text = (this.goalObjectiveInputs()[goalId] || '').trim();
    if (!text) return;
    await this.planningService.addGoalObjective(goalId, text);
    this.setGoalObjectiveInput(goalId, '');
  }

  async toggleGoalObjective(goalId: string, objectiveId: string) {
    await this.planningService.toggleGoalObjective(goalId, objectiveId);
  }

  async removeGoalObjective(goalId: string, objectiveId: string) {
    await this.planningService.removeGoalObjective(goalId, objectiveId);
  }

  sprintForm = {
    name: '',
    goal: '',
    start_date: '',
    end_date: ''
  };

  goalForm = {
    title: '',
    description: '',
    status: 'planned' as GoalStatus,
    color: '#06b6d4',
    target_date: ''
  };

  milestoneForm = {
    title: '',
    description: '',
    goal_id: '',
    owner: '',
    status: 'planned' as MilestoneStatus,
    color: '#8b5cf6',
    start_date: '',
    target_date: ''
  };

  ownerOptions = signal<SelectOption[]>([
    { value: '', label: 'Unassigned' }
  ]);

  readonly goalStatusOptions: SelectOption[] = [
    { value: 'planned', label: 'Planned' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'achieved', label: 'Achieved' },
    { value: 'at_risk', label: 'At Risk' },
    { value: 'cancelled', label: 'Cancelled' }
  ];

  readonly milestoneStatusOptions: SelectOption[] = [
    { value: 'planned', label: 'Planned' },
    { value: 'active', label: 'Active' },
    { value: 'completed', label: 'Completed' },
    { value: 'delayed', label: 'Delayed' }
  ];

  activeProject = computed(() => this.projectService.activeProject() || this.projectService.projects()[0] || null);
  activeProjectId = computed(() => this.activeProject()?.id || '');

  projectGoals = computed(() => this.planningService.getGoalsForProject(this.activeProjectId()));
  projectMilestones = computed(() => this.planningService.getMilestonesForProject(this.activeProjectId()));
  projectSprints = computed(() => this.planningService.getSprintsForProject(this.activeProjectId()));
  openSprints = computed(() =>
    this.projectSprints()
      .filter(s => s.status !== 'completed')
      .sort((a, b) => (a.status === 'active' ? -1 : b.status === 'active' ? 1 : 0))
  );
  completedSprints = computed(() => this.projectSprints().filter(s => s.status === 'completed'));
  projectReleases = computed(() => this.planningService.getReleasesForProject(this.activeProjectId()));
  openReleases = computed(() => this.projectReleases().filter(r => r.status !== 'released' && r.status !== 'archived'));
  publishedReleases = computed(() => this.projectReleases().filter(r => r.status === 'released' || r.status === 'archived'));
  unassignedReleaseTaskOptions = computed<SelectOption[]>(() =>
    this.projectTasks()
      .filter(t => !t.release_id)
      .map(t => ({
        value: t.id,
        label: `[${this.getTaskKeyStr(t)}] ${t.title}`
      }))
  );
  unassignedBacklogOptions = computed<SelectOption[]>(() =>
    this.projectTasks()
      .filter(t => !t.sprint_id && !t.completed && t.status.toLowerCase() !== 'done')
      .map(t => ({
        value: t.id,
        label: `[${this.getTaskKeyStr(t)}] ${t.title}`
      }))
  );
  carryOverSprintOptions = computed<SelectOption[]>(() => {
    const endingId = this.endingSprint()?.id;
    const planned = this.projectSprints().filter(s => s.status === 'planned' && s.id !== endingId);
    return [
      { value: '', label: 'Backlog (Unscheduled)' },
      ...planned.map(s => ({ value: s.id, label: s.name }))
    ];
  });
  projectTasks = computed(() => {
    const pid = this.activeProjectId();
    if (!pid) return [];
    return this.taskService.tasks().filter(t => t.project_id === pid);
  });
  projectEpics = computed(() => this.projectTasks().filter(t => t.type === 'epic'));

  achievedGoalsCount = computed(() => this.projectGoals().filter(g => g.status === 'achieved').length);
  activeMilestonesCount = computed(() => this.projectMilestones().filter(m => m.status === 'active').length);
  completedMilestonesCount = computed(() => this.projectMilestones().filter(m => m.status === 'completed').length);

  overallProgressPercent = computed(() => {
    const tasks = this.projectTasks();
    if (tasks.length === 0) return 0;
    const done = tasks.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
    return Math.round((done / tasks.length) * 100);
  });

  goalSelectOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None (Standalone Milestone)' },
    ...this.projectGoals().map(g => ({ value: g.id, label: g.title }))
  ]);

  roadmapMonths = computed<RoadmapMonth[]>(() => {
    const now = new Date();
    const baseYear = now.getFullYear();
    const baseMonth = now.getMonth() - 1 + this.roadmapOffsetMonths();
    const months: RoadmapMonth[] = [];
    for (let i = 0; i < 6; i++) {
      const start = new Date(baseYear, baseMonth + i, 1);
      const end = new Date(baseYear, baseMonth + i + 1, 0, 23, 59, 59, 999);
      const label = start.toLocaleString('en-US', { month: 'short', year: '2-digit' });
      months.push({
        label,
        year: start.getFullYear(),
        month: start.getMonth(),
        startMs: start.getTime(),
        endMs: end.getTime()
      });
    }
    return months;
  });

  roadmapRangeLabel = computed(() => {
    const m = this.roadmapMonths();
    return m.length > 0 ? `${m[0].label} — ${m[m.length - 1].label}` : '';
  });

  todayMarkerPercent = computed<number | null>(() => {
    const months = this.roadmapMonths();
    if (months.length === 0) return null;
    const rangeStart = months[0].startMs;
    const rangeEnd = months[months.length - 1].endMs;
    const nowMs = Date.now();
    if (nowMs < rangeStart || nowMs > rangeEnd) return null;
    return ((nowMs - rangeStart) / (rangeEnd - rangeStart)) * 100;
  });

  private getQuarterLabel(dateStr?: string): string {
    if (!dateStr) return 'Unscheduled';
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return 'Unscheduled';
    const q = Math.floor(d.getMonth() / 3) + 1;
    return `${d.getFullYear()} Q${q}`;
  }

  private getStatusClass(status: string, completed = false): string {
    const lower = (status || '').toLowerCase();
    if (completed || lower === 'done' || lower === 'completed' || lower === 'achieved') return 'status-completed';
    if (lower === 'active' || lower === 'in_progress' || lower === 'in progress') return 'status-active';
    if (lower === 'delayed' || lower === 'at_risk') return 'status-delayed';
    return 'status-planned';
  }

  roadmapEntries = computed<RoadmapEntry[]>(() => {
    const months = this.roadmapMonths();
    if (months.length === 0) return [];
    const rangeStart = months[0].startMs;
    const rangeEnd = months[months.length - 1].endMs;
    const totalSpan = Math.max(1, rangeEnd - rangeStart);

    const computeBarBounds = (startStr?: string, endStr?: string) => {
      const s = startStr || endStr;
      const e = endStr || startStr;
      if (!s || !e) return { hasDates: false, leftPercent: 0, widthPercent: 0 };
      const rawStart = new Date(s + 'T00:00:00').getTime();
      const rawEnd = new Date(e + 'T23:59:59').getTime();
      const clampedStart = Math.max(rangeStart, Math.min(rangeEnd, rawStart));
      const clampedEnd = Math.max(clampedStart, Math.min(rangeEnd, rawEnd));
      const left = Math.min(94, ((clampedStart - rangeStart) / totalSpan) * 100);
      const width = Math.min(100 - left, Math.max(6, ((clampedEnd - clampedStart) / totalSpan) * 100));
      return { hasDates: true, leftPercent: left, widthPercent: width };
    };

    const milestoneEntries: RoadmapEntry[] = this.projectMilestones().map(ms => {
      const goal = this.planningService.getGoalById(ms.goal_id);
      const progress = this.planningService.getMilestoneProgress(ms.id, this.projectTasks());
      const bounds = computeBarBounds(ms.start_date, ms.target_date);
      return {
        id: 'ms-' + ms.id,
        kind: 'milestone',
        title: ms.title,
        subtitle: goal ? goal.title : 'Standalone Milestone',
        owner: ms.owner || '',
        status: ms.status,
        statusClass: this.getStatusClass(ms.status),
        color: ms.color || '#8b5cf6',
        startDate: ms.start_date,
        targetDate: ms.target_date,
        quarterLabel: this.getQuarterLabel(ms.target_date || ms.start_date),
        ...bounds,
        progress: progress.percent,
        taskCount: progress.total,
        completedCount: progress.completed,
        milestone: ms
      };
    });

    const epicEntries: RoadmapEntry[] = this.projectEpics().map(epic => {
      const ms = this.planningService.getMilestoneById(epic.milestone_id);
      const children = this.getChildTasks(epic.id);
      const pct = this.getEpicProgressPercent(epic, children);
      const doneChildren = children.filter(c => c.completed || c.status.toLowerCase() === 'done').length;
      const targetDate = epic.due_date || ms?.target_date;
      const startDate = ms?.start_date || (epic.created_at ? epic.created_at.slice(0, 10) : undefined);
      const bounds = computeBarBounds(startDate, targetDate);
      return {
        id: 'epic-' + epic.id,
        kind: 'epic',
        title: epic.title,
        subtitle: ms ? ms.title : 'Unlinked Epic',
        owner: epic.assignee && epic.assignee !== 'Unassigned' ? epic.assignee : '',
        status: epic.status,
        statusClass: this.getStatusClass(epic.status, epic.completed),
        color: '#f59e0b',
        startDate,
        targetDate,
        quarterLabel: this.getQuarterLabel(targetDate),
        ...bounds,
        progress: pct,
        taskCount: children.length,
        completedCount: doneChildren,
        epic
      };
    });

    return [...milestoneEntries, ...epicEntries];
  });

  filteredRoadmapEntries = computed<RoadmapEntry[]>(() => {
    const filter = this.roadmapFilter();
    const all = this.roadmapEntries();
    if (filter === 'milestones') return all.filter(i => i.kind === 'milestone');
    if (filter === 'epics') return all.filter(i => i.kind === 'epic');
    return all;
  });

  roadmapQuarterGroups = computed<RoadmapQuarterGroup[]>(() => {
    const map = new Map<string, RoadmapEntry[]>();
    for (const item of this.filteredRoadmapEntries()) {
      const list = map.get(item.quarterLabel) || [];
      list.push(item);
      map.set(item.quarterLabel, list);
    }

    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === 'Unscheduled') return 1;
      if (b === 'Unscheduled') return -1;
      return a.localeCompare(b);
    });

    return keys.map(quarter => {
      const items = map.get(quarter) || [];
      const avgProgress = items.length > 0
        ? Math.round(items.reduce((sum, i) => sum + i.progress, 0) / items.length)
        : 0;
      return { quarter, items, avgProgress };
    });
  });

  openRoadmapEntry(entry: RoadmapEntry) {
    if (entry.kind === 'milestone' && entry.milestone) {
      this.openMilestoneModal(entry.milestone);
    } else if (entry.kind === 'epic' && entry.epic) {
      this.selectedTask.set(entry.epic);
    }
  }

  constructor(
    public planningService: PlanningService,
    public projectService: ProjectService,
    public taskService: TaskService,
    public workspaceService: WorkspaceService,
    private toastService: ToastService
  ) {}

  getGoalProgress(goalId: string) {
    return this.planningService.getGoalProgress(goalId, this.projectTasks());
  }

  getMilestoneProgress(milestoneId: string) {
    return this.planningService.getMilestoneProgress(milestoneId, this.projectTasks());
  }

  getMilestonesForGoal(goalId: string): ProjectMilestone[] {
    return this.planningService.getMilestonesForGoal(goalId);
  }

  getTasksForMilestone(milestoneId: string): Task[] {
    return this.planningService.getTasksForMilestone(milestoneId, this.projectTasks());
  }

  getGoalById(goalId?: string): ProjectGoal | undefined {
    return this.planningService.getGoalById(goalId);
  }

  getMilestoneById(milestoneId?: string): ProjectMilestone | undefined {
    return this.planningService.getMilestoneById(milestoneId);
  }

  getChildTasks(epicId: string): Task[] {
    return this.projectTasks().filter(t => t.parent_id === epicId);
  }

  getSubtaskProgress(taskId: string) {
    return this.taskService.getSubtaskProgress(taskId, this.projectTasks());
  }

  getEpicSubtaskProgress(epic: Task): { completed: number; total: number; percent: number } {
    const subProg = this.taskService.getSubtaskProgress(epic.id, this.projectTasks());
    if (subProg.total === 0) {
      const done = epic.completed || epic.status.toLowerCase() === 'done';
      return { completed: 0, total: 0, percent: done ? 100 : 0 };
    }
    return subProg;
  }

  getEpicProgressPercent(epic: Task, _children?: Task[]): number {
    return this.getEpicSubtaskProgress(epic).percent;
  }

  getTaskKeyStr(t: Task): string {
    return getTaskKey(t, this.projectService.projects(), this.taskService.tasks());
  }

  formatStatus(status: string): string {
    return status.replace(/_/g, ' ');
  }

  shiftRoadmapMonths(delta: number) {
    this.roadmapOffsetMonths.update(v => v + delta);
  }

  resetRoadmapRange() {
    this.roadmapOffsetMonths.set(0);
  }

  // --- Goal Modal ---

  openGoalModal(goal?: ProjectGoal) {
    if (goal) {
      this.editingGoal.set(goal);
      this.goalForm = {
        title: goal.title,
        description: goal.description || '',
        status: goal.status,
        color: goal.color || '#06b6d4',
        target_date: goal.target_date || ''
      };
    } else {
      this.editingGoal.set(null);
      this.goalForm = {
        title: '',
        description: '',
        status: 'planned',
        color: '#06b6d4',
        target_date: ''
      };
    }
    this.goalModalOpen.set(true);
  }

  closeGoalModal() {
    this.goalModalOpen.set(false);
    this.editingGoal.set(null);
  }

  async saveGoal() {
    const title = this.goalForm.title.trim();
    if (!title) return;

    const editing = this.editingGoal();
    if (editing) {
      await this.planningService.updateGoal(editing.id, {
        title,
        description: this.goalForm.description,
        status: this.goalForm.status,
        color: this.goalForm.color,
        target_date: this.goalForm.target_date || undefined
      });
      this.toastService.success(`Goal "${title}" updated.`);
    } else {
      await this.planningService.createGoal({
        project_id: this.activeProjectId(),
        title,
        description: this.goalForm.description,
        status: this.goalForm.status,
        color: this.goalForm.color,
        target_date: this.goalForm.target_date || undefined
      });
      this.toastService.success(`Goal "${title}" created.`);
    }
    this.closeGoalModal();
  }

  confirmDeleteGoal(goal: ProjectGoal) {
    this.pendingDelete.set({ type: 'goal', id: goal.id, title: goal.title });
  }

  // --- Milestone Modal ---

  async openMilestoneModal(ms?: ProjectMilestone | null, preselectedGoalId?: string) {
    await this.loadOwnerOptions(ms?.owner);
    if (ms) {
      this.editingMilestone.set(ms);
      this.milestoneForm = {
        title: ms.title,
        description: ms.description || '',
        goal_id: ms.goal_id || '',
        owner: ms.owner || '',
        status: ms.status,
        color: ms.color || '#8b5cf6',
        start_date: ms.start_date || '',
        target_date: ms.target_date || ''
      };
    } else {
      this.editingMilestone.set(null);
      this.milestoneForm = {
        title: '',
        description: '',
        goal_id: preselectedGoalId || '',
        owner: '',
        status: 'planned',
        color: '#8b5cf6',
        start_date: '',
        target_date: ''
      };
    }
    this.milestoneModalOpen.set(true);
  }

  private async loadOwnerOptions(currentOwner?: string) {
    const pid = this.activeProjectId();
    if (!pid) return;
    try {
      const opts = await this.projectService.getWorkspaceMemberOptions(pid, currentOwner);
      const normalized: SelectOption[] = opts.map(o => ({
        value: o.value === 'Unassigned' ? '' : o.value,
        label: o.label
      }));
      this.ownerOptions.set(normalized.length > 0 ? normalized : [{ value: '', label: 'Unassigned' }]);
    } catch {
      this.ownerOptions.set([{ value: '', label: 'Unassigned' }]);
    }
  }

  closeMilestoneModal() {
    this.milestoneModalOpen.set(false);
    this.editingMilestone.set(null);
  }

  async saveMilestone() {
    const title = this.milestoneForm.title.trim();
    if (!title) return;

    const editing = this.editingMilestone();
    if (editing) {
      await this.planningService.updateMilestone(editing.id, {
        title,
        description: this.milestoneForm.description,
        goal_id: this.milestoneForm.goal_id || undefined,
        owner: this.milestoneForm.owner || undefined,
        status: this.milestoneForm.status,
        color: this.milestoneForm.color,
        start_date: this.milestoneForm.start_date || undefined,
        target_date: this.milestoneForm.target_date || undefined
      });
      this.toastService.success(`Milestone "${title}" updated.`);
    } else {
      await this.planningService.createMilestone({
        project_id: this.activeProjectId(),
        title,
        description: this.milestoneForm.description,
        goal_id: this.milestoneForm.goal_id || undefined,
        owner: this.milestoneForm.owner || undefined,
        status: this.milestoneForm.status,
        color: this.milestoneForm.color,
        start_date: this.milestoneForm.start_date || undefined,
        target_date: this.milestoneForm.target_date || undefined
      });
      this.toastService.success(`Milestone "${title}" created.`);
    }
    this.closeMilestoneModal();
  }

  confirmDeleteMilestone(ms: ProjectMilestone) {
    this.pendingDelete.set({ type: 'milestone', id: ms.id, title: ms.title });
  }

  async executeDelete() {
    const del = this.pendingDelete();
    if (!del) return;
    if (del.type === 'goal') {
      await this.planningService.deleteGoal(del.id);
      this.toastService.success(`Goal "${del.title}" deleted.`);
    } else if (del.type === 'milestone') {
      await this.planningService.deleteMilestone(del.id);
      this.toastService.success(`Milestone "${del.title}" deleted.`);
    } else if (del.type === 'sprint') {
      await this.planningService.deleteSprint(del.id);
      this.toastService.success(`Sprint "${del.title}" deleted.`);
    } else {
      await this.planningService.deleteRelease(del.id);
      this.toastService.success(`Release "${del.title}" deleted.`);
    }
    this.pendingDelete.set(null);
  }

  // --- Release Actions ---

  getReleaseProgress(releaseId: string) {
    return this.planningService.getReleaseProgress(releaseId, this.projectTasks());
  }

  getTasksForRelease(releaseId: string): Task[] {
    return this.planningService.getTasksForRelease(releaseId, this.projectTasks());
  }

  openReleaseModal(rel?: ProjectRelease) {
    if (rel) {
      this.editingRelease.set(rel);
      this.releaseForm = {
        name: rel.name,
        status: rel.status,
        target_date: rel.target_date || '',
        release_notes: rel.release_notes || ''
      };
    } else {
      this.editingRelease.set(null);
      this.releaseForm = {
        name: '',
        status: 'planned',
        target_date: '',
        release_notes: ''
      };
    }
    this.releaseModalOpen.set(true);
  }

  closeReleaseModal() {
    this.releaseModalOpen.set(false);
    this.editingRelease.set(null);
  }

  async saveRelease() {
    const name = this.releaseForm.name.trim();
    if (!name) return;
    const editing = this.editingRelease();
    if (editing) {
      await this.planningService.updateRelease(editing.id, {
        name,
        status: this.releaseForm.status,
        target_date: this.releaseForm.target_date || undefined,
        release_notes: this.releaseForm.release_notes
      });
      this.toastService.success(`Release "${name}" updated.`);
    } else {
      await this.planningService.createRelease({
        project_id: this.activeProjectId(),
        name,
        status: this.releaseForm.status,
        target_date: this.releaseForm.target_date || undefined,
        release_notes: this.releaseForm.release_notes
      });
      this.toastService.success(`Release "${name}" created.`);
    }
    this.closeReleaseModal();
  }

  async autoGenerateNotes(rel: ProjectRelease) {
    const notes = this.planningService.generateReleaseNotes(rel.id, this.projectTasks());
    await this.planningService.updateRelease(rel.id, { release_notes: notes });
    this.toastService.success(`Generated release notes for ${rel.name}.`);
  }

  async publishRelease(rel: ProjectRelease) {
    await this.planningService.publishRelease(rel.id);
    this.toastService.success(`Published ${rel.name}!`);
  }

  confirmDeleteRelease(rel: ProjectRelease) {
    this.pendingDelete.set({ type: 'release', id: rel.id, title: rel.name });
  }

  setReleaseTaskPicker(releaseId: string, taskId: string) {
    this.releaseTaskPicker.update(m => ({ ...m, [releaseId]: taskId }));
  }

  async addPickedTaskToRelease(releaseId: string) {
    const tid = this.releaseTaskPicker()[releaseId];
    if (!tid) return;
    await this.planningService.assignTaskToRelease(tid, releaseId);
    this.setReleaseTaskPicker(releaseId, '');
    this.toastService.success('Issue assigned to release.');
  }

  async removeTaskFromRelease(taskId: string, event: Event) {
    event.stopPropagation();
    await this.planningService.assignTaskToRelease(taskId, undefined);
    this.toastService.success('Issue unassigned from release.');
  }

  // --- Sprint Actions ---

  getSprintProgress(sprintId: string) {
    return this.planningService.getSprintProgress(sprintId, this.projectTasks());
  }

  getTasksForSprint(sprintId: string): Task[] {
    return this.planningService.getTasksForSprint(sprintId, this.projectTasks());
  }

  openSprintModal(sprint?: ProjectSprint) {
    if (sprint) {
      this.editingSprint.set(sprint);
      this.sprintForm = {
        name: sprint.name,
        goal: sprint.goal || '',
        start_date: sprint.start_date || '',
        end_date: sprint.end_date || ''
      };
    } else {
      this.editingSprint.set(null);
      this.sprintForm = {
        name: `Sprint ${this.projectSprints().length + 1}`,
        goal: '',
        start_date: '',
        end_date: ''
      };
    }
    this.sprintModalOpen.set(true);
  }

  closeSprintModal() {
    this.sprintModalOpen.set(false);
    this.editingSprint.set(null);
  }

  async saveSprint() {
    const name = this.sprintForm.name.trim();
    if (!name) return;
    const editing = this.editingSprint();
    if (editing) {
      await this.planningService.updateSprint(editing.id, {
        name,
        goal: this.sprintForm.goal,
        start_date: this.sprintForm.start_date || undefined,
        end_date: this.sprintForm.end_date || undefined
      });
      this.toastService.success(`Sprint "${name}" updated.`);
    } else {
      await this.planningService.createSprint({
        project_id: this.activeProjectId(),
        name,
        goal: this.sprintForm.goal,
        start_date: this.sprintForm.start_date || undefined,
        end_date: this.sprintForm.end_date || undefined
      });
      this.toastService.success(`Sprint "${name}" created.`);
    }
    this.closeSprintModal();
  }

  async startSprint(sprint: ProjectSprint) {
    await this.planningService.startSprint(sprint.id);
    this.toastService.success(`Started ${sprint.name}!`);
  }

  openEndSprintModal(sprint: ProjectSprint) {
    this.carryOverTargetSprintId = '';
    this.endingSprint.set(sprint);
  }

  async confirmEndSprint() {
    const sprint = this.endingSprint();
    if (!sprint) return;
    const { carriedCount } = await this.planningService.endSprint(sprint.id, this.carryOverTargetSprintId || null);
    this.endingSprint.set(null);
    this.toastService.success(
      carriedCount > 0
        ? `Completed ${sprint.name}. Carried over ${carriedCount} unfinished task(s).`
        : `Completed ${sprint.name}!`
    );
  }

  confirmDeleteSprint(sprint: ProjectSprint) {
    this.pendingDelete.set({ type: 'sprint', id: sprint.id, title: sprint.name });
  }

  setSprintTaskPicker(sprintId: string, taskId: string) {
    this.sprintTaskPicker.update(map => ({ ...map, [sprintId]: taskId }));
  }

  async addPickedTaskToSprint(sprintId: string) {
    const taskId = this.sprintTaskPicker()[sprintId];
    if (!taskId) return;
    await this.planningService.moveTaskToSprint(taskId, sprintId);
    this.setSprintTaskPicker(sprintId, '');
    this.toastService.success('Task moved into sprint.');
  }

  async removeTaskFromSprint(taskId: string, event: Event) {
    event.stopPropagation();
    await this.planningService.moveTaskToSprint(taskId, undefined);
    this.toastService.success('Task moved back to backlog.');
  }

  openCreateTaskForMilestone(milestoneId: string, type: TaskType) {
    this.createTaskMilestoneId.set(milestoneId);
    this.createTaskDefaultType.set(type);
    this.createTaskModalOpen.set(true);
  }
}
