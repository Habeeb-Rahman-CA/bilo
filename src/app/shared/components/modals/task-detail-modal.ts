import { Component, EventEmitter, Input, OnInit, OnDestroy, Output, HostListener, ElementRef, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { WorkflowService } from '../../../core/services/project/workflow.service';
import { PlanningService } from '../../../core/services/project/planning.service';
import { TimeTrackerService } from '../../../core/services/project/time-tracker.service';
import { TaskShareService } from '../../../core/services/ui/task-share.service';
import { AuthService } from '../../../core/services/auth/auth.service';
import { ProgressService } from '../../../core/services/ui/progress.service';
import { Task, TaskComment, TaskStatusHistory, TaskPriority, TaskSeverity, TaskReproducibility, TaskType, TaskRelationType, RecurrenceRule, RecurrenceUnit, CustomFieldDefinition, AcceptanceCriterion, TaskGitLinks, Workflow } from '../../../core/models/project.model';
import { formatRecurrenceLabel } from '../../../core/utils/task/recurrence.util';
import { splitCommentWithMentions, getActiveMentionQuery, applyMentionCompletion } from '../../../core/utils/task/mention.util';
import { parseRepositoryUrl, suggestBranchName, buildBranchUrl, buildPrUrl, buildCommitUrl } from '../../../core/utils/project/git-integration.util';
import { copyToClipboard } from '../../../core/utils/ui/clipboard.util';
import { getTaskKey } from '../../../core/utils/task/task-key.util';
import { sanitizeLabels } from '../../../core/utils/task/label.util';
import { compressImageFile, canAddAttachment, MAX_ATTACHMENT_FILE_SIZE_BYTES, MAX_ATTACHMENTS_PER_TASK } from '../../../core/utils/ui/image-compressor.util';
import { SelectComponent, SelectOption } from '../ui/select';
import { DatePickerComponent } from '../ui/date-picker';
import { ConfirmModalComponent } from './confirm-modal';
import { RichEditorComponent } from '../ui/rich-editor';
import { registerModal, unregisterModal, isTopModal } from '../../../core/utils/ui/modal-stack.util';
import { LazyImageDirective } from '../../directives/lazy-image.directive';

@Component({
  selector: 'app-task-detail-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, SelectComponent, DatePickerComponent, ConfirmModalComponent, RichEditorComponent, LazyImageDirective],
  template: `
    <div class="task-detail-overlay" [style.z-index]="modalZIndex" (click)="handleCloseAttempt()">
      <div class="task-detail-panel font-mono" (click)="$event.stopPropagation()">
        <!-- Restricted Transition Toast Notification -->
        @if (restrictedToastMessage()) {
          <div class="workflow-restriction-banner font-mono">
            <i class="fi fi-rr-lock text-amber"></i>
            <span>{{ restrictedToastMessage() }}</span>
            <button type="button" class="btn-close-toast" (click)="clearRestrictedToast()">&times;</button>
          </div>
        }

        <!-- Concurrent Edit Conflict Notification -->
        @if (taskService.concurrentConflictMessage()) {
          <div class="concurrent-conflict-banner font-mono">
            <i class="fi fi-rr-interrogation text-cyan"></i>
            <span>{{ taskService.concurrentConflictMessage() }}</span>
            <button type="button" class="btn-close-toast" (click)="taskService.clearConflictNotification()">&times;</button>
          </div>
        }

        <!-- Top Navigation Header Bar -->
        <div class="detail-nav-bar paper-panel">
          <div class="nav-left">
            <div class="header-type-row font-mono">
              @if (parentTask(); as parent) {
                <span
                  class="parent-key-badge font-mono"
                  (click)="navigateToTask(parent)"
                  [title]="'Go to parent ' + parent.type + ': ' + parent.title"
                >
                  <i class="fi fi-rr-angle-small-up"></i> {{ getTaskKeyStr(parent) }}
                </span>
                <span class="text-muted" style="font-size: 0.75rem;">/</span>
              }
              <span class="badge" [class]="getBadgeClass(task)">
                <i [class]="getTypeIcon(task)"></i> {{ getTypeLabel(task) }}
              </span>
              <span
                class="task-key-badge font-mono clickable-key"
                [class.copied]="taskShareService.lastCopiedTaskId() === task.id"
                (click)="taskShareService.copyTaskShareLink(task, $event)"
                [title]="taskShareService.lastCopiedTaskId() === task.id ? 'Copied link for ' + getTaskKeyStr(task) : 'Click to copy share link'"
              >
                @if (taskShareService.lastCopiedTaskId() === task.id) {
                  <i class="fi fi-rr-check text-emerald"></i> COPIED!
                } @else {
                  <i class="fi fi-rr-link link-icon"></i> {{ getTaskKeyStr(task) }}
                }
              </span>
              <span class="priority-badge" [class]="(task.priority || 'medium').toLowerCase()">
                {{ task.priority || 'medium' }}
              </span>
              @if (getProjectName(task.project_id); as projName) {
                <span class="project-pill font-mono">
                  <i class="fi fi-rr-folder text-amber"></i> {{ projName }}
                </span>
              }
              @if (isReportedTask()) {
                <span class="app-report-badge font-mono" title="Reported directly by user via App Report">
                  <i class="fi fi-rr-paper-plane"></i> User Report
                </span>
              }
            </div>
          </div>

          <div class="nav-right">
            <button type="button" class="btn-close-page font-mono" (click)="handleCloseAttempt()" title="Close Task Detail Panel (Esc)">
              <i class="fi fi-rr-cross"></i>
              <span>Close</span>
            </button>
          </div>
        </div>

        <!-- Page Main Scrollable Container -->
        <div class="detail-page-container">
          @if (conflictError()) {
            <div class="form-error-banner font-mono text-rose" style="margin-bottom: 1rem;">
              <i class="fi fi-rr-triangle-warning"></i>
              <span>{{ conflictError() }}</span>
            </div>
          }
          <!-- Inline Title Edit (Full Width Title Block) -->
          <div class="detail-title-block">
            @if (isEditingTitle()) {
              <div class="inline-title-edit">
                <input
                  id="inline-title-input"
                  type="text"
                  class="form-input inline-title-input font-mono"
                  [(ngModel)]="titleInputText"
                  (keydown.enter)="saveTitle()"
                  (keydown.escape)="cancelTitleEdit()"
                  (blur)="saveTitle()"
                />
              </div>
            } @else {
              <h2
                class="task-title editable-field"
                (dblclick)="startEditingTitle()"
                title="Double-click to edit title"
              >
                <div class="title-text-wrap" style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                  <span>{{ task.title }}</span>
                  @if (isReportedTask()) {
                    <span class="app-report-badge font-mono" title="Reported directly by user via App Report">
                      <i class="fi fi-rr-paper-plane"></i> User Report
                    </span>
                  }
                </div>
                <i class="fi fi-rr-edit edit-hint-icon" (click)="startEditingTitle()" title="Edit title"></i>
              </h2>
            }
          </div>

          <div class="detail-body">
            <!-- Main Content Left Column -->
            <div class="main-col">
              <!-- Description Box -->
              <div class="description-box paper-panel">
                <div class="section-heading-row">
                  <h4 class="section-heading"><i class="fi fi-rr-align-left"></i> Description</h4>
                  @if (!isEditingDesc()) {
                    <button class="btn-ghost-edit" (click)="startEditingDesc()" title="Edit description">
                      <i class="fi fi-rr-edit"></i> Edit
                    </button>
                  }
                </div>

                @if (isEditingDesc()) {
                  <div class="inline-desc-edit">
                    <app-rich-editor
                      [(value)]="descInputText"
                      placeholder="Add a detailed description... (headers, points, bold, code...)"
                      [minRows]="5"
                    ></app-rich-editor>
                    <div class="inline-edit-btn-row">
                      <button class="btn btn-secondary btn-xs" (click)="cancelDescEdit()">Cancel</button>
                      <button class="btn btn-primary btn-xs" (click)="saveDesc()">Save Description</button>
                    </div>
                  </div>
                } @else {
                  <div
                    class="desc-text editable-field"
                    [class.empty-desc]="!task.description"
                    (dblclick)="startEditingDesc()"
                    title="Double-click to edit description"
                  >
                    <app-rich-editor [value]="task.description || ''" [readonly]="true"></app-rich-editor>
                  </div>
                }
              </div>

              <!-- Labels Box -->
              <div class="labels-box paper-panel">
                <div class="section-heading-row">
                  <h4 class="section-heading"><i class="fi fi-rr-tags"></i> Labels / Tags</h4>
                  @if (!isEditingLabels()) {
                    <button class="btn-ghost-edit" (click)="startEditingLabels()" title="Edit labels">
                      <i class="fi fi-rr-edit"></i> Edit
                    </button>
                  }
                </div>

                @if (isEditingLabels()) {
                  <div class="inline-labels-edit">
                    <input
                      id="inline-labels-input"
                      type="text"
                      class="form-input inline-labels-input font-mono"
                      [(ngModel)]="labelsInputText"
                      placeholder="Comma-separated labels, e.g. frontend, backend, bug"
                      (keydown.enter)="saveLabels()"
                      (keydown.escape)="cancelLabelsEdit()"
                      (blur)="saveLabels()"
                    />
                    <span class="input-hint font-mono">Press Enter or click outside to save</span>
                  </div>
                } @else {
                  <div
                    class="chips font-mono editable-field"
                    (dblclick)="startEditingLabels()"
                    title="Double-click to edit labels"
                  >
                    @if (task.labels && task.labels.length > 0) {
                      @for (l of task.labels; track l) {
                        <span class="chip">#{{ l }}</span>
                      }
                    } @else {
                      <span class="no-labels-text">+ Double-click to add labels</span>
                    }
                  </div>
                }
              </div>

              <!-- Attachments Box (Image Only) -->
              <div class="attachments-box paper-panel">
                <div class="section-heading-row">
                  <h4 class="section-heading">
                    <i class="fi fi-rr-picture"></i> Attachments
                    @if (task.attachments && task.attachments.length > 0) {
                      <span class="attachment-count-badge font-mono">{{ task.attachments.length }}</span>
                    }
                  </h4>
                  <div style="display: flex; gap: 0.35rem; align-items: center;">
                    <button type="button" class="btn-ghost-edit" [disabled]="uploadingDetailAttachments()" (click)="detailCameraInput.click()" title="Capture photo from camera">
                      <i class="fi fi-rr-camera"></i> Camera
                    </button>
                    <button type="button" class="btn-ghost-edit" [disabled]="uploadingDetailAttachments()" (click)="detailFileInput.click()" title="Add image attachment">
                      @if (uploadingDetailAttachments()) {
                        <i class="fi fi-rr-spinner spinner text-cyan"></i> Uploading...
                      } @else {
                        <i class="fi fi-rr-plus"></i> Add Image
                      }
                    </button>
                  </div>
                  <input
                    #detailCameraInput
                    type="file"
                    accept="image/*"
                    capture="environment"
                    (change)="onDetailFileSelected($event)"
                    style="display: none;"
                  />
                  <input
                    #detailFileInput
                    type="file"
                    accept="image/*"
                    multiple
                    (change)="onDetailFileSelected($event)"
                    style="display: none;"
                  />
                </div>

                @if ((task.attachments && task.attachments.length > 0) || uploadingDetailAttachments()) {
                  <div class="detail-attachment-grid">
                    @if (task.attachments) {
                      @for (img of task.attachments; track $index) {
                        <div class="detail-thumb-card" (click)="previewImageModal.set(img)">
                          <img [appLazyImage]="img" alt="Attachment" />
                          <div class="detail-thumb-overlay">
                            <i class="fi fi-rr-eye zoom-icon"></i>
                            <button
                              type="button"
                              class="thumb-remove-btn"
                              (click)="$event.stopPropagation(); confirmDeleteAttachment($index)"
                              title="Remove image"
                            >
                              <i class="fi fi-rr-trash"></i>
                            </button>
                          </div>
                        </div>
                      }
                    }
                    @if (uploadingDetailAttachments()) {
                      <div class="detail-thumb-card thumb-loading font-mono">
                        <i class="fi fi-rr-spinner spinner text-cyan"></i>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="empty-attachments font-mono clickable-dropzone" (click)="detailFileInput.click()">
                    <i class="fi fi-rr-picture text-subtle"></i>
                    <span>No image attachments. Click to add image attachment.</span>
                  </div>
                }
              </div>

              <!-- Structured Acceptance Criteria Box -->
              <div class="sub-items-box paper-panel font-mono">
                <div class="section-heading-row" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <h4 class="section-heading">
                    <i class="fi fi-rr-list-check text-emerald"></i> Acceptance Criteria
                    @if (acceptanceCriteriaProgress().total > 0) {
                      <span class="attachment-count-badge">
                        {{ acceptanceCriteriaProgress().completed }}/{{ acceptanceCriteriaProgress().total }} passed ({{ acceptanceCriteriaProgress().percent }}%)
                      </span>
                    }
                  </h4>
                </div>

                @if (acceptanceCriteriaProgress().total > 0) {
                  <div style="height: 6px; border-radius: 999px; background: rgba(148, 163, 184, 0.2); overflow: hidden; margin: 6px 0 10px;">
                    <div
                      [style.width.%]="acceptanceCriteriaProgress().percent"
                      style="height: 100%; background: #10b981; transition: width 0.25s ease;"
                    ></div>
                  </div>
                }

                @if ((task.acceptance_criteria || []).length > 0) {
                  <div style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px;">
                    @for (ac of task.acceptance_criteria || []; track ac.id) {
                      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.78rem;">
                        <label style="display: flex; align-items: center; gap: 8px; flex: 1; cursor: pointer;">
                          <input type="checkbox" [checked]="ac.completed" (change)="toggleAcceptanceCriterion(ac.id)" />
                          <span [style.text-decoration]="ac.completed ? 'line-through' : 'none'" [style.opacity]="ac.completed ? 0.65 : 1">{{ ac.text }}</span>
                        </label>
                        <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="removeAcceptanceCriterion(ac.id)" title="Remove criterion">
                          <i class="fi fi-rr-cross-small"></i>
                        </button>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="empty-attachments font-mono text-muted" style="padding: 0.5rem 0.75rem;">
                    <i class="fi fi-rr-list-check text-subtle"></i>
                    <span>No acceptance criteria defined yet.</span>
                  </div>
                }

                <div style="display: flex; gap: 6px; align-items: center; margin-top: 8px;">
                  <input
                    type="text"
                    class="form-input"
                    style="padding: 5px 8px; font-size: 0.78rem; flex: 1;"
                    [(ngModel)]="newAcceptanceCriterionText"
                    placeholder="Add acceptance criterion (e.g. Session survives refresh)..."
                    (keydown.enter)="$event.preventDefault(); addAcceptanceCriterion()"
                  />
                  <button type="button" class="btn btn-secondary btn-xs" (click)="addAcceptanceCriterion()" [disabled]="!newAcceptanceCriterionText.trim()">
                    <i class="fi fi-rr-plus"></i> Add
                  </button>
                </div>
              </div>

              <!-- Sub-Items / Child Tasks Box -->
              <div class="sub-items-box paper-panel">
                <div class="section-heading-row">
                  <h4 class="section-heading">
                    <i class="fi fi-rr-diagram-sub"></i> Child Tasks & Sub-Items
                    @if (subtaskProgress().total > 0) {
                      <span class="attachment-count-badge font-mono">
                        {{ subtaskProgress().completed }}/{{ subtaskProgress().total }} subtasks completed ({{ subtaskProgress().percent }}%)
                      </span>
                    }
                  </h4>
                </div>

                @if (subtaskProgress().total > 0) {
                  <div class="subtask-progress-track" style="height: 6px; border-radius: 999px; background: rgba(148, 163, 184, 0.2); overflow: hidden; margin: 6px 0 10px;">
                    <div [style.width.%]="subtaskProgress().percent" style="height: 100%; background: var(--accent-cyan, #06b6d4); transition: width 0.25s ease;"></div>
                  </div>
                }

                @if (childTasks().length > 0) {
                  <div class="child-tasks-list font-mono">
                    @for (child of childTasks(); track child.id) {
                      <div class="child-task-item" (click)="navigateToTask(child)">
                        <div class="child-item-left">
                          <span class="badge badge-xs" [class]="getBadgeClass(child)">
                            <i [class]="getTypeIcon(child)"></i>
                          </span>
                          <span class="child-key text-cyan">{{ getTaskKeyStr(child) }}</span>
                          <span class="child-title">{{ child.title }}</span>
                        </div>
                        <div class="child-item-right">
                          <span class="child-status-pill">{{ child.status }}</span>
                        </div>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="empty-attachments font-mono text-muted" style="padding: 0.75rem;">
                    <i class="fi fi-rr-diagram-sub text-subtle"></i>
                    <span>No child tasks linked to this item.</span>
                  </div>
                }
              </div>

              <!-- Task Dependencies & Relationships Box -->
              <div class="sub-items-box paper-panel">
                <div class="section-heading-row" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <h4 class="section-heading">
                    <i class="fi fi-rr-link-alt"></i> Dependencies &amp; Relationships
                    @if (taskDependencies().length > 0) {
                      <span class="attachment-count-badge font-mono">{{ taskDependencies().length }}</span>
                    }
                    @if (isBlocked()) {
                      <span class="badge-mono badge-rose" style="margin-left: 6px; font-size: 0.65rem;">BLOCKED</span>
                    }
                  </h4>
                </div>

                @if (taskDependencies().length > 0) {
                  <div class="child-tasks-list font-mono">
                    @for (dep of taskDependencies(); track dep.dependencyId + '-' + dep.relatedTask.id) {
                      <div class="child-task-item" (click)="navigateToTask(dep.relatedTask)">
                        <div class="child-item-left">
                          <span class="badge-mono" [class.badge-rose]="dep.relationType === 'blocked_by' || dep.relationType === 'depends_on'" [class.badge-amber]="dep.relationType === 'blocks'" [class.badge-sky]="dep.relationType === 'related_to'" style="font-size: 0.65rem; text-transform: uppercase;">
                            {{ dep.label }}
                          </span>
                          <span class="child-key text-cyan">{{ getTaskKeyStr(dep.relatedTask) }}</span>
                          <span class="child-title">{{ dep.relatedTask.title }}</span>
                        </div>
                        <div class="child-item-right" style="display: flex; align-items: center; gap: 6px;">
                          <span class="child-status-pill">{{ dep.relatedTask.status }}</span>
                          <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="removeDependency(dep.dependencyId, $event)" title="Remove link">
                            <i class="fi fi-rr-cross-small"></i>
                          </button>
                        </div>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="empty-attachments font-mono text-muted" style="padding: 0.5rem 0.75rem;">
                    <i class="fi fi-rr-link-alt text-subtle"></i>
                    <span>No task dependencies linked yet.</span>
                  </div>
                }

                <!-- Add Dependency Form -->
                <div class="add-dependency-row font-mono" style="display: flex; gap: 8px; align-items: center; margin-top: 10px; flex-wrap: wrap;">
                  <div style="min-width: 145px;">
                    <app-select
                      [options]="relationTypeOptions"
                      [value]="newRelationType"
                      (valueChange)="newRelationType = $any($event)"
                      [compact]="true"
                    ></app-select>
                  </div>
                  <div style="flex: 1; min-width: 180px;">
                    <app-select
                      [options]="dependencyTargetOptions"
                      [value]="newDependencyTargetId"
                      (valueChange)="newDependencyTargetId = $event"
                      placeholder="Select related task..."
                      [compact]="true"
                    ></app-select>
                  </div>
                  <button type="button" class="btn btn-secondary btn-xs" (click)="addDependency()" [disabled]="!newDependencyTargetId">
                    <i class="fi fi-rr-plus"></i> Link
                  </button>
                </div>
              </div>

              <!-- Estimation & Time Tracking Box -->
              <div class="sub-items-box paper-panel font-mono">
                <div class="section-heading-row" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <h4 class="section-heading">
                    <i class="fi fi-rr-clock"></i> Estimation &amp; Time Tracking
                    @if (task.story_points !== undefined && task.story_points !== null) {
                      <span class="attachment-count-badge">{{ task.story_points }} SP</span>
                    }
                  </h4>
                  <span style="font-size: 0.72rem; color: var(--text-muted);">
                    Estimate {{ task.estimated_hours ?? 0 }}h &rarr; Logged {{ task.logged_hours ?? 0 }}h &rarr; Remaining {{ getDisplayRemainingHours() }}h
                  </span>
                </div>

                <!-- Effort Progress Bar -->
                @if ((task.estimated_hours || 0) > 0) {
                  <div style="height: 6px; border-radius: 999px; background: rgba(148, 163, 184, 0.2); overflow: hidden; margin: 8px 0 12px;">
                    <div
                      [style.width.%]="getEffortProgressPercent()"
                      [style.background]="isOverEstimate() ? '#f43f5e' : 'var(--accent-cyan, #06b6d4)'"
                      style="height: 100%; transition: width 0.25s ease;"
                    ></div>
                  </div>
                }

                <!-- Story Points + Estimates Row -->
                <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px;">
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">STORY POINTS</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      class="form-input"
                      style="padding: 4px 8px; font-size: 0.78rem;"
                      [ngModel]="task.story_points ?? ''"
                      (change)="updateEffortField('story_points', $any($event.target).value)"
                      placeholder="SP"
                    />
                  </div>
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">ORIGINAL EST (H)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      class="form-input"
                      style="padding: 4px 8px; font-size: 0.78rem;"
                      [ngModel]="task.estimated_hours ?? ''"
                      (change)="updateEffortField('estimated_hours', $any($event.target).value)"
                      placeholder="0h"
                    />
                  </div>
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">REMAINING (H)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      class="form-input"
                      style="padding: 4px 8px; font-size: 0.78rem;"
                      [ngModel]="getDisplayRemainingHours()"
                      (change)="updateEffortField('remaining_hours', $any($event.target).value)"
                      placeholder="0h"
                    />
                  </div>
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">ACTUAL / LOGGED (H)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      class="form-input"
                      style="padding: 4px 8px; font-size: 0.78rem;"
                      [ngModel]="task.logged_hours ?? 0"
                      (change)="updateEffortField('logged_hours', $any($event.target).value)"
                      placeholder="0h"
                    />
                  </div>
                </div>

                <!-- Live Timer + Quick Manual Log -->
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding-top: 8px; border-top: 1px dashed var(--border-color);">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <span class="badge-mono" [class.badge-emerald]="isTimerRunningForThisTask()" [class.badge-amber]="isTimerPausedForThisTask()" style="font-size: 0.82rem; padding: 4px 10px;">
                      <i class="fi fi-rr-stopwatch"></i>
                      {{ isTimerActiveForThisTask() ? formatTimerSeconds() : '00:00:00' }}
                    </span>

                    @if (!isTimerRunningForThisTask()) {
                      <button type="button" class="btn btn-primary btn-xs" (click)="startTimer()">
                        <i class="fi fi-rr-play"></i> {{ isTimerPausedForThisTask() ? 'Resume' : 'Start' }}
                      </button>
                    } @else {
                      <button type="button" class="btn btn-secondary btn-xs" (click)="pauseTimer()">
                        <i class="fi fi-rr-pause"></i> Pause
                      </button>
                    }

                    @if (isTimerActiveForThisTask()) {
                      <button type="button" class="btn btn-secondary btn-xs text-rose" (click)="stopAndLogTimer()">
                        <i class="fi fi-rr-stop"></i> Stop &amp; Log
                      </button>
                    }
                  </div>

                  <div style="display: flex; align-items: center; gap: 6px;">
                    <input
                      type="number"
                      min="0.25"
                      step="0.25"
                      class="form-input"
                      style="width: 82px; padding: 4px 8px; font-size: 0.76rem;"
                      [(ngModel)]="manualLogHoursInput"
                      placeholder="+ hrs"
                    />
                    <button type="button" class="btn btn-secondary btn-xs" (click)="logManualHours()" [disabled]="!manualLogHoursInput || manualLogHoursInput <= 0">
                      <i class="fi fi-rr-plus"></i> Log Time
                    </button>
                  </div>
                </div>
              </div>

              <!-- Project Custom Fields Box -->
              @if (projectCustomFields.length > 0) {
                <div class="sub-items-box paper-panel font-mono">
                  <div class="section-heading-row">
                    <h4 class="section-heading">
                      <i class="fi fi-rr-apps-add"></i> Custom Fields
                      <span class="attachment-count-badge">{{ projectCustomFields.length }}</span>
                    </h4>
                  </div>

                  <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 8px;">
                    @for (cf of projectCustomFields; track cf.id) {
                      <div>
                        <label class="meta-label" style="display: block; font-size: 0.68rem; margin-bottom: 4px;">{{ cf.name.toUpperCase() }}</label>
                        @switch (cf.type) {
                          @case ('text') {
                            <input type="text" class="form-input" style="padding: 5px 8px; font-size: 0.78rem;" [ngModel]="getCustomFieldValue(cf.id) ?? ''" (change)="updateCustomFieldValue(cf.id, $any($event.target).value)" />
                          }
                          @case ('number') {
                            <input type="number" class="form-input" style="padding: 5px 8px; font-size: 0.78rem;" [ngModel]="getCustomFieldValue(cf.id) ?? ''" (change)="updateCustomFieldValue(cf.id, $any($event.target).value === '' ? undefined : Number($any($event.target).value))" />
                          }
                          @case ('boolean') {
                            <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.78rem; cursor: pointer;">
                              <input type="checkbox" [checked]="!!getCustomFieldValue(cf.id)" (change)="updateCustomFieldValue(cf.id, $any($event.target).checked)" />
                              <span>{{ getCustomFieldValue(cf.id) ? 'Yes' : 'No' }}</span>
                            </label>
                          }
                          @case ('select') {
                            <select class="form-input" style="padding: 5px 8px; font-size: 0.78rem;" [ngModel]="getCustomFieldValue(cf.id) ?? ''" (ngModelChange)="updateCustomFieldValue(cf.id, $event)">
                              <option value="">— Select —</option>
                              @for (opt of cf.options || []; track opt) {
                                <option [value]="opt">{{ opt }}</option>
                              }
                            </select>
                          }
                          @case ('multi_select') {
                            <div style="display: flex; flex-wrap: wrap; gap: 4px;">
                              @for (opt of cf.options || []; track opt) {
                                <button
                                  type="button"
                                  class="btn btn-xs"
                                  [class.btn-primary]="isCustomMultiSelected(cf.id, opt)"
                                  [class.btn-secondary]="!isCustomMultiSelected(cf.id, opt)"
                                  (click)="toggleCustomMultiSelect(cf.id, opt)"
                                >{{ opt }}</button>
                              }
                            </div>
                          }
                          @case ('date') {
                            <app-date-picker [value]="getCustomFieldValue(cf.id) || ''" (valueChange)="updateCustomFieldValue(cf.id, $event)"></app-date-picker>
                          }
                          @case ('user') {
                            <select class="form-input" style="padding: 5px 8px; font-size: 0.78rem;" [ngModel]="getCustomFieldValue(cf.id) ?? ''" (ngModelChange)="updateCustomFieldValue(cf.id, $event)">
                              @for (u of assigneeOptions; track u.value) {
                                <option [value]="u.value">{{ u.label }}</option>
                              }
                            </select>
                          }
                          @case ('url') {
                            <div style="display: flex; gap: 4px; align-items: center;">
                              <input type="url" class="form-input" style="padding: 5px 8px; font-size: 0.78rem; flex: 1;" [ngModel]="getCustomFieldValue(cf.id) ?? ''" (change)="updateCustomFieldValue(cf.id, $any($event.target).value)" placeholder="https://..." />
                              @if (getCustomFieldValue(cf.id)) {
                                <a [href]="getCustomFieldValue(cf.id)" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs text-cyan" title="Open URL">
                                  <i class="fi fi-rr-arrow-up-right-from-square"></i>
                                </a>
                              }
                            </div>
                          }
                        }
                      </div>
                    }
                  </div>
                </div>
              }

              <!-- GitHub / GitLab Development Integration Box -->
              <div class="sub-items-box paper-panel font-mono">
                <div class="section-heading-row" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <h4 class="section-heading">
                    <i class="fi fi-brands-github"></i> Development (GitHub / GitLab)
                    @if (parsedRepo(); as repo) {
                      <a [href]="repo.baseUrl" target="_blank" rel="noopener noreferrer" class="attachment-count-badge text-cyan" style="text-decoration: none;">
                        {{ repo.provider.toUpperCase() }}: {{ repo.displayName }}
                      </a>
                    }
                  </h4>
                  <button type="button" class="btn btn-ghost btn-xs text-cyan" (click)="applySuggestedBranch()" title="Generate branch name from task key">
                    <i class="fi fi-rr-code-branch"></i> Suggest Branch
                  </button>
                </div>

                <!-- Branch + Commit Row -->
                <div style="display: grid; grid-template-columns: 1.5fr 1fr; gap: 8px; margin-top: 8px;">
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">BRANCH</label>
                    <div style="display: flex; gap: 4px; align-items: center;">
                      <input
                        type="text"
                        class="form-input"
                        style="padding: 4px 8px; font-size: 0.76rem; flex: 1;"
                        [ngModel]="task.git_links?.branch || ''"
                        (change)="updateGitField('branch', $any($event.target).value)"
                        placeholder="fix/BIL-104-auth"
                      />
                      @if (task.git_links?.branch) {
                        <button type="button" class="btn btn-ghost btn-xs" (click)="copyGitCheckoutCmd()" title="Copy git checkout command">
                          <i class="fi fi-rr-copy"></i>
                        </button>
                      }
                      @if (gitBranchUrl(); as bUrl) {
                        <a [href]="bUrl" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs text-cyan" title="Open branch in repository">
                          <i class="fi fi-rr-arrow-up-right-from-square"></i>
                        </a>
                      }
                    </div>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">COMMIT SHA</label>
                    <div style="display: flex; gap: 4px; align-items: center;">
                      <input
                        type="text"
                        class="form-input"
                        style="padding: 4px 8px; font-size: 0.76rem; flex: 1;"
                        [ngModel]="task.git_links?.commit_sha || ''"
                        (change)="updateGitField('commit_sha', $any($event.target).value)"
                        placeholder="a83f92d"
                      />
                      @if (gitCommitUrl(); as cUrl) {
                        <a [href]="cUrl" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs text-cyan" title="Open commit in repository">
                          <i class="fi fi-rr-arrow-up-right-from-square"></i>
                        </a>
                      }
                    </div>
                  </div>
                </div>

                <!-- PR + PR Status + CI + Deployment Row -->
                <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 8px;">
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">PR / MR #</label>
                    <div style="display: flex; gap: 4px; align-items: center;">
                      <input
                        type="text"
                        class="form-input"
                        style="padding: 4px 8px; font-size: 0.76rem; flex: 1;"
                        [ngModel]="task.git_links?.pr_number || ''"
                        (change)="updateGitField('pr_number', $any($event.target).value)"
                        placeholder="#231"
                      />
                      @if (gitPrUrl(); as pUrl) {
                        <a [href]="pUrl" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs text-cyan" title="Open Pull Request">
                          <i class="fi fi-rr-arrow-up-right-from-square"></i>
                        </a>
                      }
                    </div>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">PR STATUS</label>
                    <select class="form-input" style="padding: 4px 6px; font-size: 0.74rem;" [ngModel]="task.git_links?.pr_status || 'none'" (ngModelChange)="updateGitField('pr_status', $event)">
                      <option value="none">None</option>
                      <option value="draft">Draft</option>
                      <option value="open">PR Open</option>
                      <option value="approved">PR Approved</option>
                      <option value="merged">PR Merged</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">CI/CD PROVIDER</label>
                    <select class="form-input" style="padding: 4px 6px; font-size: 0.74rem;" [ngModel]="task.git_links?.ci_provider || 'none'" (ngModelChange)="updateGitField('ci_provider', $event)">
                      <option value="none">None</option>
                      <option value="github_actions">GitHub Actions</option>
                      <option value="gitlab_ci">GitLab CI</option>
                      <option value="jenkins">Jenkins</option>
                      <option value="azure_devops">Azure DevOps</option>
                    </select>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">DEPLOYMENT</label>
                    <select class="form-input" style="padding: 4px 6px; font-size: 0.74rem;" [ngModel]="task.git_links?.deployment_status || 'none'" (ngModelChange)="updateGitField('deployment_status', $event)">
                      <option value="none">None</option>
                      <option value="staging">Staging</option>
                      <option value="production">Production</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                </div>

                <!-- CI/CD Build, Tests & Pipeline Row -->
                <div style="display: grid; grid-template-columns: 1fr 1fr 1.6fr; gap: 8px; margin-top: 8px;">
                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">BUILD</label>
                    <select class="form-input" style="padding: 4px 6px; font-size: 0.74rem;" [ngModel]="task.git_links?.build_status || 'none'" (ngModelChange)="updateGitField('build_status', $event)">
                      <option value="none">None</option>
                      <option value="pending">Pending</option>
                      <option value="passing">✓ Passed</option>
                      <option value="failing">✕ Failed</option>
                    </select>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">TESTS</label>
                    <select class="form-input" style="padding: 4px 6px; font-size: 0.74rem;" [ngModel]="task.git_links?.test_status || 'none'" (ngModelChange)="updateGitField('test_status', $event)">
                      <option value="none">None</option>
                      <option value="pending">Pending</option>
                      <option value="passing">✓ Passed</option>
                      <option value="failing">✕ Failed</option>
                    </select>
                  </div>

                  <div>
                    <label class="meta-label" style="display: block; font-size: 0.66rem; margin-bottom: 4px;">PIPELINE / RUN URL</label>
                    <div style="display: flex; gap: 4px; align-items: center;">
                      <input
                        type="url"
                        class="form-input"
                        style="padding: 4px 8px; font-size: 0.74rem; flex: 1;"
                        [ngModel]="task.git_links?.pipeline_url || ''"
                        (change)="updateGitField('pipeline_url', $any($event.target).value)"
                        placeholder="https://github.com/.../actions/runs/..."
                      />
                      @if (task.git_links?.pipeline_url) {
                        <a [href]="task.git_links?.pipeline_url" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs text-cyan" title="Open CI/CD Pipeline Run">
                          <i class="fi fi-rr-arrow-up-right-from-square"></i>
                        </a>
                      }
                    </div>
                  </div>
                </div>

                <!-- Live CI/CD Summary Strip -->
                @if (hasCiCdSummary()) {
                  <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: var(--bg-secondary, rgba(148, 163, 184, 0.08)); font-size: 0.72rem;">
                    @if (task.git_links?.ci_provider) {
                      <span class="badge-mono">{{ formatCiProvider(task.git_links?.ci_provider) }}</span>
                    }
                    @if (task.git_links?.build_status) {
                      <span class="badge-mono" [class.badge-emerald]="task.git_links?.build_status === 'passing'" [class.badge-rose]="task.git_links?.build_status === 'failing'" [class.badge-amber]="task.git_links?.build_status === 'pending'">
                        Build {{ task.git_links?.build_status === 'passing' ? '✓ Passed' : task.git_links?.build_status === 'failing' ? '✕ Failed' : '… Pending' }}
                      </span>
                    }
                    @if (task.git_links?.test_status) {
                      <span class="badge-mono" [class.badge-emerald]="task.git_links?.test_status === 'passing'" [class.badge-rose]="task.git_links?.test_status === 'failing'" [class.badge-amber]="task.git_links?.test_status === 'pending'">
                        Tests {{ task.git_links?.test_status === 'passing' ? '✓ Passed' : task.git_links?.test_status === 'failing' ? '✕ Failed' : '… Pending' }}
                      </span>
                    }
                    @if (task.git_links?.deployment_status) {
                      <span class="badge-mono" [class.badge-emerald]="task.git_links?.deployment_status === 'production'" [class.badge-sky]="task.git_links?.deployment_status === 'staging'" [class.badge-rose]="task.git_links?.deployment_status === 'failed'">
                        Deploy {{ task.git_links?.deployment_status === 'production' ? '✓ Production' : task.git_links?.deployment_status === 'staging' ? '✓ Staging' : '✕ Failed' }}
                      </span>
                    }
                  </div>
                }

                <div style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--border-color); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.72rem; color: var(--text-muted); cursor: pointer;">
                    <input type="checkbox" [(ngModel)]="autoMoveDoneOnPrMerge" />
                    <span>Automatically move task to <strong>Done</strong> when PR is merged</span>
                  </label>
                </div>
              </div>

              <!-- Activity & Discussion Section with Tabs -->
              <div class="activity-section paper-panel">
                <div class="activity-tab-bar font-mono">
                  <button
                    type="button"
                    class="activity-tab-btn"
                    [class.active]="activeTab() === 'timeline'"
                    (click)="activeTab.set('timeline')"
                  >
                    <i class="fi fi-rr-time-past"></i> All Activity
                    <span class="activity-badge">{{ unifiedTimeline().length }}</span>
                  </button>

                  <button
                    type="button"
                    class="activity-tab-btn"
                    [class.active]="activeTab() === 'comments'"
                    (click)="activeTab.set('comments')"
                  >
                    <i class="fi fi-rr-comment-alt-middle"></i> Comments
                    <span class="activity-badge">{{ totalCommentsCount() }}</span>
                  </button>

                  <button
                    type="button"
                    class="activity-tab-btn"
                    [class.active]="activeTab() === 'history'"
                    (click)="activeTab.set('history')"
                  >
                    <i class="fi fi-rr-list-check"></i> Activity Log
                    <span class="activity-badge">{{ statusHistory().length }}</span>
                  </button>
                </div>

                <!-- Unified Chronological Timeline Tab -->
                @if (activeTab() === 'timeline') {
                  <div class="tab-pane">
                    @if (unifiedTimeline().length === 0) {
                      <div class="empty-activity font-mono">
                        <i class="fi fi-rr-time-past text-subtle"></i>
                        <span>No activity recorded on this task yet.</span>
                      </div>
                    } @else {
                      <div class="font-mono" style="display: flex; flex-direction: column; gap: 6px;">
                        @for (ev of unifiedTimeline(); track ev.id) {
                          <div style="display: flex; align-items: flex-start; gap: 10px; padding: 7px 10px; border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.76rem;">
                            <span style="color: var(--text-muted); font-size: 0.7rem; flex-shrink: 0; min-width: 44px;">{{ ev.timeLabel }}</span>
                            <i [class]="ev.icon" style="flex-shrink: 0; margin-top: 2px;"></i>
                            <div style="flex: 1; min-width: 0;">
                              <strong>{{ ev.actor }}</strong>
                              <span> {{ ev.summary }}</span>
                            </div>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }

                <!-- Comments Tab Content -->
                @if (activeTab() === 'comments') {
                  <div class="tab-pane">
                    <!-- New Comment Input Box -->
                    <div
                      class="add-comment-box"
                      [class.drag-over]="isDraggingOverComment()"
                      (dragover)="onCommentDragOver($event)"
                      (dragleave)="onCommentDragLeave($event)"
                      (drop)="onCommentDrop($event)"
                    >
                      <input
                        #commentFileInput
                        type="file"
                        accept="image/*"
                        multiple
                        (change)="onCommentFileSelected($event)"
                        style="display: none;"
                      />

                      <textarea
                        class="form-textarea comment-input"
                        rows="2"
                        placeholder="Write a comment or update... Type @ to mention a teammate"
                        [(ngModel)]="newCommentText"
                      ></textarea>

                      @if (mentionSuggestions().length > 0) {
                        <div class="paper-panel font-mono" style="display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 8px; margin-top: 4px; border: 1px solid var(--accent-cyan, #06b6d4);">
                          <span style="font-size: 0.68rem; color: var(--text-muted); align-self: center;">Mention:</span>
                          @for (member of mentionSuggestions(); track member) {
                            <button type="button" class="btn btn-secondary btn-xs" (click)="selectMention(member)">
                              &#64;{{ member }}
                            </button>
                          }
                        </div>
                      }

                      <!-- Pre-post Attachment Previews -->
                      @if (commentAttachments().length > 0) {
                        <div class="comment-previews-grid">
                          @for (img of commentAttachments(); track $index) {
                            <div class="comment-preview-card">
                              <img [src]="img" alt="Attachment preview" />
                              <button
                                type="button"
                                class="remove-comment-img"
                                (click)="removeCommentAttachment($index)"
                                title="Remove attached image"
                              >
                                <i class="fi fi-rr-cross"></i>
                              </button>
                            </div>
                          }
                        </div>
                      }

                      <div class="comment-btn-row">
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs attach-img-btn"
                          [disabled]="uploadingCommentAttachments()"
                          (click)="commentFileInput.click()"
                          title="Attach image or screenshot to comment"
                        >
                          @if (uploadingCommentAttachments()) {
                            <i class="fi fi-rr-spinner spinner text-cyan"></i>
                            <span>Uploading...</span>
                          } @else {
                            <i class="fi fi-rr-picture text-cyan"></i>
                            <span>Attach Image</span>
                            @if (commentAttachments().length > 0) {
                              <span class="attachment-badge font-mono">{{ commentAttachments().length }}</span>
                            }
                          }
                        </button>

                        <button
                          class="btn btn-primary btn-sm"
                          [disabled]="!newCommentText.trim() && commentAttachments().length === 0"
                          (click)="submitComment()"
                        >
                          <i class="fi fi-rr-paper-plane"></i> Post Comment
                        </button>
                      </div>
                    </div>

                    <!-- Comments List -->
                    <div class="comments-list">
                      @if (loadingComments() && comments().length === 0) {
                        <div class="empty-activity font-mono">
                          <i class="fi fi-rr-spinner spinner text-cyan"></i>
                          <span>Loading comments (20 per page)...</span>
                        </div>
                      } @else if (comments().length === 0) {
                        <div class="empty-activity font-mono">
                          <i class="fi fi-rr-comment-slash text-subtle"></i>
                          <span>No comments yet. Post the first update above!</span>
                        </div>
                      } @else {
                        @for (c of comments(); track c.id) {
                          <div class="comment-item glass-panel">
                            <div class="comment-avatar">
                              <i class="fi fi-rr-user"></i>
                            </div>

                            <div class="comment-content">
                              <!-- Comment Header & Actions -->
                              <div class="comment-meta">
                                <div class="meta-left">
                                  <span class="author">{{ c.author_name }}</span>
                                  <span class="time" [title]="c.created_at">
                                    <i class="fi fi-rr-clock"></i> {{ formatDate(c.created_at) }}
                                    @if (c.updated_at) {
                                      <span class="edited-tag">(edited)</span>
                                    }
                                  </span>
                                </div>

                                <!-- Actions: Edit & Delete -->
                                <div class="comment-actions">
                                  @if (editingCommentId() !== c.id) {
                                    <button
                                      class="btn-action-icon"
                                      (click)="startEditingComment(c)"
                                      title="Edit comment"
                                    >
                                      <i class="fi fi-rr-edit"></i>
                                    </button>

                                    <button
                                      class="btn-action-icon text-rose"
                                      (click)="confirmDeleteComment(c.id)"
                                      title="Delete comment"
                                    >
                                      <i class="fi fi-rr-trash"></i>
                                    </button>
                                  }
                                </div>
                              </div>

                              <!-- Inline Edit or Read Mode -->
                              @if (editingCommentId() === c.id) {
                                <div class="inline-edit-box">
                                  <textarea
                                    class="form-textarea edit-textarea"
                                    rows="2"
                                    [(ngModel)]="editText"
                                    [disabled]="isSavingCommentId() === c.id"
                                  ></textarea>
                                  @if (commentEditError()) {
                                    <div class="comment-edit-error font-mono text-rose">
                                      <i class="fi fi-rr-triangle-warning"></i> {{ commentEditError() }}
                                    </div>
                                  }
                                  <div class="edit-btn-row">
                                    <button
                                      class="btn btn-secondary btn-xs"
                                      [disabled]="isSavingCommentId() === c.id"
                                      (click)="cancelCommentEdit()"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      class="btn btn-primary btn-xs"
                                      [disabled]="!editText.trim() || isSavingCommentId() === c.id"
                                      (click)="saveCommentEdit(c.id)"
                                    >
                                      @if (isSavingCommentId() === c.id) {
                                        <i class="fi fi-rr-spinner spinner"></i> Saving...
                                      } @else {
                                        Save Changes
                                      }
                                    </button>
                                  </div>
                                </div>
                              } @else {
                                @if (c.content) {
                                  <p class="text">
                                    @for (seg of getCommentSegments(c.content); track $index) {
                                      @if (seg.isMention) {
                                        <span style="display: inline-block; padding: 0 5px; border-radius: 4px; background: rgba(6, 182, 212, 0.16); color: var(--accent-cyan, #06b6d4); font-weight: 700;">{{ seg.text }}</span>
                                      } @else {
                                        <span>{{ seg.text }}</span>
                                      }
                                    }
                                  </p>
                                }
                                @if (c.attachments && c.attachments.length > 0) {
                                  <div class="comment-attached-images">
                                    @for (img of c.attachments; track $index) {
                                      <div class="comment-img-card" (click)="previewImageModal.set(img)" title="Click to view full image">
                                        <img [appLazyImage]="img" alt="Attached image" />
                                        <div class="img-hover-overlay">
                                          <i class="fi fi-rr-search-alt"></i>
                                        </div>
                                      </div>
                                    }
                                  </div>
                                }
                              }
                            </div>
                          </div>
                        }

                        @if (hasMoreComments()) {
                          <div class="load-more-comments-bar font-mono glass-panel">
                            <span class="comments-count-info">
                              Showing {{ comments().length }} of {{ totalCommentsCount() }} comments ({{ remainingCommentsCount() }} remaining)
                            </span>
                            <div class="load-more-actions">
                              <button type="button" class="btn btn-secondary btn-xs load-more-btn" [disabled]="loadingComments()" (click)="loadMoreComments()">
                                @if (loadingComments()) {
                                  <i class="fi fi-rr-spinner spinner text-cyan"></i> Loading...
                                } @else {
                                  <i class="fi fi-rr-angle-down"></i> Load 20 More
                                }
                              </button>
                              <button type="button" class="btn btn-ghost btn-xs show-all-btn" [disabled]="loadingComments()" (click)="showAllComments()">
                                Show All ({{ totalCommentsCount() }})
                              </button>
                            </div>
                          </div>
                        }
                      }
                    </div>
                  </div>
                }

                <!-- Activity Log Tab Content -->
                @if (activeTab() === 'history') {
                  <div class="tab-pane">
                    <div class="activity-timeline-container font-mono">
                      @if (statusHistory().length === 0) {
                        <div class="empty-activity font-mono">
                          <i class="fi fi-rr-time-past text-subtle"></i>
                          <span>No activity logged for this task yet.</span>
                        </div>
                      } @else {
                        <div class="activity-timeline">
                          @for (h of statusHistory(); track h.id) {
                            <div class="activity-item">
                              <!-- Timeline Icon Node -->
                              <div class="activity-node" [class]="h.action_type || 'status'">
                                <i [class]="getActionIcon(h.action_type)"></i>
                              </div>

                              <!-- Activity Glass Card -->
                              <div class="activity-card glass-panel">
                                <div class="activity-card-header">
                                  <div class="activity-meta-left">
                                    <span class="action-badge" [class]="h.action_type || 'status'">
                                      {{ getActionBadge(h.action_type) }}
                                    </span>
                                    <span class="activity-user">
                                      <i class="fi fi-rr-user"></i>
                                      <span>{{ getActorDisplayName(h) }}</span>
                                    </span>
                                  </div>

                                  <span class="activity-time" [title]="h.created_at">
                                    <i class="fi fi-rr-clock"></i>
                                    <span>{{ formatDate(h.created_at) }}</span>
                                  </span>
                                </div>

                                @if (h.details) {
                                  <div class="activity-details-box">
                                    <i class="fi fi-rr-info"></i>
                                    <span>{{ h.details }}</span>
                                  </div>
                                }

                                @if (h.from_status || (h.to_status && !h.details)) {
                                  <div class="activity-transition-flow">
                                    @if (h.from_status) {
                                      <div class="state-pill old-state">
                                        <i class="fi fi-rr-minus-small"></i>
                                        <span>{{ h.from_status }}</span>
                                      </div>
                                      <i class="fi fi-rr-arrow-right flow-arrow"></i>
                                      <div class="state-pill new-state">
                                        <i class="fi fi-rr-check-circle"></i>
                                        <span>{{ h.to_status }}</span>
                                      </div>
                                    } @else {
                                      <div class="state-pill new-state">
                                        <i class="fi fi-rr-play-alt"></i>
                                        <span>Set to {{ h.to_status }}</span>
                                      </div>
                                    }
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
              </div>
            </div>

            <!-- Metadata Sidebar Right Column (Full Task Fields) -->
            <div class="meta-col paper-panel">
              <div class="meta-group">
                <label class="meta-label">Status</label>
                <app-select
                  [options]="statusOptions"
                  [value]="task.status"
                  (valueChange)="updateStatus($event)"
                  placeholder="Select status..."
                ></app-select>
              </div>

              @if (isReportedTask()) {
                <div class="meta-group">
                  <label class="meta-label">Report Category</label>
                  <app-select
                    [options]="reportCategoryOptions"
                    [value]="getReportCategory()"
                    (valueChange)="updateReportCategory($event)"
                    placeholder="Select category..."
                  ></app-select>
                </div>
              } @else {
                <div class="meta-group">
                  <label class="meta-label">Issue Type</label>
                  <app-select
                    [options]="typeOptions"
                    [value]="task.type"
                    (valueChange)="updateType($event)"
                    placeholder="Select type..."
                  ></app-select>
                </div>
              }

              @if (parentOptions.length > 1) {
                <div class="meta-group">
                  <label class="meta-label">Parent Task</label>
                  <app-select
                    [options]="parentOptions"
                    [value]="task.parent_id || ''"
                    (valueChange)="updateParentTask($event)"
                    placeholder="Select parent task..."
                  ></app-select>
                </div>
              }

              @if (milestoneOptions.length > 1) {
                <div class="meta-group">
                  <label class="meta-label">Milestone</label>
                  <app-select
                    [options]="milestoneOptions"
                    [value]="task.milestone_id || ''"
                    (valueChange)="updateMilestone($event)"
                    placeholder="Select milestone..."
                  ></app-select>
                </div>
              }

              @if (sprintOptions.length > 1) {
                <div class="meta-group">
                  <label class="meta-label">Sprint</label>
                  <app-select
                    [options]="sprintOptions"
                    [value]="task.sprint_id || ''"
                    (valueChange)="updateSprint($event)"
                    placeholder="Select sprint..."
                  ></app-select>
                </div>
              }

              @if (releaseOptions.length > 1) {
                <div class="meta-group">
                  <label class="meta-label">Release / Version</label>
                  <app-select
                    [options]="releaseOptions"
                    [value]="task.release_id || ''"
                    (valueChange)="updateRelease($event)"
                    placeholder="Select release..."
                  ></app-select>
                </div>
              }

              <div class="meta-group">
                <label class="meta-label">
                  Recurrence
                  @if (recurrenceLabel()) {
                    <span class="badge-mono text-cyan" style="margin-left: 6px; font-size: 0.65rem;">&#8635; {{ recurrenceLabel() }}</span>
                  }
                </label>
                <app-select
                  [options]="recurrenceRuleOptions"
                  [value]="task.recurrence_rule || 'none'"
                  (valueChange)="updateRecurrenceRule($event)"
                  placeholder="Does not repeat"
                ></app-select>
                @if (task.recurrence_rule === 'custom') {
                  <div style="display: flex; gap: 6px; margin-top: 6px;">
                    <input
                      type="number"
                      min="1"
                      max="365"
                      class="form-input"
                      style="width: 70px; padding: 4px 8px; font-size: 0.76rem;"
                      [ngModel]="task.recurrence_interval || 1"
                      (change)="updateRecurrenceCustom($any($event.target).value, task.recurrence_unit || 'weeks')"
                    />
                    <div style="flex: 1;">
                      <app-select
                        [options]="recurrenceUnitOptions"
                        [value]="task.recurrence_unit || 'weeks'"
                        (valueChange)="updateRecurrenceCustom(task.recurrence_interval || 1, $event)"
                        [compact]="true"
                      ></app-select>
                    </div>
                  </div>
                }
              </div>

              <div class="meta-group">
                <label class="meta-label">Priority</label>
                <app-select
                  [options]="priorityOptions"
                  [value]="task.priority || 'medium'"
                  (valueChange)="updatePriority($event)"
                  placeholder="Select priority..."
                ></app-select>
              </div>

              @if (task.type === 'bug' || (isReportedTask() && getReportCategory() === 'bug')) {
                <div class="meta-group">
                  <label class="meta-label">Severity</label>
                  <app-select
                    [options]="severityOptions"
                    [value]="task.severity || ''"
                    (valueChange)="updateSeverity($event)"
                    placeholder="Select severity..."
                  ></app-select>
                </div>

                <div class="meta-group">
                  <label class="meta-label">Reproducibility</label>
                  <app-select
                    [options]="reproducibilityOptions"
                    [value]="task.reproducibility || ''"
                    (valueChange)="updateReproducibility($event)"
                    placeholder="Select reproducibility..."
                  ></app-select>
                </div>
              }

              <div class="meta-group">
                <div class="label-with-hint">
                  <label class="meta-label">Assignee</label>
                  @if (assigneeLoadError()) {
                    <span class="member-load-error font-mono text-amber" title="Failed to load project members from server. Fallback options active.">
                      <i class="fi fi-rr-warning"></i> Members load issue
                    </span>
                  }
                </div>
                <app-select
                  [options]="assigneeOptions"
                  [value]="(!task.assignee || task.assignee === 'Self') ? 'Unassigned' : task.assignee"
                  (valueChange)="updateAssigneeFromSelect($event)"
                  placeholder="Select assignee..."
                ></app-select>
              </div>

              <div class="meta-group">
                <label class="meta-label">Reporter</label>
                <div class="meta-subval font-mono meta-user-pill">
                  <i class="fi fi-rr-user-add text-cyan"></i>
                  <span>{{ getReporterDisplayName(task.reporter) }}</span>
                </div>
              </div>

              <div class="meta-group">
                <label class="meta-label">Due Date</label>
                <app-date-picker
                  [value]="task.due_date || ''"
                  (valueChange)="updateDueDate($event)"
                  placeholder="Set due date..."
                ></app-date-picker>
              </div>

              <div class="meta-group">
                <label class="meta-label">Created Date</label>
                <div class="meta-subval font-mono">{{ formatDate(task.created_at) }}</div>
              </div>

              <div class="meta-group">
                <label class="meta-label">Last Updated</label>
                <div class="meta-subval font-mono text-cyan">{{ formatDate(task.updated_at || task.created_at) }}</div>
              </div>

              <div class="meta-actions">
                <button
                  class="btn btn-secondary btn-sm full-width"
                  [class.btn-copied]="taskShareService.lastCopiedTaskId() === task.id"
                  (click)="taskShareService.copyTaskShareLink(task, $event)"
                >
                  @if (taskShareService.lastCopiedTaskId() === task.id) {
                    <i class="fi fi-rr-check text-emerald"></i> Copied to Clipboard!
                  } @else {
                    <i class="fi fi-rr-share"></i> Copy Share Link
                  }
                </button>
              </div>

              <!-- Danger Zone Section for Destructive Actions -->
              @if (projectService.can('delete_task', task.project_id)) {
                <div class="danger-zone-section">
                  <div class="danger-zone-header">
                    <i class="fi fi-rr-triangle-warning text-rose"></i>
                    <span>DANGER ZONE</span>
                  </div>
                  <p class="danger-zone-desc">Move this task to Trash (Owners & Admins only).</p>
                  <button type="button" class="btn-destructive-action full-width" (click)="deleteTask()">
                    <i class="fi fi-rr-trash"></i>
                    <span>Delete Task</span>
                  </button>
                </div>
              }
            </div>
          </div>
        </div>
      </div>

      <!-- Lightbox Image Preview Modal -->
      @if (previewImageModal(); as fullImg) {
        <div class="lightbox-overlay" (click)="previewImageModal.set(null)">
          <div class="lightbox-card" (click)="$event.stopPropagation()">
            <div class="lightbox-header font-mono">
              <span class="text-muted">IMAGE PREVIEW</span>
              <button class="btn btn-ghost btn-xs close-btn" (click)="previewImageModal.set(null)">
                <i class="fi fi-rr-cross"></i>
              </button>
            </div>
            <div class="lightbox-body">
              <img [src]="fullImg" alt="Full size preview" />
            </div>
          </div>
        </div>
      }

      @if (confirmState(); as cs) {
        <app-confirm-modal
          [isOpen]="cs.open"
          [title]="cs.title"
          [message]="cs.message"
          confirmText="Delete"
          type="danger"
          (confirm)="handleConfirm()"
          (cancel)="confirmState.set(null)"
        />
      }
    </div>
  `,
  styles: [`
    .task-detail-overlay {
      position: fixed;
      inset: 0;
      top: 47px;
      z-index: 990;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      justify-content: flex-end;
      overflow: hidden;
    }

    .task-detail-panel {
      width: 50%;
      min-width: 520px;
      max-width: 900px;
      height: 100%;
      background: var(--bg-canvas);
      border-left: 1px solid var(--border-medium);
      box-shadow: -8px 0 32px rgba(0, 0, 0, 0.35);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: slideInRight 0.25s ease-out;
    }

    @keyframes slideInRight {
      from {
        transform: translateX(100%);
      }
      to {
        transform: translateX(0);
      }
    }

    .detail-nav-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.75rem 1.25rem;
      border-bottom: 1px solid var(--border-medium);
      background: var(--bg-surface);
      flex-shrink: 0;
    }
    .nav-left {
      display: flex;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .back-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 700;
    }

    .nav-right {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-shrink: 0;
    }
    .btn-close-page {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.35rem 0.75rem;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--text-main);
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-medium);
      border-radius: var(--radius-xs);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .btn-close-page:hover {
      background: rgba(244, 63, 94, 0.15);
      color: #f43f5e;
      border-color: rgba(244, 63, 94, 0.4);
    }

    .header-type-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .task-key-badge {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text-muted);
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      padding: 0.15rem 0.5rem;
      border-radius: var(--radius-xs);
    }
    .priority-badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 4px 0 4px;
      border-radius: var(--radius-xs);
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      border: 1px solid transparent;
    }
    .priority-badge.urgent { background: #fee2e2; color: #dc2626; border-color: #fca5a5; }
    .priority-badge.high { background: #fef3c7; color: #d97706; border-color: #fcd34d; }
    .priority-badge.medium { background: #e0f2fe; color: #0284c7; border-color: #7dd3fc; }
    .priority-badge.low { background: #f3f4f6; color: #4b5563; border-color: #d1d5db; }

    .project-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.75rem;
      padding: 0.15rem 0.55rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-medium);
      border-radius: var(--radius-xs);
      color: var(--text-main);
      font-weight: 600;
    }

    .detail-page-container {
      flex: 1;
      overflow-y: auto;
      padding: 1.25rem 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
      max-width: 1200px;
      margin: 0 auto;
      width: 100%;
      box-sizing: border-box;
    }

    .detail-title-block {
      margin-bottom: 0.35rem;
    }
    .task-title {
      font-size: 1.45rem;
      font-weight: 700;
      color: var(--text-main);
    }
    .app-report-badge {
      display: inline-flex !important;
      align-items: center !important;
      gap: 0.35rem !important;
      padding: 0.18rem 0.55rem !important;
      font-size: 0.65rem !important;
      font-weight: 800 !important;
      letter-spacing: 0.04em !important;
      text-transform: uppercase !important;
      border-radius: var(--radius-xs, 4px) !important;
      background: rgba(244, 63, 94, 0.2) !important;
      color: #f43f5e !important;
      border: 1px solid rgba(244, 63, 94, 0.5) !important;
      box-shadow: 0 1px 4px rgba(244, 63, 94, 0.2) !important;
      line-height: 1.2 !important;
      white-space: nowrap !important;
      vertical-align: middle !important;
      flex-shrink: 0 !important;
    }
    .app-report-badge i {
      font-size: 0.725rem !important;
      color: #f43f5e !important;
    }
    .task-title.editable-field {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.35rem 0.5rem;
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
    }
    .edit-hint-icon {
      font-size: 0.9rem;
      color: var(--text-subtle);
      opacity: 0.7;
      transition: var(--transition);
    }
    .task-title.editable-field:hover .edit-hint-icon {
      opacity: 1;
      color: var(--accent-cyan);
    }
    .inline-title-edit {
      width: 100%;
    }
    .inline-title-input {
      font-size: 1.35rem;
      font-weight: 700;
      padding: 0.45rem 0.75rem;
      width: 100%;
    }

    .detail-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 220px;
      gap: 1.15rem;
      align-items: start;
      min-width: 0;
      width: 100%;
    }

    @media (max-width: 1100px) {
      .detail-body {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .main-col {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
      min-width: 0;
      max-width: 100%;
    }

    .description-box, .labels-box, .attachments-box, .activity-section {
      padding: 1.15rem;
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
    }

    .section-heading-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.65rem;
    }
    .section-heading {
      font-size: 0.875rem;
      font-weight: 700;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .btn-ghost-edit {
      background: transparent;
      border: none;
      color: var(--text-subtle);
      font-size: 0.75rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.15rem 0.4rem;
      border-radius: var(--radius-xs);
      transition: var(--transition);
    }
    .btn-ghost-edit:hover {
      color: var(--text-main);
      background: var(--bg-surface-hover);
    }
    .editable-field {
      cursor: pointer;
      position: relative;
      transition: var(--transition);
    }
    .editable-field:hover {
      outline: 1px dashed var(--accent-cyan);
      outline-offset: 2px;
      border-radius: var(--radius-xs);
    }
    .desc-text {
      font-size: 0.9rem;
      color: var(--text-main);
      line-height: 1.6;
      background: var(--bg-canvas);
      padding: 0.85rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      min-width: 0;
      max-width: 100%;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .empty-desc {
      color: var(--text-subtle) !important;
      font-style: italic;
    }
    .inline-desc-edit {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .inline-desc-textarea {
      font-size: 0.875rem;
      line-height: 1.5;
    }
    .inline-edit-btn-row {
      display: flex;
      justify-content: flex-end;
      gap: 0.4rem;
    }
    .chips {
      display: flex;
      gap: 0.4rem;
      flex-wrap: wrap;
      padding: 0.2rem;
    }
    .chip {
      font-size: 0.75rem;
      color: var(--accent-cyan);
      background: rgba(6, 182, 212, 0.15);
      padding: 0.2rem 0.6rem;
      border-radius: var(--radius-sm);
      max-width: 100%;
      word-break: break-word;
      overflow-wrap: anywhere;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      display: inline-block;
    }
    .no-labels-text {
      font-size: 0.775rem;
      color: var(--text-subtle);
      font-style: italic;
    }
    .inline-labels-edit {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .inline-labels-input {
      font-size: 0.825rem;
      padding: 0.35rem 0.5rem;
    }
    .input-hint {
      font-size: 0.7rem;
      color: var(--text-subtle);
    }
    .attachment-count-badge {
      font-size: 0.7rem;
      background: rgba(6, 182, 212, 0.15);
      color: var(--accent-cyan);
      padding: 0.05rem 0.4rem;
      border-radius: var(--radius-full);
      margin-left: 0.25rem;
    }
    .detail-attachment-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
    }
    .detail-thumb-card {
      position: relative;
      width: 84px;
      height: 84px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-medium);
      overflow: hidden;
      background: var(--bg-canvas);
      cursor: pointer;
    }
    .detail-thumb-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .detail-thumb-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      opacity: 0;
      transition: var(--transition-fast);
    }
    .detail-thumb-card:hover .detail-thumb-overlay {
      opacity: 1;
    }
    .zoom-icon {
      color: #ffffff;
      font-size: 0.85rem;
    }
    .thumb-remove-btn {
      background: rgba(244, 63, 94, 0.85);
      border: none;
      color: #ffffff;
      width: 22px;
      height: 22px;
      border-radius: var(--radius-xs);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.7rem;
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .thumb-remove-btn:hover {
      background: #f43f5e;
    }
    .empty-attachments {
      padding: 0.85rem;
      text-align: center;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      color: var(--text-subtle);
      font-size: 0.775rem;
      border: 1px dashed var(--border-subtle);
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
    }
    .clickable-dropzone {
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .clickable-dropzone:hover {
      border-color: var(--accent-cyan);
      color: var(--text-main);
    }

    .lightbox-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.75);
      backdrop-filter: blur(4px);
      z-index: 2500;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
    }
    .lightbox-card {
      max-width: 90vw;
      max-height: 90vh;
      background: var(--bg-surface);
      border: 1px solid var(--border-medium);
      border-radius: var(--radius-xs);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .lightbox-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 0.85rem;
      border-bottom: 1px solid var(--border-subtle);
      font-size: 0.75rem;
    }
    .lightbox-body {
      padding: 0.5rem;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      max-height: calc(90vh - 50px);
    }
    .lightbox-body img {
      max-width: 100%;
      max-height: 80vh;
      object-fit: contain;
      border-radius: var(--radius-xs);
    }

    /* Activity Section & Tabs */
    .activity-section {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .activity-tab-bar {
      display: flex;
      gap: 0.5rem;
      border-bottom: 1px solid var(--border-subtle);
      padding-bottom: 0.4rem;
    }
    .activity-tab-btn {
      background: transparent;
      border: none;
      padding: 0.35rem 0.75rem;
      font-size: 0.775rem;
      font-weight: 600;
      color: var(--text-muted);
      cursor: pointer;
      border-radius: var(--radius-xs);
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      transition: var(--transition-fast);
    }
    .activity-tab-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-main);
    }
    .activity-tab-btn.active {
      background: var(--bg-surface-subtle);
      color: var(--accent-cyan);
      border: 1px solid var(--border-subtle);
    }
    .activity-badge {
      font-size: 0.7rem;
      background: rgba(6, 182, 212, 0.15);
      color: var(--accent-cyan);
      padding: 0.05rem 0.4rem;
      border-radius: var(--radius-full);
    }
    .tab-pane {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      width: 100%;
    }
    .add-comment-box {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 100%;
      border: 1px dashed transparent;
      border-radius: var(--radius-xs);
      padding: 0.25rem;
      transition: var(--transition-fast);
    }
    .add-comment-box.drag-over {
      border-color: var(--accent-cyan);
      background: rgba(56, 189, 248, 0.08);
    }
    .comment-input {
      font-size: 0.85rem;
      resize: vertical;
      width: 100%;
      box-sizing: border-box;
      min-height: 60px;
    }
    .comment-previews-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.25rem 0;
    }
    .comment-preview-card {
      position: relative;
      width: 60px;
      height: 60px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-medium);
      overflow: hidden;
      background: var(--bg-canvas);
    }
    .comment-preview-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .remove-comment-img {
      position: absolute;
      top: 2px;
      right: 2px;
      background: rgba(244, 63, 94, 0.9);
      border: none;
      color: #ffffff;
      width: 18px;
      height: 18px;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.65rem;
      cursor: pointer;
    }
    .remove-comment-img:hover {
      background: #f43f5e;
    }
    .comment-btn-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      width: 100%;
    }
    .attach-img-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      color: var(--text-muted);
      font-weight: 600;
      padding: 0.25rem 0.55rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface-subtle);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .attach-img-btn:hover {
      color: var(--accent-cyan);
      background: var(--bg-surface-hover);
      border-color: var(--border-medium);
    }
    .attachment-badge {
      background: var(--accent-cyan);
      color: #000000;
      font-size: 0.65rem;
      padding: 0.05rem 0.35rem;
      border-radius: 10px;
      font-weight: 700;
    }

    .comment-attached-images {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }
    .comment-img-card {
      position: relative;
      width: 96px;
      height: 96px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-medium);
      overflow: hidden;
      background: var(--bg-canvas);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .comment-img-card:hover {
      border-color: var(--accent-cyan);
      transform: translateY(-1px);
    }
    .comment-img-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .img-hover-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 0.85rem;
      opacity: 0;
      transition: var(--transition-fast);
    }
    .comment-img-card:hover .img-hover-overlay {
      opacity: 1;
    }
    .comments-list {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      width: 100%;
    }
    .load-more-comments-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.65rem 0.85rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      margin-top: 0.25rem;
      flex-wrap: wrap;
    }
    .comments-count-info {
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    .load-more-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .load-more-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      color: var(--accent-cyan);
      border-color: rgba(6, 182, 212, 0.3);
    }
    .load-more-btn:hover {
      background: rgba(6, 182, 212, 0.15);
      border-color: var(--accent-cyan);
    }
    .show-all-btn {
      color: var(--text-subtle);
    }
    .show-all-btn:hover {
      color: var(--text-main);
    }
    .edit-textarea {
      width: 100%;
      box-sizing: border-box;
    }
    .empty-activity {
      padding: 1.5rem 1rem;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.4rem;
      color: var(--text-subtle);
      font-size: 0.825rem;
      border: 1px dashed var(--border-subtle);
      border-radius: var(--radius-md);
    }
    /* Activity Timeline Styles */
    .activity-timeline-container {
      padding: 0.5rem 0.2rem;
    }
    .activity-timeline {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      padding-left: 1.75rem;
    }
    .activity-timeline::before {
      content: '';
      position: absolute;
      left: 13px;
      top: 14px;
      bottom: 14px;
      width: 2px;
      background: linear-gradient(
        180deg,
        var(--accent-cyan) 0%,
        var(--border-subtle) 30%,
        var(--border-subtle) 90%,
        transparent 100%
      );
      opacity: 0.5;
    }
    .activity-item {
      position: relative;
      display: flex;
      flex-direction: column;
    }
    .activity-node {
      position: absolute;
      left: -1.75rem;
      top: 10px;
      transform: translateX(-50%);
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.75rem;
      z-index: 2;
      background: var(--bg-surface);
      border: 2px solid var(--border-subtle);
      box-shadow: 0 0 0 3px var(--bg-canvas);
      transition: all 0.2s ease;
    }
    .activity-node.created, .activity-node.status {
      border-color: rgba(6, 182, 212, 0.6);
      color: var(--accent-cyan);
      background: rgba(6, 182, 212, 0.12);
    }
    .activity-node.assignee {
      border-color: rgba(168, 85, 247, 0.6);
      color: #a855f7;
      background: rgba(168, 85, 247, 0.12);
    }
    .activity-node.priority {
      border-color: rgba(245, 158, 11, 0.6);
      color: #f59e0b;
      background: rgba(245, 158, 11, 0.12);
    }
    .activity-node.title, .activity-node.description {
      border-color: rgba(59, 130, 246, 0.6);
      color: #3b82f6;
      background: rgba(59, 130, 246, 0.12);
    }
    .activity-node.due_date {
      border-color: rgba(16, 185, 129, 0.6);
      color: #10b981;
      background: rgba(16, 185, 129, 0.12);
    }
    .activity-node.comment {
      border-color: rgba(99, 102, 241, 0.6);
      color: #6366f1;
      background: rgba(99, 102, 241, 0.12);
    }
    .activity-card {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      padding: 0.65rem 0.85rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      transition: all 0.15s ease;
    }
    .activity-card:hover {
      border-color: rgba(6, 182, 212, 0.3);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }
    .activity-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .activity-meta-left {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .action-badge {
      font-size: 0.65rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      padding: 0.15rem 0.5rem;
      border-radius: 4px;
      text-transform: uppercase;
      line-height: 1;
      display: inline-flex;
      align-items: center;
    }
    .action-badge.created, .action-badge.status {
      background: rgba(6, 182, 212, 0.12);
      color: var(--accent-cyan);
      border: 1px solid rgba(6, 182, 212, 0.3);
    }
    .action-badge.assignee {
      background: rgba(168, 85, 247, 0.12);
      color: #a855f7;
      border: 1px solid rgba(168, 85, 247, 0.3);
    }
    .action-badge.priority {
      background: rgba(245, 158, 11, 0.12);
      color: #f59e0b;
      border: 1px solid rgba(245, 158, 11, 0.3);
    }
    .action-badge.title, .action-badge.description {
      background: rgba(59, 130, 246, 0.12);
      color: #3b82f6;
      border: 1px solid rgba(59, 130, 246, 0.3);
    }
    .action-badge.due_date {
      background: rgba(16, 185, 129, 0.12);
      color: #10b981;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .action-badge.comment {
      background: rgba(99, 102, 241, 0.12);
      color: #6366f1;
      border: 1px solid rgba(99, 102, 241, 0.3);
    }
    .activity-user {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.775rem;
      font-weight: 600;
      color: var(--text-main);
    }
    .activity-user i {
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    .activity-time {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      font-size: 0.7rem;
      color: var(--text-muted);
    }
    .activity-time i {
      font-size: 0.7rem;
    }
    .activity-details-box {
      display: flex;
      align-items: flex-start;
      gap: 0.4rem;
      font-size: 0.775rem;
      color: var(--text-muted);
      background: var(--bg-surface);
      padding: 0.45rem 0.65rem;
      border-radius: var(--radius-xs);
      border-left: 2px solid var(--accent-cyan);
      word-break: break-word;
    }
    .activity-details-box i {
      font-size: 0.75rem;
      margin-top: 2px;
      color: var(--accent-cyan);
      flex-shrink: 0;
    }
    .activity-transition-flow {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .state-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.55rem;
      border-radius: var(--radius-xs);
      font-size: 0.725rem;
      font-weight: 600;
    }
    .state-pill.old-state {
      background: var(--bg-canvas);
      color: var(--text-muted);
      border: 1px dashed var(--border-subtle);
    }
    .state-pill.new-state {
      background: rgba(6, 182, 212, 0.12);
      color: var(--accent-cyan);
      border: 1px solid rgba(6, 182, 212, 0.35);
    }
    .flow-arrow {
      font-size: 0.7rem;
      color: var(--text-subtle);
    }
    .history-meta {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      font-size: 0.725rem;
      color: var(--text-muted);
    }
    .user-name, .time-stamp {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
    .comment-item {
      display: flex;
      gap: 0.75rem;
      padding: 0.85rem;
      background: var(--bg-surface);
    }
    .comment-avatar {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: rgba(6, 182, 212, 0.15);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--accent-cyan);
      font-size: 0.85rem;
      flex-shrink: 0;
    }
    .comment-content {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      flex: 1;
    }
    .comment-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.775rem;
    }
    .meta-left {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .author {
      font-weight: 600;
      color: var(--text-main);
    }
    .time {
      color: var(--text-subtle);
      font-size: 0.725rem;
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .edited-tag {
      font-style: italic;
      color: var(--text-subtle);
      opacity: 0.8;
    }
    .comment-actions {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .btn-action-icon {
      background: transparent;
      border: none;
      color: var(--text-subtle);
      cursor: pointer;
      padding: 0.15rem 0.35rem;
      border-radius: var(--radius-sm);
      font-size: 0.8rem;
      transition: var(--transition);
    }
    .btn-action-icon:hover {
      color: var(--text-main);
      background: var(--bg-surface-hover);
    }
    .text-rose { color: var(--accent-rose) !important; }
    .text-rose:hover { background: rgba(244, 63, 94, 0.15) !important; }

    .text {
      font-size: 0.875rem;
      color: var(--text-main);
      line-height: 1.45;
      white-space: pre-wrap;
    }
    .inline-edit-box {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      margin-top: 0.2rem;
    }
    .comment-edit-error {
      font-size: 0.725rem;
      margin-top: 0.15rem;
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .edit-textarea {
      font-size: 0.85rem;
    }
    .edit-btn-row {
      display: flex;
      justify-content: flex-end;
      gap: 0.4rem;
    }
    .btn-xs {
      padding: 0.2rem 0.55rem;
      font-size: 0.75rem;
    }

    /* Metadata Sidebar Column */
    .meta-col {
      padding: 1.15rem;
      display: flex;
      flex-direction: column;
      gap: 0.95rem;
    }
    .meta-group {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .meta-label {
      font-size: 0.675rem;
      font-weight: 700;
      color: var(--text-subtle);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .meta-val {
      font-size: 0.875rem;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    .meta-subval {
      font-size: 0.775rem;
      color: var(--text-muted);
    }
    .meta-user-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.25rem 0.5rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      font-weight: 600;
      color: var(--text-main);
    }
    .meta-input {
      font-size: 0.825rem;
      padding: 0.35rem 0.5rem;
      height: 32px;
    }
    .full-width {
      width: 100%;
    }
    .meta-actions {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 0.35rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }
    .danger-zone-section {
      margin-top: 0.75rem;
      padding: 0.75rem;
      border: 1px solid rgba(244, 63, 94, 0.35);
      background: rgba(244, 63, 94, 0.04);
      border-radius: var(--radius-xs);
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .danger-zone-header {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.65rem;
      font-weight: 700;
      color: #f43f5e;
      letter-spacing: 0.05em;
      font-family: var(--font-mono);
    }
    .danger-zone-desc {
      font-size: 0.7rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.3;
    }
    .btn-destructive-action {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      width: 100%;
      padding: 0.45rem 0.75rem;
      font-family: var(--font-mono);
      font-size: 0.8rem;
      font-weight: 600;
      color: #f43f5e;
      background: rgba(244, 63, 94, 0.08);
      border: 1px solid rgba(244, 63, 94, 0.5);
      border-radius: var(--radius-xs);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .btn-destructive-action:hover {
      background: #f43f5e;
      color: #ffffff;
      border-color: #f43f5e;
      box-shadow: 0 2px 8px rgba(244, 63, 94, 0.3);
    }

    .parent-key-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.15rem 0.45rem;
      border-radius: var(--radius-xs);
      font-size: 0.725rem;
      font-weight: 700;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      color: var(--accent-cyan);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .parent-key-badge:hover {
      border-color: var(--accent-cyan);
      background: rgba(6, 182, 212, 0.1);
    }

    .sub-items-box {
      padding: 1rem;
      border-radius: var(--radius-xs);
      background: var(--bg-surface);
      border: 1px solid var(--border-medium);
      margin-bottom: 1rem;
    }
    .child-tasks-list {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      margin-top: 0.75rem;
    }
    .child-task-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.75rem;
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .child-task-item:hover {
      border-color: var(--accent-cyan);
      background: var(--bg-canvas);
    }
    .child-item-left {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      overflow: hidden;
    }
    .child-key {
      font-size: 0.725rem;
      font-weight: 700;
    }
    .child-title {
      font-size: 0.8rem;
      color: var(--text-main);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .child-status-pill {
      font-size: 0.675rem;
      padding: 0.15rem 0.45rem;
      border-radius: var(--radius-xs);
      background: var(--bg-canvas);
      border: 1px solid var(--border-subtle);
      color: var(--text-muted);
    }

    /* Mobile Page Optimizations */
    @media (max-width: 768px) {
      .task-detail-panel {
        width: 100%;
        min-width: 100%;
        max-width: 100%;
        border-left: none;
      }
      .detail-nav-bar {
        padding: 0.5rem 0.75rem;
      }
      .detail-page-container {
        padding: 0.75rem;
        padding-bottom: 5.5rem;
      }
      .detail-body {
        grid-template-columns: 1fr;
        gap: 1rem;
      }
      .meta-col {
        order: 1;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.6rem 0.75rem;
        padding: 0.85rem;
      }
      .meta-actions, .danger-zone-section {
        grid-column: 1 / -1;
      }
      .main-col {
        order: 2;
      }
      .task-title {
        font-size: 1.15rem;
      }
      .inline-title-input {
        font-size: 1.15rem;
      }
    }
  `]
})
export class TaskDetailModalComponent implements OnInit, OnDestroy {
  @Input() task!: Task;
  @Output() close = new EventEmitter<void>();
  @Output() editTask = new EventEmitter<Task>();
  @Output() selectTask = new EventEmitter<Task>();

  parentTask = computed(() => {
    const parentId = this.task?.parent_id;
    if (!parentId) return undefined;
    return this.taskService.tasks().find(t => t.id === parentId);
  });

  childTasks = computed(() => {
    const taskId = this.task?.id;
    if (!taskId) return [];
    return this.taskService.tasks().filter(t => t.parent_id === taskId);
  });

  subtaskProgress = computed(() => {
    const taskId = this.task?.id;
    if (!taskId) return { completed: 0, total: 0, percent: 0 };
    return this.taskService.getSubtaskProgress(taskId);
  });

  taskDependencies = computed(() => {
    const taskId = this.task?.id;
    if (!taskId) return [];
    return this.taskService.getDependenciesForTask(taskId);
  });

  isBlocked = computed(() => {
    const taskId = this.task?.id;
    if (!taskId) return false;
    return this.taskService.isTaskBlocked(taskId);
  });

  newRelationType: TaskRelationType = 'depends_on';
  newDependencyTargetId: string = '';

  readonly relationTypeOptions: SelectOption[] = [
    { value: 'blocks', label: 'Blocks' },
    { value: 'blocked_by', label: 'Blocked by' },
    { value: 'depends_on', label: 'Depends on' },
    { value: 'related_to', label: 'Related to' },
    { value: 'duplicate_of', label: 'Duplicate of' }
  ];

  get dependencyTargetOptions(): SelectOption[] {
    if (!this.task) return [];
    return this.taskService.tasks()
      .filter(t => t.project_id === this.task.project_id && t.id !== this.task.id)
      .map(t => ({
        value: t.id,
        label: `[${this.getTaskKeyStr(t)}] ${t.title}`
      }));
  }

  async addDependency() {
    if (!this.task?.id || !this.newDependencyTargetId) return;
    await this.taskService.addTaskDependency(this.task.id, this.newDependencyTargetId, this.newRelationType);
    this.newDependencyTargetId = '';
  }

  async removeDependency(dependencyId: string, event: Event) {
    event.stopPropagation();
    await this.taskService.removeTaskDependency(dependencyId);
  }

  // --- Estimation & Time Tracking ---

  manualLogHoursInput: number | null = null;

  getDisplayRemainingHours(): number {
    if (!this.task) return 0;
    if (this.task.remaining_hours !== undefined && this.task.remaining_hours !== null) {
      return Number(this.task.remaining_hours);
    }
    return Math.max(0, Math.round((Number(this.task.estimated_hours || 0) - Number(this.task.logged_hours || 0)) * 100) / 100);
  }

  getEffortProgressPercent(): number {
    const est = Number(this.task?.estimated_hours || 0);
    if (est <= 0) return 0;
    const logged = Number(this.task?.logged_hours || 0);
    return Math.min(100, Math.round((logged / est) * 100));
  }

  isOverEstimate(): boolean {
    const est = Number(this.task?.estimated_hours || 0);
    const logged = Number(this.task?.logged_hours || 0);
    return est > 0 && logged > est;
  }

  async updateEffortField(field: 'story_points' | 'estimated_hours' | 'remaining_hours' | 'logged_hours', rawVal: string) {
    const num = rawVal === '' || rawVal === null || rawVal === undefined ? undefined : Number(rawVal);
    if (num !== undefined && (isNaN(num) || num < 0)) return;
    const updates: Partial<Task> = { [field]: num };
    if (field === 'estimated_hours' && (this.task.remaining_hours === undefined || this.task.remaining_hours === null) && num !== undefined) {
      updates.remaining_hours = Math.max(0, Math.round((num - Number(this.task.logged_hours || 0)) * 100) / 100);
    }
    await this.safeUpdateTask(updates);
  }

  isTimerActiveForThisTask(): boolean {
    return !!this.timeTrackerService && this.timeTrackerService.activeTaskId() === this.task?.id && this.timeTrackerService.state() !== 'idle';
  }

  isTimerRunningForThisTask(): boolean {
    return !!this.timeTrackerService && this.timeTrackerService.activeTaskId() === this.task?.id && this.timeTrackerService.state() === 'running';
  }

  isTimerPausedForThisTask(): boolean {
    return !!this.timeTrackerService && this.timeTrackerService.activeTaskId() === this.task?.id && this.timeTrackerService.state() === 'paused';
  }

  formatTimerSeconds(): string {
    if (!this.timeTrackerService) return '00:00:00';
    return this.timeTrackerService.formatDuration(this.timeTrackerService.elapsedSeconds());
  }

  startTimer() {
    if (!this.task?.id || !this.timeTrackerService) return;
    this.timeTrackerService.start(this.task.id);
  }

  pauseTimer() {
    this.timeTrackerService?.pause();
  }

  async stopAndLogTimer() {
    if (!this.timeTrackerService) return;
    const { loggedHoursAdded } = await this.timeTrackerService.stop();
    if (loggedHoursAdded > 0) {
      const fresh = this.taskService.tasks().find(t => t.id === this.task.id);
      if (fresh) this.task = fresh;
      this.taskShareService.showToast(`Logged ${loggedHoursAdded}h from timer.`);
    }
  }

  async logManualHours() {
    if (!this.task?.id || !this.manualLogHoursInput || this.manualLogHoursInput <= 0) return;
    const added = Number(this.manualLogHoursInput);
    const updated = await this.taskService.logTaskHours(this.task.id, added);
    if (updated) {
      this.task = updated;
      this.taskShareService.showToast(`Logged ${added}h on task.`);
    }
    this.manualLogHoursInput = null;
  }

  // --- Custom Fields ---

  readonly Number = Number;

  get projectCustomFields(): CustomFieldDefinition[] {
    if (!this.task) return [];
    const proj = this.projectService.projects().find(p => p.id === this.task.project_id);
    return proj?.custom_fields || [];
  }

  getCustomFieldValue(fieldId: string): any {
    return this.task?.custom_field_values?.[fieldId];
  }

  isCustomMultiSelected(fieldId: string, option: string): boolean {
    const val = this.getCustomFieldValue(fieldId);
    return Array.isArray(val) && val.includes(option);
  }

  async toggleCustomMultiSelect(fieldId: string, option: string) {
    const val = this.getCustomFieldValue(fieldId);
    const arr = Array.isArray(val) ? [...val] : [];
    const idx = arr.indexOf(option);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(option);
    await this.updateCustomFieldValue(fieldId, arr);
  }

  async updateCustomFieldValue(fieldId: string, value: any) {
    const nextValues = { ...(this.task?.custom_field_values || {}), [fieldId]: value };
    await this.safeUpdateTask({ custom_field_values: nextValues });
  }

  // --- Structured Acceptance Criteria ---

  newAcceptanceCriterionText = '';

  acceptanceCriteriaProgress(): { completed: number; total: number; percent: number } {
    const list = this.task?.acceptance_criteria || [];
    const total = list.length;
    if (total === 0) return { completed: 0, total: 0, percent: 0 };
    const completed = list.filter(c => c.completed).length;
    return { completed, total, percent: Math.round((completed / total) * 100) };
  }

  async addAcceptanceCriterion() {
    const text = this.newAcceptanceCriterionText.trim();
    if (!text) return;
    const next: AcceptanceCriterion[] = [
      ...(this.task?.acceptance_criteria || []),
      { id: crypto.randomUUID(), text, completed: false }
    ];
    this.newAcceptanceCriterionText = '';
    await this.safeUpdateTask({ acceptance_criteria: next });
  }

  async toggleAcceptanceCriterion(id: string) {
    const next = (this.task?.acceptance_criteria || []).map(c =>
      c.id === id ? { ...c, completed: !c.completed } : c
    );
    await this.safeUpdateTask({ acceptance_criteria: next });
  }

  async removeAcceptanceCriterion(id: string) {
    const next = (this.task?.acceptance_criteria || []).filter(c => c.id !== id);
    await this.safeUpdateTask({ acceptance_criteria: next });
  }

  // --- GitHub / GitLab Integration ---

  parsedRepo() {
    if (!this.task) return null;
    const proj = this.projectService.projects().find(p => p.id === this.task.project_id);
    return parseRepositoryUrl(proj?.repository_url);
  }

  gitBranchUrl(): string | null {
    return buildBranchUrl(this.parsedRepo(), this.task?.git_links?.branch);
  }

  gitPrUrl(): string | null {
    return this.task?.git_links?.pr_url || buildPrUrl(this.parsedRepo(), this.task?.git_links?.pr_number);
  }

  gitCommitUrl(): string | null {
    return this.task?.git_links?.commit_url || buildCommitUrl(this.parsedRepo(), this.task?.git_links?.commit_sha);
  }

  autoMoveDoneOnPrMerge = true;

  async updateGitField(field: keyof TaskGitLinks, value: string) {
    const next: TaskGitLinks = {
      ...(this.task?.git_links || {}),
      [field]: value && value.trim() !== '' && value !== 'none' ? value.trim() : undefined
    };
    const updates: Partial<Task> = { git_links: next };
    if (field === 'pr_status' && value === 'merged' && this.autoMoveDoneOnPrMerge && !this.task?.completed) {
      updates.status = 'Done';
      updates.completed = true;
      this.taskShareService.showToast('PR merged — task automatically moved to Done!');
    }
    await this.safeUpdateTask(updates);
  }

  async applySuggestedBranch() {
    if (!this.task) return;
    const key = this.getTaskKeyStr(this.task);
    const branch = suggestBranchName(key, this.task.type, this.task.title);
    await this.updateGitField('branch', branch);
  }

  async copyGitCheckoutCmd() {
    const branch = this.task?.git_links?.branch;
    if (!branch) return;
    await copyToClipboard(`git checkout -b ${branch}`);
    this.taskShareService.showToast(`Copied: git checkout -b ${branch}`);
  }

  hasCiCdSummary(): boolean {
    const g = this.task?.git_links;
    return !!(g?.ci_provider || g?.build_status || g?.test_status || g?.deployment_status);
  }

  formatCiProvider(provider?: string): string {
    if (provider === 'github_actions') return 'GitHub Actions';
    if (provider === 'gitlab_ci') return 'GitLab CI';
    if (provider === 'jenkins') return 'Jenkins';
    if (provider === 'azure_devops') return 'Azure DevOps';
    return provider || '';
  }

  get parentOptions(): SelectOption[] {
    if (!this.task) return [];
    const projectTasks = this.taskService.tasks().filter(t => t.project_id === this.task.project_id);
    const validParents = this.taskService.getValidParentOptions(projectTasks, this.task.type, this.task.id);
    const options: SelectOption[] = [
      { value: '', label: 'None (Top Level)', icon: 'fi fi-rr-cross-small' }
    ];
    validParents.forEach(p => {
      const key = this.getTaskKeyStr(p);
      options.push({
        value: p.id,
        label: `[${key}] ${p.title}`,
        icon: p.type === 'epic' ? 'fi fi-rr-rocket text-amber' : p.type === 'story' ? 'fi fi-rr-book-alt text-cyan' : 'fi fi-rr-checkbox text-cyan'
      });
    });
    return options;
  }

  navigateToTask(targetTask: Task) {
    if (!targetTask) return;
    this.task = targetTask;
    this.refreshHistory();
    this.loadComments(1, false);
    this.selectTask.emit(targetTask);
  }

  get releaseOptions(): SelectOption[] {
    if (!this.task || !this.planningService) return [];
    const rels = this.planningService.getReleasesForProject(this.task.project_id);
    return [
      { value: '', label: 'None', icon: 'fi fi-rr-cross-small' },
      ...rels.map(r => ({ value: r.id, label: r.name, icon: 'fi fi-rr-tags text-cyan' }))
    ];
  }

  async updateRelease(newReleaseId: string) {
    await this.safeUpdateTask({ release_id: newReleaseId || undefined });
  }

  get sprintOptions(): SelectOption[] {
    if (!this.task || !this.planningService) return [];
    const sprints = this.planningService.getSprintsForProject(this.task.project_id)
      .filter(s => s.status !== 'completed' || s.id === this.task.sprint_id);
    const options: SelectOption[] = [
      { value: '', label: 'Backlog (No Sprint)', icon: 'fi fi-rr-cross-small' }
    ];
    sprints.forEach(s => {
      options.push({
        value: s.id,
        label: s.status === 'active' ? `${s.name} (Active)` : s.name,
        icon: 'fi fi-rr-refresh text-cyan'
      });
    });
    return options;
  }

  async updateSprint(newSprintId: string) {
    const sprintValue = newSprintId || undefined;
    await this.safeUpdateTask({ sprint_id: sprintValue });
  }

  readonly recurrenceRuleOptions: SelectOption[] = [
    { value: 'none', label: 'Does not repeat' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'custom', label: 'Custom...' }
  ];

  readonly recurrenceUnitOptions: SelectOption[] = [
    { value: 'days', label: 'Days' },
    { value: 'weeks', label: 'Weeks' },
    { value: 'months', label: 'Months' }
  ];

  recurrenceLabel(): string {
    if (!this.task) return '';
    return formatRecurrenceLabel(this.task.recurrence_rule, this.task.recurrence_interval, this.task.recurrence_unit);
  }

  async updateRecurrenceRule(rule: string) {
    const r = (rule || 'none') as RecurrenceRule;
    await this.safeUpdateTask({
      recurrence_rule: r === 'none' ? undefined : r,
      recurrence_interval: r === 'custom' ? (this.task.recurrence_interval || 1) : 1,
      recurrence_unit: r === 'custom' ? (this.task.recurrence_unit || 'weeks') : undefined
    });
  }

  async updateRecurrenceCustom(interval: string | number, unit: string) {
    const n = Math.max(1, Math.floor(Number(interval) || 1));
    await this.safeUpdateTask({
      recurrence_rule: 'custom',
      recurrence_interval: n,
      recurrence_unit: (unit || 'weeks') as RecurrenceUnit
    });
  }

  get milestoneOptions(): SelectOption[] {
    if (!this.task || !this.planningService) return [];
    const milestones = this.planningService.getMilestonesForProject(this.task.project_id);
    const options: SelectOption[] = [
      { value: '', label: 'None (Unscheduled)', icon: 'fi fi-rr-cross-small' }
    ];
    milestones.forEach(m => {
      options.push({
        value: m.id,
        label: m.title,
        icon: 'fi fi-rr-flag text-cyan'
      });
    });
    return options;
  }

  async updateMilestone(newMilestoneId: string) {
    const milestoneValue = newMilestoneId || undefined;
    await this.safeUpdateTask({ milestone_id: milestoneValue });
  }

  async updateParentTask(newParentId: string) {
    const parentIdValue = newParentId || undefined;
    await this.safeUpdateTask({ parent_id: parentIdValue });
  }

  modalZIndex = 2000;
  private readonly modalId = 'task-detail-modal-' + Math.random().toString(36).substring(2, 9);

  comments = signal<TaskComment[]>([]);
  commentsPage = signal<number>(1);
  commentsPageSize = signal<number>(20);
  totalCommentsCount = signal<number>(0);
  hasMoreComments = signal<boolean>(false);
  loadingComments = signal<boolean>(false);
  remainingCommentsCount = computed(() => Math.max(0, this.totalCommentsCount() - this.comments().length));

  async loadComments(page: number = 1, append: boolean = false): Promise<void> {
    if (!this.task?.id) return;
    this.loadingComments.set(true);
    try {
      const res = await this.taskService.loadCommentsPaginated(this.task.id, page, this.commentsPageSize());
      if (append) {
        this.comments.update(list => {
          const existingIds = new Set(list.map(c => c.id));
          const newItems = res.comments.filter(c => !existingIds.has(c.id));
          return [...list, ...newItems];
        });
      } else {
        this.comments.set(res.comments);
      }
      this.commentsPage.set(res.page);
      this.totalCommentsCount.set(res.totalCount);
      this.hasMoreComments.set(res.hasMore);
    } catch (err) {
      console.error('[TaskDetailModal] Error loading comments:', err);
    } finally {
      this.loadingComments.set(false);
    }
  }

  async loadMoreComments(): Promise<void> {
    if (this.loadingComments() || !this.hasMoreComments()) return;
    await this.loadComments(this.commentsPage() + 1, true);
  }

  async showAllComments(): Promise<void> {
    if (this.loadingComments() || !this.hasMoreComments()) return;
    this.loadingComments.set(true);
    try {
      const res = await this.taskService.loadCommentsPaginated(this.task.id, 1, 1000, true);
      this.comments.set(res.comments);
      this.commentsPage.set(1);
      this.totalCommentsCount.set(res.totalCount);
      this.hasMoreComments.set(false);
    } catch (err) {
      console.error('[TaskDetailModal] Error showing all comments:', err);
    } finally {
      this.loadingComments.set(false);
    }
  }

  statusHistory = signal<TaskStatusHistory[]>([]);
  activeTab = signal<'timeline' | 'comments' | 'history'>('comments');

  unifiedTimeline = computed(() => {
    const items: Array<{ id: string; timestamp: number; timeLabel: string; actor: string; summary: string; icon: string }> = [];

    const fmtTime = (iso?: string) => {
      if (!iso) return '--:--';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '--:--';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    };

    const iconForAction = (type?: string): string => {
      switch (type) {
        case 'priority': return 'fi fi-rr-flag text-amber';
        case 'status': return 'fi fi-rr-refresh text-cyan';
        case 'assignee': return 'fi fi-rr-user text-cyan';
        case 'attachment': return 'fi fi-rr-clip text-emerald';
        case 'git_link': return 'fi fi-brands-github text-cyan';
        case 'dependency': return 'fi fi-rr-link-alt text-amber';
        case 'effort': return 'fi fi-rr-stopwatch text-emerald';
        case 'comment': return 'fi fi-rr-comment-alt text-cyan';
        default: return 'fi fi-rr-bullet text-muted';
      }
    };

    for (const h of this.statusHistory()) {
      if (h.action_type === 'comment') continue; // comments merged directly below with full text
      const ts = h.created_at ? new Date(h.created_at).getTime() : 0;
      const summary = h.details || (h.from_status ? `changed status from ${h.from_status} to ${h.to_status}` : `set status to ${h.to_status}`);
      items.push({
        id: 'h-' + h.id,
        timestamp: ts,
        timeLabel: fmtTime(h.created_at),
        actor: this.resolveHistoryActor(h.changed_by),
        summary,
        icon: iconForAction(h.action_type)
      });
    }

    for (const c of this.comments()) {
      const ts = c.created_at ? new Date(c.created_at).getTime() : 0;
      const preview = c.content.length > 90 ? c.content.slice(0, 87) + '...' : c.content;
      items.push({
        id: 'c-' + c.id,
        timestamp: ts,
        timeLabel: fmtTime(c.created_at),
        actor: c.author_name || 'User',
        summary: `commented: "${preview}"`,
        icon: 'fi fi-rr-comment-alt-middle text-cyan'
      });
    }

    return items.sort((a, b) => a.timestamp - b.timestamp);
  });

  private resolveHistoryActor(changedBy?: string): string {
    if (!changedBy) return 'System';
    const current = this.authService.user();
    if (current && changedBy === current.id) {
      return this.authService.userName() || current.email?.split('@')[0] || 'You';
    }
    return changedBy;
  }
  newCommentText = '';

  getCommentSegments(content: string) {
    return splitCommentWithMentions(content);
  }

  mentionSuggestions(): string[] {
    const q = getActiveMentionQuery(this.newCommentText);
    if (q === null) return [];
    const lower = q.toLowerCase();
    const candidates = (this.assigneeOptions || [])
      .map(o => o.label)
      .filter(name => name && name.toLowerCase() !== 'unassigned');
    return candidates.filter(name => name.toLowerCase().includes(lower)).slice(0, 6);
  }

  selectMention(memberName: string) {
    this.newCommentText = applyMentionCompletion(this.newCommentText, memberName);
  }

  editingCommentId = signal<string | null>(null);
  editingCommentOriginalText = '';
  editText = '';
  isSavingCommentId = signal<string | null>(null);
  commentEditError = signal<string | null>(null);

  // Inline edit state
  previewImageModal = signal<string | null>(null);
  isEditingTitle = signal<boolean>(false);
  titleInputText = '';

  isEditingDesc = signal<boolean>(false);
  descInputText = '';

  isEditingLabels = signal<boolean>(false);
  labelsInputText = '';

  priorityOptions: SelectOption[] = [
    { value: 'urgent', label: 'Urgent', icon: 'fi fi-rr-exclamation text-rose' },
    { value: 'high', label: 'High', icon: 'fi fi-rr-arrow-up text-amber' },
    { value: 'medium', label: 'Medium', icon: 'fi fi-rr-minus text-cyan' },
    { value: 'low', label: 'Low', icon: 'fi fi-rr-arrow-down text-subtle' }
  ];

  typeOptions: SelectOption[] = [
    { value: 'task', label: 'Task', icon: 'fi fi-rr-checkbox text-cyan' },
    { value: 'story', label: 'User Story', icon: 'fi fi-rr-book-alt text-cyan' },
    { value: 'bug', label: 'Bug', icon: 'fi fi-rr-bug text-rose' },
    { value: 'epic', label: 'Epic', icon: 'fi fi-rr-rocket text-amber' }
  ];

  reportCategoryOptions: SelectOption[] = [
    { value: 'bug', label: 'Bug / Defect', icon: 'fi fi-rr-bug text-rose' },
    { value: 'ui_ux', label: 'UI / UX Issue', icon: 'fi fi-rr-layout-fluid text-cyan' },
    { value: 'feature', label: 'Feature Request', icon: 'fi fi-rr-rocket text-amber' },
    { value: 'other', label: 'Other Issue', icon: 'fi fi-rr-info text-subtle' }
  ];

  severityOptions: SelectOption[] = [
    { value: 'critical', label: 'Critical', icon: 'fi fi-rr-triangle-warning text-rose' },
    { value: 'major', label: 'Major', icon: 'fi fi-rr-angle-up text-rose' },
    { value: 'minor', label: 'Minor', icon: 'fi fi-rr-minus text-amber' },
    { value: 'trivial', label: 'Trivial', icon: 'fi fi-rr-angle-down text-subtle' }
  ];

  reproducibilityOptions: SelectOption[] = [
    { value: 'always', label: 'Always' },
    { value: 'often', label: 'Often' },
    { value: 'sometimes', label: 'Sometimes' },
    { value: 'rarely', label: 'Rarely' },
    { value: 'unable', label: 'Unable to Reproduce' }
  ];

  assigneeOptions: SelectOption[] = [];
  assigneeLoadError = signal<boolean>(false);
  conflictError = signal<string | null>(null);

  constructor(
    public taskService: TaskService,
    public projectService: ProjectService,
    public workflowService: WorkflowService,
    public taskShareService: TaskShareService,
    public authService: AuthService,
    public progressService: ProgressService,
    private elementRef: ElementRef,
    public planningService?: PlanningService,
    public timeTrackerService?: TimeTrackerService
  ) { }

  get hasUnsavedTitleChanges(): boolean {
    return this.isEditingTitle() &&
      this.titleInputText.trim() !== '' &&
      this.titleInputText.trim() !== (this.task?.title || '');
  }

  @HostListener('window:keydown', ['$event'])
  handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === 'Tab' && isTopModal(this.modalId)) {
      this.trapFocus(e);
    }
  }

  private trapFocus(e: KeyboardEvent) {
    const container = this.elementRef?.nativeElement;
    if (!container) return;

    const focusables = (Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ) as HTMLElement[]).filter(el => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement);

    if (focusables.length === 0) return;

    const firstEl = focusables[0];
    const lastEl = focusables[focusables.length - 1];
    const activeEl = document.activeElement;

    if (e.shiftKey) {
      if (activeEl === firstEl || !container.contains(activeEl)) {
        e.preventDefault();
        lastEl.focus();
      }
    } else {
      if (activeEl === lastEl || !container.contains(activeEl)) {
        e.preventDefault();
        firstEl.focus();
      }
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  unloadNotification($event: BeforeUnloadEvent): boolean | string {
    if (this.hasUnsavedTitleChanges) {
      $event.preventDefault();
      $event.returnValue = 'You have unsaved inline title changes!';
      return 'You have unsaved inline title changes!';
    }
    return true;
  }

  async handleCloseAttempt() {
    if (this.hasUnsavedTitleChanges) {
      await this.saveTitle();
    }
    if (this.isEditingDesc() && this.descInputText !== (this.task?.description || '')) {
      await this.saveDesc();
    }
    if (this.isEditingLabels()) {
      await this.saveLabels();
    }
    this.close.emit();
  }

  @HostListener('window:keydown.escape')
  async onEscapePress() {
    if (!isTopModal(this.modalId) || this.previewImageModal()) return;

    if (this.hasUnsavedTitleChanges) {
      await this.saveTitle();
    } else if (this.isEditingTitle()) {
      this.cancelTitleEdit();
    }

    if (this.isEditingDesc()) {
      if (this.descInputText !== (this.task?.description || '')) {
        await this.saveDesc();
      } else {
        this.cancelDescEdit();
      }
    }

    if (this.isEditingLabels()) {
      await this.saveLabels();
    }

    this.close.emit();
  }

  getActorDisplayName(h: TaskStatusHistory): string {
    const userIdOrName = h.user_id || h.changed_by;
    if (!userIdOrName || userIdOrName === 'Self') return 'User';

    const currentUser = this.authService.user();
    if (currentUser) {
      if (userIdOrName === currentUser.id || userIdOrName === currentUser.email) {
        const meta = currentUser.user_metadata;
        const currentName = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
          (currentUser.email ? currentUser.email.split('@')[0] : 'User');
        return currentName;
      }
    }

    const option = this.assigneeOptions.find(opt => opt.value === userIdOrName || opt.label.includes(userIdOrName));
    if (option && option.value !== 'Unassigned') {
      return option.label.replace(' (You)', '');
    }

    if (h.changed_by && h.changed_by !== 'Self') {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(h.changed_by);
      if (!isUuid) {
        return h.changed_by;
      }
    }

    return 'User';
  }

  async ngOnInit() {
    this.modalZIndex = registerModal(this.modalId);
    this.conflictError.set(null);
    if (this.task) {
      this.loadAssigneeOptions();
      await Promise.all([
        this.loadComments(1, false),
        (async () => {
          const historyList = await this.taskService.loadStatusHistoryForTask(this.task.id);
          this.statusHistory.set(historyList || []);
        })()
      ]);
    }
  }


  async loadAssigneeOptions() {
    const currentAssignee = (!this.task?.assignee || this.task?.assignee === 'Self') ? 'Unassigned' : this.task.assignee;
    try {
      const opts = await this.projectService.getWorkspaceMemberOptions(
        this.task?.project_id,
        currentAssignee
      );
      if (opts && opts.length > 0) {
        this.assigneeOptions = opts as SelectOption[];
        this.assigneeLoadError.set(false);
      } else {
        this.assigneeLoadError.set(true);
        this.assigneeOptions = [
          { value: 'Unassigned', label: 'Unassigned', icon: 'fi fi-rr-user-slash' },
          ...(currentAssignee && currentAssignee !== 'Unassigned' ? [{ value: currentAssignee, label: currentAssignee, icon: 'fi fi-rr-user' }] : [])
        ];
      }
    } catch (e) {
      console.warn('Failed to load assignee options in detail modal:', e);
      this.assigneeLoadError.set(true);
      this.assigneeOptions = [
        { value: 'Unassigned', label: 'Unassigned', icon: 'fi fi-rr-user-slash' },
        ...(currentAssignee && currentAssignee !== 'Unassigned' ? [{ value: currentAssignee, label: currentAssignee, icon: 'fi fi-rr-user' }] : [])
      ];
    }
  }

  async safeUpdateTask(updates: Partial<Task>): Promise<Task | null> {
    if (!this.task) return null;
    const expectedUpdatedAt = this.task.updated_at;
    const updated = await this.taskService.updateTask(this.task.id, updates, expectedUpdatedAt);

    if (!updated) {
      this.conflictError.set('Concurrent Edit Conflict: This task was modified by another user. Displaying the latest task version.');
      const latest = this.taskService.tasks().find(t => t.id === this.task.id);
      if (latest) {
        this.task = latest;
        await this.refreshHistory();
      }
      return null;
    }

    this.conflictError.set(null);
    this.task = updated;
    await this.refreshHistory();
    return updated;
  }

  async updateAssigneeFromSelect(newAssignee: string) {
    const val = newAssignee === 'Unassigned' ? '' : newAssignee;
    if (val !== (this.task.assignee || '')) {
      await this.safeUpdateTask({ assignee: val });
    }
  }

  getAvailableStatuses(): Workflow[] {
    return this.workflowService.getWorkflowsForProject(this.task?.project_id);
  }

  get statusOptions(): SelectOption[] {
    const available = this.getAvailableStatuses();
    const currentStatus = this.task?.status || '';

    return available.map(s => {
      const isCurrent = !!currentStatus && s.name.trim().toLowerCase() === currentStatus.trim().toLowerCase();

      if (isCurrent) {
        return {
          value: s.name,
          label: s.name,
          icon: 'fi fi-rr-check-circle text-cyan',
          badge: 'CURRENT',
          description: 'Current status',
          disabled: false
        };
      }

      const isAllowed = !currentStatus ? true : this.workflowService.canTransition(currentStatus, s.id, this.task?.project_id);

      if (isAllowed) {
        return {
          value: s.name,
          label: s.name,
          icon: 'fi fi-rr-angle-small-right text-emerald',
          badge: 'ALLOWED',
          description: 'Transition allowed',
          disabled: false
        };
      } else {
        return {
          value: s.name,
          label: s.name,
          icon: 'fi fi-rr-lock text-rose',
          badge: 'RESTRICTED',
          description: `Transition from "${currentStatus}" restricted by workflow rules`,
          disabled: true
        };
      }
    });
  }

  getTaskKeyStr(task?: Task): string {
    return getTaskKey(task, this.projectService.projects(), this.taskService.tasks());
  }

  getProjectName(projectId?: string): string | null {
    if (!projectId) return null;
    const proj = this.projectService.projects().find(p => p.id === projectId);
    return proj ? proj.name : null;
  }

  getTypeLabel(t?: Task): string {
    if (this.isReportedTask()) {
      const cat = this.getReportCategory();
      switch (cat) {
        case 'ui_ux': return 'UI / UX Issue';
        case 'feature': return 'Feature Request';
        case 'other': return 'Other Issue';
        case 'bug': default: return 'Bug / Defect';
      }
    }
    return t?.type || this.task?.type || 'task';
  }

  getBadgeClass(t?: Task): string {
    if (this.isReportedTask()) {
      return 'badge-' + this.getReportCategory();
    }
    return 'badge-' + (t?.type || this.task?.type || 'task');
  }

  getTypeIcon(t?: Task | string): string {
    if (this.isReportedTask()) {
      const cat = this.getReportCategory();
      switch (cat) {
        case 'ui_ux': return 'fi fi-rr-layout-fluid';
        case 'feature': return 'fi fi-rr-rocket';
        case 'other': return 'fi fi-rr-info';
        case 'bug': default: return 'fi fi-rr-bug';
      }
    }
    const typeStr = (typeof t === 'string' ? t : t?.type || this.task?.type || '').toLowerCase();
    switch (typeStr) {
      case 'story': return 'fi fi-rr-book-alt';
      case 'bug': return 'fi fi-rr-bug';
      case 'epic': return 'fi fi-rr-rocket';
      default: return 'fi fi-rr-checkbox';
    }
  }

  // Inline Title Editing
  startEditingTitle() {
    this.titleInputText = this.task.title;
    this.isEditingTitle.set(true);
    setTimeout(() => {
      const el = document.getElementById('inline-title-input');
      if (el) (el as HTMLInputElement).focus();
    }, 50);
  }

  cancelTitleEdit() {
    this.isEditingTitle.set(false);
  }

  async saveTitle() {
    if (!this.isEditingTitle()) return;
    this.isEditingTitle.set(false);
    const trimmed = this.titleInputText.trim();
    if (trimmed && trimmed !== this.task.title) {
      await this.safeUpdateTask({ title: trimmed });
    }
  }

  // Inline Description Editing
  startEditingDesc() {
    this.descInputText = this.task.description || '';
    this.isEditingDesc.set(true);
    setTimeout(() => {
      const el = document.getElementById('inline-desc-input');
      if (el) (el as HTMLTextAreaElement).focus();
    }, 50);
  }

  cancelDescEdit() {
    this.isEditingDesc.set(false);
  }

  async saveDesc() {
    if (!this.isEditingDesc()) return;
    this.isEditingDesc.set(false);
    if (this.descInputText !== (this.task.description || '')) {
      await this.safeUpdateTask({ description: this.descInputText });
    }
  }

  // Inline Labels Editing
  startEditingLabels() {
    this.labelsInputText = (this.task.labels || []).join(', ');
    this.isEditingLabels.set(true);
    setTimeout(() => {
      const el = document.getElementById('inline-labels-input');
      if (el) (el as HTMLInputElement).focus();
    }, 50);
  }

  cancelLabelsEdit() {
    this.isEditingLabels.set(false);
  }

  async saveLabels() {
    if (!this.isEditingLabels()) return;
    this.isEditingLabels.set(false);
    const parsed = sanitizeLabels(this.labelsInputText.split(','));
    await this.safeUpdateTask({ labels: parsed });
  }

  restrictedToastMessage = signal<string>('');
  private restrictedToastTimer: any = null;

  showRestrictedToast(message: string, durationMs: number = 4000): void {
    if (this.restrictedToastTimer) {
      clearTimeout(this.restrictedToastTimer);
      this.restrictedToastTimer = null;
    }
    this.restrictedToastMessage.set(message);
    this.restrictedToastTimer = setTimeout(() => {
      this.restrictedToastMessage.set('');
      this.restrictedToastTimer = null;
    }, durationMs);
  }

  clearRestrictedToast(): void {
    if (this.restrictedToastTimer) {
      clearTimeout(this.restrictedToastTimer);
      this.restrictedToastTimer = null;
    }
    this.restrictedToastMessage.set('');
  }

  ngOnDestroy(): void {
    unregisterModal(this.modalId);
    this.clearRestrictedToast();
  }

  // Metadata Field Handlers
  async updateStatus(newStatus: string) {
    if (this.task && newStatus !== this.task.status) {
      const available = this.getAvailableStatuses();
      const wf = available.find(w => w.name === newStatus);
      if (wf) {
        const allowed = this.workflowService.canTransition(this.task.status, wf.id, this.task.project_id);
        if (!allowed) {
          this.showRestrictedToast(`Workflow Rule: Transitioning from "${this.task.status}" to "${newStatus}" is restricted.`);
          return;
        }
      }
    }

    const available = this.getAvailableStatuses();
    const wf = available.find(w => w.name === newStatus);

    await this.safeUpdateTask({
      status: newStatus,
      workflow_id: wf?.id
    });
  }

  getActionIcon(actionType?: string): string {
    switch (actionType) {
      case 'created': return 'fi fi-rr-sparkles';
      case 'status': return 'fi fi-rr-arrows-repeat';
      case 'assignee': return 'fi fi-rr-user-add';
      case 'priority': return 'fi fi-rr-flag';
      case 'title': return 'fi fi-rr-edit';
      case 'description': return 'fi fi-rr-document';
      case 'due_date': return 'fi fi-rr-calendar';
      case 'comment': return 'fi fi-rr-comment-alt-middle';
      default: return 'fi fi-rr-time-past';
    }
  }

  getActionBadge(actionType?: string): string {
    if (!actionType) return 'STATUS';
    return actionType.toUpperCase().replace('_', ' ');
  }

  async refreshHistory() {
    if (this.task) {
      const historyList = await this.taskService.loadStatusHistoryForTask(this.task.id);
      this.statusHistory.set(historyList);
    }
  }

  async updatePriority(newPriority: TaskPriority) {
    await this.safeUpdateTask({ priority: newPriority });
  }

  async updateType(newType: TaskType) {
    let parentIdValue = this.task?.parent_id;
    if (parentIdValue && this.task) {
      const projectTasks = this.taskService.tasks().filter(t => t.project_id === this.task.project_id);
      const validParents = this.taskService.getValidParentOptions(projectTasks, newType, this.task.id);
      if (!validParents.some(p => p.id === parentIdValue)) {
        parentIdValue = undefined;
      }
    }
    await this.safeUpdateTask({ type: newType, parent_id: parentIdValue });
  }

  isReportedTask(): boolean {
    if (!this.task) return false;
    return !!(this.task.is_app_report || this.task.report_category || this.task.labels?.includes('app-report') || this.task.title?.startsWith('[App Report]'));
  }

  getReportCategory(): string {
    if (this.task?.report_category) {
      return this.task.report_category;
    }
    if (this.task?.labels?.includes('ui_ux')) return 'ui_ux';
    if (this.task?.labels?.includes('feature')) return 'feature';
    if (this.task?.labels?.includes('other')) return 'other';
    return 'bug';
  }

  async updateReportCategory(newCategory: string) {
    await this.safeUpdateTask({
      report_category: newCategory,
      is_app_report: true
    });
  }

  async updateSeverity(newSeverity: string) {
    await this.safeUpdateTask({ severity: newSeverity as TaskSeverity });
  }

  async updateReproducibility(newReproducibility: string) {
    await this.safeUpdateTask({ reproducibility: newReproducibility as TaskReproducibility });
  }

  async updateDueDate(newDueDate: string) {
    await this.safeUpdateTask({ due_date: newDueDate });
  }

  async updateAssignee(event: Event) {
    const val = (event.target as HTMLInputElement).value.trim();
    if (val !== (this.task.assignee || '')) {
      await this.safeUpdateTask({ assignee: val });
    }
  }

  commentAttachments = signal<string[]>([]);
  isDraggingOverComment = signal<boolean>(false);
  uploadingCommentAttachments = signal<boolean>(false);
  uploadingCommentCount = signal<number>(0);
  uploadingDetailAttachments = signal<boolean>(false);
  uploadingDetailCount = signal<number>(0);

  async submitComment() {
    const text = this.newCommentText.trim();
    const attachments = this.commentAttachments();
    if (!text && attachments.length === 0) return;

    const added = await this.taskService.addComment(
      this.task.id,
      text,
      'User',
      attachments
    );
    if (added) {
      this.comments.update(list => [...list, added]);
      this.totalCommentsCount.update(c => c + 1);
    }
    this.newCommentText = '';
    this.commentAttachments.set([]);
    await this.refreshHistory();
  }

  onCommentFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.processCommentFiles(Array.from(input.files));
      input.value = '';
    }
  }

  onCommentDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOverComment.set(true);
  }

  onCommentDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOverComment.set(false);
  }

  onCommentDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOverComment.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.processCommentFiles(Array.from(event.dataTransfer.files));
    }
  }

  async processCommentFiles(files: File[]) {
    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      this.taskShareService.showToast('Please select valid image files.');
      return;
    }

    const MAX_COMMENT_ATTACHMENTS = 5;
    if (this.commentAttachments().length + imageFiles.length > MAX_COMMENT_ATTACHMENTS) {
      this.taskShareService.showToast(`Maximum ${MAX_COMMENT_ATTACHMENTS} image attachments allowed per comment.`);
      return;
    }

    this.uploadingCommentAttachments.set(true);
    this.uploadingCommentCount.set(imageFiles.length);

    const uploadProgressId = `upload-${Date.now()}`;
    const totalBytes = imageFiles.reduce((acc, f) => acc + f.size, 0);
    this.progressService.start(uploadProgressId, 'upload', 'Large File Upload', {
      message: `Compressing & uploading ${imageFiles.length} file(s)...`,
      totalBytes
    });

    try {
      let processedCount = 0;
      let loadedBytes = 0;

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        if (file.size > MAX_ATTACHMENT_FILE_SIZE_BYTES) {
          this.taskShareService.showToast(`File "${file.name}" exceeds 10MB limit and was skipped.`);
          continue;
        }

        loadedBytes += file.size;
        const pct = Math.round((loadedBytes / (totalBytes || 1)) * 100);
        this.progressService.update(uploadProgressId, pct, {
          message: `Processing "${file.name}" (${i + 1} of ${imageFiles.length})`,
          loadedBytes,
          totalBytes
        });

        const compressed = await compressImageFile(file);
        if (compressed) {
          const check = canAddAttachment(this.commentAttachments(), compressed);
          if (!check.allowed) {
            this.taskShareService.showToast(check.reason || 'Cumulative attachment size limit reached for comment draft.');
            break;
          }
          this.commentAttachments.update(curr => [...curr, compressed]);
          processedCount++;
        }
      }

      if (processedCount > 0) {
        this.taskShareService.showToast(`${processedCount} image(s) attached to comment draft.`);
        this.progressService.complete(uploadProgressId, `${processedCount} attachment(s) processed!`);
      } else {
        this.progressService.complete(uploadProgressId, 'Upload finished');
      }
    } catch (e) {
      console.error('Error processing comment image:', e);
      this.taskShareService.showToast('Failed to process image for comment. Please try again.');
      this.progressService.fail(uploadProgressId, 'File processing failed');
    } finally {
      this.uploadingCommentAttachments.set(false);
      this.uploadingCommentCount.set(0);
    }
  }

  removeCommentAttachment(index: number) {
    this.commentAttachments.update(curr => curr.filter((_, i) => i !== index));
  }

  startEditingComment(comment: TaskComment) {
    this.editingCommentId.set(comment.id);
    this.editingCommentOriginalText = comment.content;
    this.editText = comment.content;
    this.commentEditError.set(null);
  }

  cancelCommentEdit() {
    const id = this.editingCommentId();
    if (id && this.editingCommentOriginalText) {
      const orig = this.editingCommentOriginalText;
      this.comments.update(list => list.map(c => c.id === id ? { ...c, content: orig } : c));
    }
    this.editingCommentId.set(null);
    this.editingCommentOriginalText = '';
    this.editText = '';
    this.commentEditError.set(null);
    this.isSavingCommentId.set(null);
  }

  async saveCommentEdit(commentId: string) {
    const cleanText = this.editText.trim();
    if (!cleanText) {
      this.commentEditError.set('Comment content cannot be empty.');
      return;
    }

    const originalContent = this.editingCommentOriginalText;
    this.isSavingCommentId.set(commentId);
    this.commentEditError.set(null);

    try {
      const updated = await this.taskService.updateComment(commentId, this.task.id, cleanText);
      if (updated) {
        this.comments.update(list => list.map(c => c.id === commentId ? updated : c));
        this.editingCommentId.set(null);
        this.editingCommentOriginalText = '';
        this.editText = '';
        this.isSavingCommentId.set(null);
        this.taskShareService.showToast('Comment updated successfully.');
      } else {
        this.comments.update(list => list.map(c => c.id === commentId ? { ...c, content: originalContent } : c));
        this.commentEditError.set('Failed to save comment changes. Original content preserved.');
        this.taskShareService.showToast('Failed to update comment. Original content restored.');
      }
    } catch (e) {
      console.error('Error updating comment:', e);
      this.comments.update(list => list.map(c => c.id === commentId ? { ...c, content: originalContent } : c));
      this.commentEditError.set('Failed to save comment changes. Original content preserved.');
      this.taskShareService.showToast('Failed to update comment. Original content restored.');
    } finally {
      this.isSavingCommentId.set(null);
    }
  }

  confirmState = signal<{ open: boolean; title: string; message: string; action: () => void } | null>(null);

  confirmDeleteComment(commentId: string) {
    this.confirmState.set({
      open: true,
      title: 'Delete Comment',
      message: 'Are you sure you want to delete this comment? This action cannot be undone.',
      action: async () => {
        await this.taskService.deleteComment(commentId, this.task.id);
        this.comments.update(list => list.filter(c => c.id !== commentId));
        this.totalCommentsCount.update(c => Math.max(0, c - 1));
      }
    });
  }

  deleteTask() {
    this.confirmState.set({
      open: true,
      title: 'Delete Task',
      message: `Are you sure you want to permanently delete issue "${this.task.title}"?`,
      action: async () => {
        const success = await this.taskService.deleteTask(this.task.id);
        if (success) {
          this.taskShareService.showToast('Task deleted successfully.');
          this.close.emit();
        } else {
          this.taskShareService.showToast('Failed to delete task from server. Deletion cancelled.');
        }
      }
    });
  }

  async handleConfirm() {
    const current = this.confirmState();
    if (current && current.action) {
      try {
        await current.action();
      } catch (e) {
        console.error('Error executing confirmed action:', e);
      }
    }
    this.confirmState.set(null);
  }

  async onDetailFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const files = Array.from(input.files).filter(f => f.type.startsWith('image/'));
    input.value = '';
    if (files.length === 0) {
      this.taskShareService.showToast('Please select valid image files.');
      return;
    }

    const currentAttachments = [...(this.task.attachments || [])];
    if (currentAttachments.length + files.length > MAX_ATTACHMENTS_PER_TASK) {
      this.taskShareService.showToast(`Maximum ${MAX_ATTACHMENTS_PER_TASK} attachments allowed per task.`);
      return;
    }

    this.uploadingDetailAttachments.set(true);
    this.uploadingDetailCount.set(files.length);

    try {
      const newImgs: string[] = [];

      for (const file of files) {
        if (file.size > MAX_ATTACHMENT_FILE_SIZE_BYTES) {
          this.taskShareService.showToast(`File "${file.name}" exceeds 10MB limit and was skipped.`);
          continue;
        }

        const compressed = await compressImageFile(file);
        if (compressed) {
          const combined = [...currentAttachments, ...newImgs];
          const check = canAddAttachment(combined, compressed);
          if (!check.allowed) {
            this.taskShareService.showToast(check.reason || 'Cumulative task attachment size limit (1.5MB) reached.');
            break;
          }
          newImgs.push(compressed);
        }
      }

      if (newImgs.length > 0) {
        const updatedAttachments = [...currentAttachments, ...newImgs];
        const updated = await this.safeUpdateTask({ attachments: updatedAttachments });
        if (updated) {
          this.task = updated;
          this.taskShareService.showToast(`${newImgs.length} image attachment(s) added successfully.`);
        }
      }
    } catch (e) {
      console.error('Error adding image attachment:', e);
      this.taskShareService.showToast('Failed to upload image attachment. Please try again.');
    } finally {
      this.uploadingDetailAttachments.set(false);
      this.uploadingDetailCount.set(0);
    }
  }

  confirmDeleteAttachment(index: number) {
    this.confirmState.set({
      open: true,
      title: 'Remove Image Attachment',
      message: 'Are you sure you want to remove this image attachment from the task? This action cannot be undone.',
      action: async () => {
        await this.removeDetailAttachment(index);
      }
    });
  }

  async removeDetailAttachment(index: number) {
    const currentAttachments = [...(this.task.attachments || [])];
    currentAttachments.splice(index, 1);
    const updated = await this.safeUpdateTask({ attachments: currentAttachments });
    if (updated) {
      this.taskShareService.showToast('Image attachment removed successfully.');
    }
  }

  formatDate(isoString: string): string {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  getReporterDisplayName(reporter?: string): string {
    if (!reporter || reporter === 'Self') return 'User';
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(reporter)) {
      const options = this.assigneeOptions;
      const found = options.find(o => o.value === reporter);
      if (found) return found.label;
      const currentUser = this.authService.user();
      if (currentUser && currentUser.id === reporter) {
        return currentUser.user_metadata?.['display_name'] ||
               currentUser.user_metadata?.['full_name'] ||
               (currentUser.email ? currentUser.email.split('@')[0] : 'User');
      }
      return 'User';
    }
    return reporter;
  }
}
