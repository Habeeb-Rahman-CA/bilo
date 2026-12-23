import { Component, signal, computed, Output, EventEmitter, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { PlanningService } from '../../../core/services/project/planning.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { Task, ProjectMilestone } from '../../../core/models/project.model';
import { getTaskKey } from '../../../core/utils/task/task-key.util';

interface GanttDay {
  dateStr: string;
  dayNum: number;
  weekday: string;
  monthShort: string;
  isToday: boolean;
  isWeekend: boolean;
}

interface GanttRow {
  id: string;
  rawId: string;
  kind: 'milestone' | 'task';
  title: string;
  keyLabel: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  startOffsetDays: number;
  color: string;
  completed: boolean;
  hasSchedule: boolean;
  task?: Task;
  milestone?: ProjectMilestone;
}

interface GanttDependencyArrow {
  id: string;
  path: string;
  isBlocking: boolean;
}

interface DragState {
  row: GanttRow;
  mode: 'move' | 'resize-left' | 'resize-right';
  startClientX: number;
  origStartDate: string;
  origEndDate: string;
  deltaDays: number;
}

const MS_PER_DAY = 86400000;
const ROW_HEIGHT = 46;

@Component({
  selector: 'app-gantt-timeline',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="gantt-container paper-panel font-mono">
      <!-- Gantt Toolbar -->
      <div class="gantt-toolbar">
        <div class="gantt-toolbar-left">
          <span class="gantt-title"><i class="fi fi-rr-chart-gantt text-cyan"></i> Gantt Schedule</span>
          <span class="gantt-range-label text-muted">{{ rangeLabel() }}</span>
        </div>

        <div class="gantt-toolbar-right">
          <div class="gantt-zoom-group">
            <button class="zoom-btn" [class.active]="windowDays() === 14" (click)="windowDays.set(14)">2W</button>
            <button class="zoom-btn" [class.active]="windowDays() === 28" (click)="windowDays.set(28)">4W</button>
            <button class="zoom-btn" [class.active]="windowDays() === 56" (click)="windowDays.set(56)">8W</button>
          </div>
          <div class="gantt-nav-group">
            <button class="btn btn-secondary btn-xs" (click)="shiftWindow(-7)" title="Previous week">
              <i class="fi fi-rr-angle-left"></i>
            </button>
            <button class="btn btn-secondary btn-xs" (click)="resetWindow()">Today</button>
            <button class="btn btn-secondary btn-xs" (click)="shiftWindow(7)" title="Next week">
              <i class="fi fi-rr-angle-right"></i>
            </button>
          </div>
        </div>
      </div>

      <div class="gantt-hint">
        <i class="fi fi-rr-info text-cyan"></i>
        <span>Drag a bar to <strong>move</strong> dates, or drag left/right edges to <strong>resize</strong> duration. Arrows show task dependencies.</span>
      </div>

      @if (ganttRows().length === 0) {
        <div class="gantt-empty">
          <i class="fi fi-rr-chart-gantt text-cyan" style="font-size: 1.8rem;"></i>
          <p>No tasks or milestones in this project yet.</p>
        </div>
      } @else {
        <div class="gantt-scroll">
          <div class="gantt-board" [style.--day-width.px]="dayWidthPx()" [style.--days-count]="windowDays()">
            <!-- Header Row -->
            <div class="gantt-header-row">
              <div class="gantt-label-header">ITEM &bull; START &rarr; END &bull; DURATION</div>
              <div class="gantt-days-header">
                @for (d of days(); track d.dateStr) {
                  <div class="gantt-day-head" [class.is-today]="d.isToday" [class.is-weekend]="d.isWeekend">
                    <span class="day-wk">{{ d.weekday }}</span>
                    <span class="day-num">{{ d.dayNum }}</span>
                  </div>
                }
              </div>
            </div>

            <!-- Body Rows + SVG Dependency Overlay -->
            <div class="gantt-body">
              <div class="gantt-rows-layer">
                @for (row of ganttRows(); track row.id) {
                  <div class="gantt-row" [style.height.px]="rowHeight">
                    <!-- Left Meta Column -->
                    <div class="gantt-row-label" (click)="onRowClick(row)">
                      <div class="row-title-line">
                        @if (row.kind === 'milestone') {
                          <span class="ms-diamond" [style.background]="row.color" title="Milestone"></span>
                        } @else {
                          <span class="key-pill">{{ row.keyLabel }}</span>
                        }
                        <span class="row-title-text" [class.done-text]="row.completed">{{ row.title }}</span>
                      </div>
                      <div class="row-dates-line">
                        @if (row.hasSchedule) {
                          <span>{{ row.startDate }} &rarr; {{ row.endDate }}</span>
                          <span class="dur-chip">{{ row.durationDays }}d</span>
                        } @else {
                          <span class="unsched-link" (click)="quickScheduleRow(row, $event)">+ Schedule today (3d)</span>
                        }
                      </div>
                    </div>

                    <!-- Right Timeline Track -->
                    <div class="gantt-track">
                      <div class="gantt-day-cells">
                        @for (d of days(); track d.dateStr) {
                          <div class="gantt-cell" [class.is-today]="d.isToday" [class.is-weekend]="d.isWeekend"></div>
                        }
                      </div>

                      <!-- Today Line -->
                      @if (todayOffsetPx() !== null) {
                        <div class="gantt-today-line" [style.left.px]="todayOffsetPx()"></div>
                      }

                      <!-- Interactive Draggable & Resizable Bar -->
                      @if (row.hasSchedule) {
                        <div
                          class="gantt-bar"
                          [class.is-milestone]="row.kind === 'milestone'"
                          [class.is-dragging]="activeDrag()?.row?.id === row.id"
                          [style.left.px]="getBarLeftPx(row)"
                          [style.width.px]="getBarWidthPx(row)"
                          [style.background]="row.color"
                          (pointerdown)="startDrag($event, row, 'move')"
                          [title]="row.title + ': ' + row.startDate + ' → ' + row.endDate + ' (' + row.durationDays + 'd)'"
                        >
                          <div
                            class="resize-handle resize-left"
                            (pointerdown)="startDrag($event, row, 'resize-left')"
                            title="Drag to change start date"
                          ></div>
                          <span class="gantt-bar-text">{{ row.title }} ({{ row.durationDays }}d)</span>
                          <div
                            class="resize-handle resize-right"
                            (pointerdown)="startDrag($event, row, 'resize-right')"
                            title="Drag to change end date"
                          ></div>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- SVG Dependency Connectors -->
              @if (dependencyArrows().length > 0) {
                <svg
                  class="gantt-deps-svg"
                  [attr.width]="timelineTotalWidthPx()"
                  [attr.height]="ganttRows().length * rowHeight"
                >
                  <defs>
                    <marker id="gantt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
                    </marker>
                    <marker id="gantt-arrow-block" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
                    </marker>
                  </defs>
                  @for (arrow of dependencyArrows(); track arrow.id) {
                    <path
                      [attr.d]="arrow.path"
                      fill="none"
                      [attr.stroke]="arrow.isBlocking ? '#f43f5e' : '#f59e0b'"
                      stroke-width="1.75"
                      stroke-dasharray="4 2"
                      [attr.marker-end]="arrow.isBlocking ? 'url(#gantt-arrow-block)' : 'url(#gantt-arrow)'"
                    />
                  }
                </svg>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .gantt-container {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .gantt-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .gantt-toolbar-left, .gantt-toolbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .gantt-title {
      font-size: 0.9rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .gantt-range-label {
      font-size: 0.75rem;
    }

    .gantt-zoom-group {
      display: inline-flex;
      border: 1px solid var(--border-color);
      border-radius: 6px;
      overflow: hidden;
    }

    .zoom-btn {
      padding: 4px 8px;
      font-family: inherit;
      font-size: 0.7rem;
      font-weight: 700;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
    }

    .zoom-btn.active {
      background: rgba(6, 182, 212, 0.16);
      color: var(--accent-cyan, #06b6d4);
    }

    .gantt-nav-group {
      display: inline-flex;
      gap: 4px;
    }

    .gantt-hint {
      font-size: 0.72rem;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .gantt-empty {
      text-align: center;
      padding: 36px 16px;
      color: var(--text-muted);
    }

    .gantt-scroll {
      overflow-x: auto;
      border: 1px solid var(--border-color);
      border-radius: 8px;
    }

    .gantt-board {
      width: max-content;
      min-width: 100%;
    }

    .gantt-header-row {
      display: flex;
      border-bottom: 1px solid var(--border-color);
      background: var(--bg-secondary, rgba(148, 163, 184, 0.08));
      position: sticky;
      top: 0;
      z-index: 5;
    }

    .gantt-label-header {
      width: 260px;
      flex-shrink: 0;
      padding: 8px 10px;
      font-size: 0.68rem;
      font-weight: 700;
      color: var(--text-muted);
      border-right: 1px solid var(--border-color);
      display: flex;
      align-items: center;
    }

    .gantt-days-header {
      display: flex;
    }

    .gantt-day-head {
      width: var(--day-width);
      flex-shrink: 0;
      padding: 4px 2px;
      text-align: center;
      border-right: 1px dashed var(--border-color);
      display: flex;
      flex-direction: column;
      align-items: center;
      font-size: 0.65rem;
    }

    .gantt-day-head.is-weekend {
      background: rgba(148, 163, 184, 0.06);
    }

    .gantt-day-head.is-today {
      background: rgba(244, 63, 94, 0.14);
      color: #f43f5e;
      font-weight: 700;
    }

    .day-wk {
      opacity: 0.7;
      font-size: 0.6rem;
    }

    .gantt-body {
      position: relative;
    }

    .gantt-row {
      display: flex;
      border-bottom: 1px solid var(--border-color);
    }

    .gantt-row:last-child {
      border-bottom: none;
    }

    .gantt-row-label {
      width: 260px;
      flex-shrink: 0;
      padding: 5px 10px;
      border-right: 1px solid var(--border-color);
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      cursor: pointer;
      overflow: hidden;
    }

    .gantt-row-label:hover {
      background: var(--bg-hover, rgba(148, 163, 184, 0.08));
    }

    .row-title-line {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.74rem;
      font-weight: 600;
    }

    .row-title-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .done-text {
      text-decoration: line-through;
      opacity: 0.6;
    }

    .key-pill {
      font-size: 0.62rem;
      padding: 1px 4px;
      border-radius: 3px;
      background: rgba(6, 182, 212, 0.16);
      color: #06b6d4;
      flex-shrink: 0;
    }

    .ms-diamond {
      width: 10px;
      height: 10px;
      transform: rotate(45deg);
      flex-shrink: 0;
      display: inline-block;
    }

    .row-dates-line {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.64rem;
      color: var(--text-muted);
    }

    .dur-chip {
      padding: 0 5px;
      border-radius: 999px;
      background: var(--bg-tertiary, rgba(148, 163, 184, 0.2));
      font-weight: 700;
    }

    .unsched-link {
      color: var(--accent-cyan, #06b6d4);
      cursor: pointer;
    }

    .unsched-link:hover {
      text-decoration: underline;
    }

    .gantt-track {
      position: relative;
      display: flex;
      flex: 1;
      overflow: hidden;
    }

    .gantt-day-cells {
      display: flex;
    }

    .gantt-cell {
      width: var(--day-width);
      flex-shrink: 0;
      border-right: 1px dashed var(--border-color);
      height: 100%;
    }

    .gantt-cell.is-weekend {
      background: rgba(148, 163, 184, 0.05);
    }

    .gantt-cell.is-today {
      background: rgba(244, 63, 94, 0.06);
    }

    .gantt-today-line {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: #f43f5e;
      z-index: 2;
      pointer-events: none;
    }

    .gantt-bar {
      position: absolute;
      top: 9px;
      height: 28px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      padding: 0 10px;
      color: #ffffff;
      font-size: 0.7rem;
      font-weight: 700;
      cursor: grab;
      user-select: none;
      touch-action: none;
      z-index: 4;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.22);
      transition: filter 0.12s ease;
    }

    .gantt-bar:hover {
      filter: brightness(1.08);
    }

    .gantt-bar.is-dragging {
      cursor: grabbing;
      opacity: 0.9;
      z-index: 6;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
    }

    .gantt-bar.is-milestone {
      border-radius: 999px;
    }

    .gantt-bar-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      pointer-events: none;
    }

    .resize-handle {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 8px;
      cursor: ew-resize;
      z-index: 5;
    }

    .resize-left {
      left: 0;
      border-top-left-radius: 6px;
      border-bottom-left-radius: 6px;
    }

    .resize-right {
      right: 0;
      border-top-right-radius: 6px;
      border-bottom-right-radius: 6px;
    }

    .resize-handle:hover {
      background: rgba(255, 255, 255, 0.35);
    }

    .gantt-deps-svg {
      position: absolute;
      top: 0;
      left: 260px;
      pointer-events: none;
      z-index: 3;
    }
  `]
})
export class GanttTimelineComponent {
  @Output() selectTask = new EventEmitter<Task>();

  readonly rowHeight = ROW_HEIGHT;
  windowDays = signal<number>(28);
  windowOffsetDays = signal<number>(-3);
  activeDrag = signal<DragState | null>(null);

  dayWidthPx = computed(() => {
    const w = this.windowDays();
    if (w <= 14) return 46;
    if (w <= 28) return 32;
    return 22;
  });

  timelineTotalWidthPx = computed(() => this.windowDays() * this.dayWidthPx());

  private toDateStr(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private parseDateMs(dateStr: string): number {
    return new Date(dateStr + 'T00:00:00').getTime();
  }

  private addDays(dateStr: string, delta: number): string {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    return this.toDateStr(d);
  }

  windowStartMs = computed(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    today.setDate(today.getDate() + this.windowOffsetDays());
    return today.getTime();
  });

  days = computed<GanttDay[]>(() => {
    const startMs = this.windowStartMs();
    const todayStr = this.toDateStr(new Date());
    const count = this.windowDays();
    const result: GanttDay[] = [];

    for (let i = 0; i < count; i++) {
      const d = new Date(startMs + i * MS_PER_DAY);
      const dateStr = this.toDateStr(d);
      const dow = d.getDay();
      result.push({
        dateStr,
        dayNum: d.getDate(),
        weekday: d.toLocaleString('en-US', { weekday: 'short' }).slice(0, 2),
        monthShort: d.toLocaleString('en-US', { month: 'short' }),
        isToday: dateStr === todayStr,
        isWeekend: dow === 0 || dow === 6
      });
    }
    return result;
  });

  rangeLabel = computed(() => {
    const list = this.days();
    if (list.length === 0) return '';
    return `${list[0].dateStr} — ${list[list.length - 1].dateStr}`;
  });

  todayOffsetPx = computed<number | null>(() => {
    const list = this.days();
    const idx = list.findIndex(d => d.isToday);
    if (idx < 0) return null;
    return idx * this.dayWidthPx() + Math.floor(this.dayWidthPx() / 2);
  });

  activeProjectId = computed(() => this.projectService.activeProject()?.id || this.projectService.projects()[0]?.id || '');

  ganttRows = computed<GanttRow[]>(() => {
    const pid = this.activeProjectId();
    const winStartMs = this.windowStartMs();
    const rows: GanttRow[] = [];

    // 1. Milestones
    const milestones = this.planningService.getMilestonesForProject(pid);
    for (const ms of milestones) {
      const start = ms.start_date || ms.target_date || '';
      const end = ms.target_date || ms.start_date || '';
      const hasSchedule = !!(start && end);
      const startMs = hasSchedule ? this.parseDateMs(start) : winStartMs;
      const endMs = hasSchedule ? Math.max(startMs, this.parseDateMs(end)) : winStartMs;
      const durationDays = hasSchedule ? Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1) : 0;
      const startOffsetDays = hasSchedule ? Math.round((startMs - winStartMs) / MS_PER_DAY) : 0;

      rows.push({
        id: 'ms-' + ms.id,
        rawId: ms.id,
        kind: 'milestone',
        title: ms.title,
        keyLabel: 'MS',
        startDate: start,
        endDate: end,
        durationDays,
        startOffsetDays,
        color: ms.color || '#8b5cf6',
        completed: ms.status === 'completed',
        hasSchedule,
        milestone: ms
      });
    }

    // 2. Project Tasks (Epics, Stories, Tasks, Bugs)
    const tasks = this.taskService.tasks().filter(t => !pid || t.project_id === pid);
    const typeColors: Record<string, string> = {
      epic: '#f59e0b',
      story: '#06b6d4',
      bug: '#f43f5e',
      task: '#3b82f6'
    };

    for (const t of tasks) {
      const start = t.start_date || t.due_date || '';
      const end = t.due_date || t.start_date || '';
      const hasSchedule = !!(start && end);
      const startMs = hasSchedule ? this.parseDateMs(start) : winStartMs;
      const endMs = hasSchedule ? Math.max(startMs, this.parseDateMs(end)) : winStartMs;
      const durationDays = hasSchedule ? Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1) : 0;
      const startOffsetDays = hasSchedule ? Math.round((startMs - winStartMs) / MS_PER_DAY) : 0;

      rows.push({
        id: 'task-' + t.id,
        rawId: t.id,
        kind: 'task',
        title: t.title,
        keyLabel: getTaskKey(t, this.projectService.projects(), this.taskService.tasks()),
        startDate: start,
        endDate: end,
        durationDays,
        startOffsetDays,
        color: typeColors[t.type] || '#3b82f6',
        completed: t.completed || t.status.toLowerCase() === 'done',
        hasSchedule,
        task: t
      });
    }

    return rows;
  });

  dependencyArrows = computed<GanttDependencyArrow[]>(() => {
    const rows = this.ganttRows();
    const rowIndexMap = new Map<string, { index: number; row: GanttRow }>();
    rows.forEach((r, idx) => {
      if (r.kind === 'task') {
        rowIndexMap.set(r.rawId, { index: idx, row: r });
      }
    });

    const arrows: GanttDependencyArrow[] = [];
    for (const dep of this.taskService.taskDependencies()) {
      if (dep.relation_type === 'related_to' || dep.relation_type === 'duplicate_of') continue;

      // Determine prerequisite -> dependent direction
      let fromId = dep.source_task_id;
      let toId = dep.target_task_id;
      if (dep.relation_type === 'blocked_by' || dep.relation_type === 'depends_on') {
        fromId = dep.target_task_id;
        toId = dep.source_task_id;
      }

      const fromEntry = rowIndexMap.get(fromId);
      const toEntry = rowIndexMap.get(toId);
      if (!fromEntry || !toEntry || !fromEntry.row.hasSchedule || !toEntry.row.hasSchedule) continue;

      const x1 = this.getBarLeftPx(fromEntry.row) + this.getBarWidthPx(fromEntry.row);
      const y1 = fromEntry.index * this.rowHeight + this.rowHeight / 2;
      const x2 = this.getBarLeftPx(toEntry.row);
      const y2 = toEntry.index * this.rowHeight + this.rowHeight / 2;

      const midX = x2 >= x1 + 14 ? (x1 + x2) / 2 : x1 + 14;
      const path =
        x2 >= x1 + 14
          ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`
          : `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${(y1 + y2) / 2} L ${x2 - 12} ${(y1 + y2) / 2} L ${x2 - 12} ${y2} L ${x2} ${y2}`;

      arrows.push({
        id: dep.id,
        path,
        isBlocking: !fromEntry.row.completed
      });
    }

    return arrows;
  });

  constructor(
    public taskService: TaskService,
    public projectService: ProjectService,
    public planningService: PlanningService,
    private toastService: ToastService
  ) {}

  shiftWindow(deltaDays: number) {
    this.windowOffsetDays.update(v => v + deltaDays);
  }

  resetWindow() {
    this.windowOffsetDays.set(-3);
  }

  getBarLeftPx(row: GanttRow): number {
    const dw = this.dayWidthPx();
    const drag = this.activeDrag();
    let offsetDays = row.startOffsetDays;
    if (drag && drag.row.id === row.id) {
      if (drag.mode === 'move') {
        offsetDays += drag.deltaDays;
      } else if (drag.mode === 'resize-left') {
        const maxDelta = row.durationDays - 1;
        offsetDays += Math.min(maxDelta, drag.deltaDays);
      }
    }
    return offsetDays * dw;
  }

  getBarWidthPx(row: GanttRow): number {
    const dw = this.dayWidthPx();
    const drag = this.activeDrag();
    let durDays = row.durationDays;
    if (drag && drag.row.id === row.id) {
      if (drag.mode === 'resize-left') {
        durDays = Math.max(1, row.durationDays - drag.deltaDays);
      } else if (drag.mode === 'resize-right') {
        durDays = Math.max(1, row.durationDays + drag.deltaDays);
      }
    }
    return Math.max(dw, durDays * dw);
  }

  startDrag(event: PointerEvent, row: GanttRow, mode: 'move' | 'resize-left' | 'resize-right') {
    event.stopPropagation();
    event.preventDefault();
    this.activeDrag.set({
      row,
      mode,
      startClientX: event.clientX,
      origStartDate: row.startDate,
      origEndDate: row.endDate,
      deltaDays: 0
    });
  }

  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent) {
    const drag = this.activeDrag();
    if (!drag) return;
    const dx = event.clientX - drag.startClientX;
    const deltaDays = Math.round(dx / this.dayWidthPx());
    if (deltaDays !== drag.deltaDays) {
      this.activeDrag.set({ ...drag, deltaDays });
    }
  }

  @HostListener('window:pointerup')
  async onPointerUp() {
    const drag = this.activeDrag();
    if (!drag) return;
    this.activeDrag.set(null);

    if (drag.deltaDays === 0) return;

    let newStart = drag.origStartDate;
    let newEnd = drag.origEndDate;

    if (drag.mode === 'move') {
      newStart = this.addDays(drag.origStartDate, drag.deltaDays);
      newEnd = this.addDays(drag.origEndDate, drag.deltaDays);
    } else if (drag.mode === 'resize-left') {
      const candidate = this.addDays(drag.origStartDate, drag.deltaDays);
      newStart = candidate <= drag.origEndDate ? candidate : drag.origEndDate;
    } else if (drag.mode === 'resize-right') {
      const candidate = this.addDays(drag.origEndDate, drag.deltaDays);
      newEnd = candidate >= drag.origStartDate ? candidate : drag.origStartDate;
    }

    if (drag.row.kind === 'task' && drag.row.task) {
      await this.taskService.updateTask(drag.row.rawId, {
        start_date: newStart,
        due_date: newEnd
      });
      this.toastService.success(`Rescheduled "${drag.row.title}" (${newStart} → ${newEnd})`);
    } else if (drag.row.kind === 'milestone' && drag.row.milestone) {
      await this.planningService.updateMilestone(drag.row.rawId, {
        start_date: newStart,
        target_date: newEnd
      });
      this.toastService.success(`Rescheduled milestone "${drag.row.title}" (${newStart} → ${newEnd})`);
    }
  }

  async quickScheduleRow(row: GanttRow, event: Event) {
    event.stopPropagation();
    const todayStr = this.toDateStr(new Date());
    const endStr = this.addDays(todayStr, 2);
    if (row.kind === 'task') {
      await this.taskService.updateTask(row.rawId, { start_date: todayStr, due_date: endStr });
    } else {
      await this.planningService.updateMilestone(row.rawId, { start_date: todayStr, target_date: endStr });
    }
    this.toastService.success(`Scheduled "${row.title}" (${todayStr} → ${endStr})`);
  }

  onRowClick(row: GanttRow) {
    if (row.kind === 'task' && row.task) {
      this.selectTask.emit(row.task);
    }
  }
}
