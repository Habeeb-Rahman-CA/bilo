import { Component, EventEmitter, Input, OnInit, Output, AfterViewInit, ViewChild, ElementRef, signal, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TaskService } from '../../../core/services/project/task.service';
import { ProjectService } from '../../../core/services/project/project.service';
import { WorkflowService } from '../../../core/services/project/workflow.service';
import { PlanningService } from '../../../core/services/project/planning.service';
import { TaskShareService } from '../../../core/services/ui/task-share.service';
import { Task, TaskPriority, TaskSeverity, TaskReproducibility, TaskType, RecurrenceRule, RecurrenceUnit, CustomFieldDefinition, AcceptanceCriterion, Workflow } from '../../../core/models/project.model';
import { DatePickerComponent } from '../ui/date-picker';
import { SelectComponent, SelectOption } from '../ui/select';
import { RichEditorComponent } from '../ui/rich-editor';
import { compressImageFile, canAddAttachment, MAX_ATTACHMENT_FILE_SIZE_BYTES, MAX_ATTACHMENTS_PER_TASK } from '../../../core/utils/ui/image-compressor.util';
import { sanitizeLabels } from '../../../core/utils/task/label.util';
import { BUILTIN_TASK_TEMPLATES, TaskTemplate } from '../../../core/utils/task/task-templates.util';
import { registerModal, unregisterModal, isTopModal } from '../../../core/utils/ui/modal-stack.util';
import { LazyImageDirective } from '../../directives/lazy-image.directive';
import { getTaskKey } from '../../../core/utils/task/task-key.util';

@Component({
  selector: 'app-task-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePickerComponent, SelectComponent, RichEditorComponent, LazyImageDirective],
  template: `
    <div class="modal-overlay" [style.z-index]="modalZIndex" (click)="close.emit()">
      <div class="modal-card paper-panel font-mono" (click)="$event.stopPropagation()">
        <!-- Header Strip -->
        <div class="modal-header">
          <div class="header-left">
            <h3>
              <span>{{ isEditMode ? 'Edit Task Details' : 'Create New Task' }}</span>
            </h3>
          </div>
          <button class="btn btn-ghost btn-xs close-btn" (click)="close.emit()" title="Close">
            <i class="fi fi-rr-cross"></i>
          </button>
        </div>

        <form (ngSubmit)="saveTask()" class="modal-form">
          <div class="form-body">
            @if (conflictError()) {
              <div class="form-error-banner font-mono text-rose">
                <i class="fi fi-rr-triangle-warning"></i>
                <span>{{ conflictError() }}</span>
              </div>
            }
            @if (submitted && titleError) {
              <div class="form-error-banner font-mono">
                <i class="fi fi-rr-triangle-warning"></i>
                <span>Please complete all required fields correctly before saving.</span>
              </div>
            }

            <!-- Title -->
            <div class="form-group">
              <div class="label-with-hint">
                <label class="form-label">SUMMARY / TITLE <span class="text-rose">*</span></label>
                <span class="desc-hint font-mono" [class.text-rose]="title.length > 255">
                  {{ title.length }}/255
                </span>
              </div>
              <input
                #titleInput
                type="text"
                class="form-input"
                [class.input-error]="submitted && !!titleError"
                [(ngModel)]="title"
                name="title"
                placeholder="e.g. Implement JWT Auth interceptor or Fix CSS grid layout"
                maxlength="255"
                required
              />
              @if (submitted && titleError) {
                <span class="field-error-text font-mono">
                  <i class="fi fi-rr-exclamation"></i> {{ titleError }}
                </span>
              }
            </div>

            <!-- Issue Type -->
            <div class="form-group">
              <label class="form-label">QUICK TEMPLATE</label>
              <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                @for (tpl of taskTemplates; track tpl.id) {
                  <button
                    type="button"
                    class="btn btn-xs"
                    [class.btn-primary]="appliedTemplateId === tpl.id"
                    [class.btn-secondary]="appliedTemplateId !== tpl.id"
                    (click)="applyTemplate(tpl)"
                    [title]="'Apply ' + tpl.name + ' template'"
                  >
                    <i [class]="tpl.icon"></i> {{ tpl.name }}
                  </button>
                }
              </div>
            </div>

            <!-- Issue Type -->
            <div class="form-group">
              <label class="form-label">ISSUE TYPE</label>
              <app-select [options]="typeOptions" [value]="type" (valueChange)="onTypeChange($event)" placeholder="Select type..."></app-select>
            </div>

            @if (parentOptions.length > 1) {
              <div class="form-group">
                <label class="form-label">PARENT TASK</label>
                <app-select [options]="parentOptions" [(value)]="parentId" placeholder="Select parent task..."></app-select>
              </div>
            }

            @if (milestoneOptions.length > 1) {
              <div class="form-group">
                <label class="form-label">MILESTONE</label>
                <app-select [options]="milestoneOptions" [(value)]="milestoneId" placeholder="Select milestone..."></app-select>
              </div>
            }

            @if (sprintOptions.length > 1) {
              <div class="form-group">
                <label class="form-label">SPRINT / ITERATION</label>
                <app-select [options]="sprintOptions" [(value)]="sprintId" placeholder="Select sprint..."></app-select>
              </div>
            }

            <!-- Priority & Status Row -->
            @if (isEditMode) {
              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">STATUS COLUMN</label>
                  <app-select [options]="statusOptions" [(value)]="status" placeholder="Select status..."></app-select>
                </div>

                <div class="form-group half">
                  <label class="form-label">PRIORITY</label>
                  <app-select [options]="priorityOptions" [(value)]="priority" placeholder="Select priority..."></app-select>
                </div>
              </div>
            } @else {
              <div class="form-group">
                <label class="form-label">PRIORITY</label>
                <app-select [options]="priorityOptions" [(value)]="priority" placeholder="Select priority..."></app-select>
              </div>
            }

            <!-- Severity & Reproducibility Row (Only for Bug) -->
            @if (type === 'bug') {
              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">SEVERITY</label>
                  <app-select [options]="severityOptions" [(value)]="severity" placeholder="Select severity..."></app-select>
                </div>

                <div class="form-group half">
                  <label class="form-label">REPRODUCIBILITY</label>
                  <app-select [options]="reproducibilityOptions" [(value)]="reproducibility" placeholder="Select reproducibility..."></app-select>
                </div>
              </div>
            }

            <!-- Assignee & Due Date Row -->
            <div class="form-row">
              <div class="form-group half">
                <div class="label-with-hint">
                  <label class="form-label">ASSIGNEE</label>
                  @if (assigneeLoadError()) {
                    <span class="member-load-error font-mono text-amber" title="Failed to load project members from server. Fallback options active.">
                      <i class="fi fi-rr-warning"></i> Members load issue
                    </span>
                  }
                </div>
                <app-select
                  [options]="assigneeOptions"
                  [(value)]="assignee"
                  placeholder="Select assignee..."
                ></app-select>
              </div>

              <div class="form-group half">
                <label class="form-label">START DATE</label>
                <app-date-picker
                  [value]="startDate"
                  (valueChange)="startDate = $event"
                  placeholder="Select start date..."
                ></app-date-picker>
              </div>
            </div>

            <!-- Due Date & Story Points Row -->
            <div class="form-row">
              <div class="form-group half">
                <label class="form-label">DUE / END DATE</label>
                <app-date-picker
                  [value]="dueDate"
                  (valueChange)="dueDate = $event"
                  placeholder="Select due date..."
                ></app-date-picker>
              </div>

              <div class="form-group half">
                <label class="form-label">STORY POINTS</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  class="form-input"
                  [(ngModel)]="storyPoints"
                  name="storyPoints"
                  placeholder="e.g. 1, 2, 3, 5, 8, 13"
                />
              </div>
            </div>

            <!-- Original Estimate & Recurrence Row -->
            <div class="form-row">
              <div class="form-group half">
                <label class="form-label">ORIGINAL ESTIMATE (HOURS)</label>
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  class="form-input"
                  [(ngModel)]="estimatedHours"
                  name="estimatedHours"
                  placeholder="e.g. 5"
                />
              </div>

              <div class="form-group half">
                <label class="form-label">RECURRENCE</label>
                <app-select
                  [options]="recurrenceRuleOptions"
                  [value]="recurrenceRule"
                  (valueChange)="recurrenceRule = $any($event)"
                  placeholder="Does not repeat"
                ></app-select>
              </div>
            </div>

            @if (recurrenceRule === 'custom') {
              <div class="form-row">
                <div class="form-group half">
                  <label class="form-label">REPEAT EVERY</label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    class="form-input"
                    [(ngModel)]="recurrenceInterval"
                    name="recurrenceInterval"
                    placeholder="e.g. 2"
                  />
                </div>
                <div class="form-group half">
                  <label class="form-label">UNIT</label>
                  <app-select
                    [options]="recurrenceUnitOptions"
                    [value]="recurrenceUnit"
                    (valueChange)="recurrenceUnit = $any($event)"
                  ></app-select>
                </div>
              </div>
            }

            @if (recurrenceRule && recurrenceRule !== 'none') {
              <div class="form-group">
                <label class="form-label">RECURRENCE END DATE (OPTIONAL)</label>
                <app-date-picker
                  [value]="recurrenceEndDate"
                  (valueChange)="recurrenceEndDate = $event"
                  placeholder="Repeat indefinitely..."
                ></app-date-picker>
              </div>
            }

            <!-- Labels Input -->
            <div class="form-group">
              <label class="form-label">TAGS / LABELS (COMMA-SEPARATED)</label>
              <input
                type="text"
                class="form-input"
                [(ngModel)]="labelsInput"
                name="labelsInput"
                placeholder="e.g. backend, security, priority"
              />
            </div>

            <!-- Project Custom Fields -->
            @if (projectCustomFields.length > 0) {
              <div class="form-group" style="padding: 12px; border: 1px dashed var(--border-color); border-radius: 8px;">
                <label class="form-label" style="margin-bottom: 8px;">CUSTOM FIELDS</label>
                <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;">
                  @for (cf of projectCustomFields; track cf.id) {
                    <div class="form-group" style="margin-bottom: 0;">
                      <label class="form-label">{{ cf.name.toUpperCase() }}</label>
                      @switch (cf.type) {
                        @case ('text') {
                          <input type="text" class="form-input" [ngModel]="customFieldValues[cf.id] ?? ''" (ngModelChange)="customFieldValues[cf.id] = $event" [name]="'cf_' + cf.id" />
                        }
                        @case ('number') {
                          <input type="number" class="form-input" [ngModel]="customFieldValues[cf.id] ?? ''" (ngModelChange)="customFieldValues[cf.id] = $event === '' ? undefined : Number($event)" [name]="'cf_' + cf.id" />
                        }
                        @case ('boolean') {
                          <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.78rem; cursor: pointer;">
                            <input type="checkbox" [checked]="!!customFieldValues[cf.id]" (change)="customFieldValues[cf.id] = $any($event.target).checked" />
                            <span>{{ customFieldValues[cf.id] ? 'Yes' : 'No' }}</span>
                          </label>
                        }
                        @case ('select') {
                          <select class="form-input" [ngModel]="customFieldValues[cf.id] ?? ''" (ngModelChange)="customFieldValues[cf.id] = $event" [name]="'cf_' + cf.id">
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
                                [class.btn-primary]="isMultiSelected(cf.id, opt)"
                                [class.btn-secondary]="!isMultiSelected(cf.id, opt)"
                                (click)="toggleMultiSelect(cf.id, opt)"
                              >{{ opt }}</button>
                            }
                          </div>
                        }
                        @case ('date') {
                          <app-date-picker [value]="customFieldValues[cf.id] || ''" (valueChange)="customFieldValues[cf.id] = $event"></app-date-picker>
                        }
                        @case ('user') {
                          <select class="form-input" [ngModel]="customFieldValues[cf.id] ?? ''" (ngModelChange)="customFieldValues[cf.id] = $event" [name]="'cf_' + cf.id">
                            @for (u of assigneeOptions; track u.value) {
                              <option [value]="u.value">{{ u.label }}</option>
                            }
                          </select>
                        }
                        @case ('url') {
                          <input type="url" class="form-input" [ngModel]="customFieldValues[cf.id] ?? ''" (ngModelChange)="customFieldValues[cf.id] = $event" [name]="'cf_' + cf.id" placeholder="https://..." />
                        }
                      }
                    </div>
                  }
                </div>
              </div>
            }

            <!-- Description -->
            <div class="form-group">
              <div class="label-with-hint">
                <label class="form-label">DESCRIPTION / NOTES</label>
              </div>
              <app-rich-editor
                [(value)]="description"
                placeholder="Acceptance criteria, headers, bullet points, technical notes..."
              ></app-rich-editor>
            </div>

            <!-- Structured Acceptance Criteria -->
            <div class="form-group">
              <label class="form-label">ACCEPTANCE CRITERIA ({{ acceptanceCriteria.length }})</label>
              <div style="display: flex; gap: 6px; margin-bottom: 8px;">
                <input
                  type="text"
                  class="form-input"
                  [(ngModel)]="newCriterionText"
                  name="newCriterionText"
                  placeholder="e.g. User can login with email..."
                  (keydown.enter)="$event.preventDefault(); addCriterion()"
                />
                <button type="button" class="btn btn-secondary btn-xs" (click)="addCriterion()" [disabled]="!newCriterionText.trim()">
                  <i class="fi fi-rr-plus"></i> Add
                </button>
              </div>
              @if (acceptanceCriteria.length > 0) {
                <div style="display: flex; flex-direction: column; gap: 4px;">
                  @for (ac of acceptanceCriteria; track ac.id) {
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.78rem;">
                      <label style="display: flex; align-items: center; gap: 8px; flex: 1; cursor: pointer;">
                        <input type="checkbox" [(ngModel)]="ac.completed" [name]="'ac_' + ac.id" />
                        <span [style.text-decoration]="ac.completed ? 'line-through' : 'none'" [style.opacity]="ac.completed ? 0.65 : 1">{{ ac.text }}</span>
                      </label>
                      <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="removeCriterion(ac.id)" title="Remove criterion">
                        <i class="fi fi-rr-cross-small"></i>
                      </button>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Attachments Section (Image Only) -->
            <div class="form-group">
              <div class="label-with-hint">
                <label class="form-label">ATTACHMENTS (IMAGE ONLY)</label>
                @if (attachments().length > 0) {
                  <span class="attachment-count font-mono">{{ attachments().length }} attached</span>
                }
              </div>

              <div
                class="attachment-dropzone"
                [class.drag-over]="isDraggingOver()"
                [class.is-uploading]="uploadingAttachments()"
                (dragover)="onDragOver($event)"
                (dragleave)="onDragLeave($event)"
                (drop)="onDrop($event)"
                (click)="!uploadingAttachments() && fileInput.click()"
              >
                <input
                  #fileInput
                  type="file"
                  accept="image/*"
                  multiple
                  (change)="onFileSelected($event)"
                  style="display: none;"
                />
                <input
                  #cameraInput
                  type="file"
                  accept="image/*"
                  capture="environment"
                  (change)="onFileSelected($event)"
                  style="display: none;"
                />
                @if (uploadingAttachments()) {
                  <div class="dropzone-content font-mono">
                    <i class="fi fi-rr-spinner spinner dropzone-icon text-cyan"></i>
                    <div class="dropzone-text">
                      <span class="dropzone-title text-cyan">Uploading {{ uploadCount() }} image(s)...</span>
                      <span class="dropzone-sub">Generating image preview, please wait...</span>
                    </div>
                  </div>
                } @else {
                  <div class="dropzone-content">
                    <i class="fi fi-rr-picture dropzone-icon"></i>
                    <div class="dropzone-text">
                      <span class="dropzone-title">Click to upload or drag & drop images</span>
                      <span class="dropzone-sub">PNG, JPG, WEBP, GIF supported</span>
                    </div>
                    <button
                      type="button"
                      class="btn btn-secondary btn-xs font-mono"
                      (click)="$event.stopPropagation(); cameraInput.click()"
                      title="Take photo with device camera"
                    >
                      <i class="fi fi-rr-camera"></i> Camera
                    </button>
                  </div>
                }
              </div>

              <!-- Thumbnails Grid -->
              @if (attachments().length > 0) {
                <div class="attachment-grid">
                  @for (img of attachments(); track $index) {
                    <div class="attachment-thumb-card" (click)="previewImage.set(img)">
                      <img [appLazyImage]="img" alt="Attachment" />
                      <div class="thumb-overlay">
                        <i class="fi fi-rr-eye zoom-icon"></i>
                        <button
                          type="button"
                          class="thumb-remove-btn"
                          (click)="$event.stopPropagation(); removeAttachment($index)"
                          title="Remove image"
                        >
                          <i class="fi fi-rr-trash"></i>
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          </div>

          <div class="modal-footer">
            <div class="footer-hint">
              <span class="status-dot dot-emerald"></span>
              <span>BILO WORKSPACE ITEM</span>
            </div>
            <div class="footer-actions">
              <button type="button" class="btn btn-secondary btn-sm" (click)="close.emit()">
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-primary btn-sm"
                [disabled]="submitting() || uploadingAttachments() || (submitted && !!titleError)"
              >
                @if (submitting()) {
                  <i class="fi fi-rr-spinner spinner font-mono"></i>
                  <span>Saving...</span>
                } @else {
                  <i class="fi fi-rr-check"></i>
                  <span>{{ isEditMode ? 'Save Changes' : 'Create Task' }}</span>
                }
              </button>
            </div>
          </div>
        </form>

        <!-- Lightbox Image Preview Modal -->
        @if (previewImage(); as fullImg) {
          <div class="lightbox-overlay" (click)="previewImage.set(null)">
            <div class="lightbox-card" (click)="$event.stopPropagation()">
              <div class="lightbox-header">
                <span class="font-mono text-muted">IMAGE PREVIEW</span>
                <button class="btn btn-ghost btn-xs close-btn" (click)="previewImage.set(null)">
                  <i class="fi fi-rr-cross"></i>
                </button>
              </div>
              <div class="lightbox-body">
                <img [src]="fullImg" alt="Full size preview" />
              </div>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .modal-card {
      width: 100%;
      max-width: 580px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      background: var(--bg-surface);
      border: 1px solid var(--border-medium);
      border-radius: var(--radius-xs);
      box-shadow: var(--shadow-modal);
      overflow: hidden;
      position: relative;
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.85rem 1.15rem;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-surface);
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }
    .header-left h3 {
      font-size: 0.95rem;
      font-weight: 700;
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .close-btn {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }

    .modal-form {
      display: flex;
      flex-direction: column;
      flex: 1;
      overflow: hidden;
    }
    .form-body {
      padding: 1.15rem;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      max-height: calc(90vh - 120px);
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .form-row {
      display: flex;
      gap: 0.85rem;
    }
    .half {
      flex: 1;
    }

    .form-label {
      font-size: 0.675rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.04em;
    }
    .label-with-hint {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .desc-hint {
      font-size: 0.65rem;
      color: var(--text-muted);
      font-weight: 500;
      opacity: 0.8;
    }

    .form-input, .form-select, .form-textarea {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      color: var(--text-main);
      font-family: var(--font-mono);
      font-size: 0.8rem;
      padding: 0.45rem 0.65rem;
      transition: var(--transition-fast);
    }
    .form-input:focus, .form-select:focus, .form-textarea:focus {
      outline: none;
      border-color: var(--border-medium);
      background: var(--bg-surface);
    }

    /* Attachment Upload Styles */
    .attachment-count {
      font-size: 0.65rem;
      color: var(--accent-cyan);
      font-weight: 600;
    }
    .attachment-dropzone {
      border: 1px dashed var(--border-medium);
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      padding: 0.75rem 1rem;
      cursor: pointer;
      transition: var(--transition-fast);
      text-align: center;
    }
    .attachment-dropzone:hover, .attachment-dropzone.drag-over {
      border-color: var(--accent-cyan);
      background: rgba(6, 182, 212, 0.05);
    }
    .dropzone-content {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.65rem;
    }
    .dropzone-icon {
      font-size: 1.25rem;
      color: var(--accent-cyan);
    }
    .dropzone-text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
    }
    .dropzone-title {
      font-size: 0.775rem;
      font-weight: 600;
      color: var(--text-main);
    }
    .dropzone-sub {
      font-size: 0.675rem;
      color: var(--text-muted);
    }
    .attachment-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 0.35rem;
    }
    .attachment-thumb-card {
      position: relative;
      width: 72px;
      height: 72px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-medium);
      overflow: hidden;
      background: var(--bg-canvas);
      cursor: pointer;
    }
    .attachment-thumb-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .thumb-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      opacity: 0;
      transition: var(--transition-fast);
    }
    .attachment-thumb-card:hover .thumb-overlay {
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

    /* Lightbox Modal */
    .lightbox-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.75);
      backdrop-filter: blur(4px);
      z-index: 1100;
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

    .modal-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.75rem 1.15rem;
      background: var(--bg-surface-subtle);
      border-top: 1px solid var(--border-subtle);
    }
    .footer-hint {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.675rem;
      color: var(--text-muted);
    }
    .footer-actions {
      display: flex;
      gap: 0.5rem;
    }
    .form-error-banner {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      background: rgba(244, 63, 94, 0.1);
      border: 1px solid rgba(244, 63, 94, 0.4);
      color: #f43f5e;
      padding: 0.6rem 0.85rem;
      border-radius: var(--radius-xs);
      font-size: 0.775rem;
      font-weight: 600;
    }
    .input-error {
      border-color: #f43f5e !important;
      box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.2) !important;
      background: rgba(244, 63, 94, 0.03) !important;
    }
    .field-error-text {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      color: #f43f5e;
      font-size: 0.725rem;
      font-weight: 600;
      margin-top: 0.25rem;
    }
  `]
})
export class TaskModalComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() taskToEdit: Task | null = null;
  @Input() defaultProjectId: string = '';
  @Input() defaultMilestoneId: string = '';
  @Input() defaultSprintId: string = '';
  @Input() defaultType?: TaskType;
  @Input() defaultStatus: string = '';
  @Input() defaultDueDate: string = '';
  @Output() close = new EventEmitter<Task | undefined>();

  @ViewChild('titleInput') titleInput!: ElementRef<HTMLInputElement>;

  submitted = false;
  title = '';
  description = '';
  projectId = '';
  type: TaskType = 'task';
  parentId = '';
  milestoneId = '';
  sprintId = '';
  status: string = '';
  priority: TaskPriority = 'medium';
  severity: TaskSeverity | '' = '';
  reproducibility: TaskReproducibility | '' = '';
  assignee = 'Unassigned';
  assigneeOptions: SelectOption[] = [];
  startDate = '';
  dueDate = '';
  storyPoints: number | null = null;
  estimatedHours: number | null = null;
  recurrenceRule: RecurrenceRule = 'none';
  recurrenceInterval: number = 1;
  recurrenceUnit: RecurrenceUnit = 'weeks';
  recurrenceEndDate = '';
  customFieldValues: Record<string, any> = {};
  acceptanceCriteria: AcceptanceCriterion[] = [];
  newCriterionText = '';
  labelsInput = '';

  addCriterion() {
    const text = this.newCriterionText.trim();
    if (!text) return;
    this.acceptanceCriteria = [
      ...this.acceptanceCriteria,
      { id: crypto.randomUUID(), text, completed: false }
    ];
    this.newCriterionText = '';
  }

  removeCriterion(id: string) {
    this.acceptanceCriteria = this.acceptanceCriteria.filter(c => c.id !== id);
  }
  readonly Number = Number;
  readonly taskTemplates = BUILTIN_TASK_TEMPLATES;
  appliedTemplateId: string = '';

  applyTemplate(tpl: TaskTemplate) {
    this.appliedTemplateId = tpl.id;
    this.type = tpl.taskType;
    if (tpl.defaultPriority) {
      this.priority = tpl.defaultPriority;
    }
    if (tpl.defaultSeverity) {
      this.severity = tpl.defaultSeverity;
    } else if (tpl.taskType !== 'bug') {
      this.severity = '';
    }
    if (tpl.defaultLabels && tpl.defaultLabels.length > 0) {
      const existing = this.labelsInput.split(',').map(l => l.trim()).filter(Boolean);
      const merged = Array.from(new Set([...existing, ...tpl.defaultLabels]));
      this.labelsInput = merged.join(', ');
    }
    const trimmedDesc = (this.description || '').trim();
    const isExistingTemplateBody = this.taskTemplates.some(t => t.markdownBody.trim() === trimmedDesc);
    if (!trimmedDesc || isExistingTemplateBody) {
      this.description = tpl.markdownBody;
    } else {
      this.description = `${this.description}\n\n${tpl.markdownBody}`;
    }
  }

  get projectCustomFields(): CustomFieldDefinition[] {
    const proj = this.projectService.projects().find(p => p.id === this.projectId);
    return proj?.custom_fields || [];
  }

  isMultiSelected(fieldId: string, option: string): boolean {
    const arr = this.customFieldValues[fieldId];
    return Array.isArray(arr) && arr.includes(option);
  }

  toggleMultiSelect(fieldId: string, option: string) {
    const current = Array.isArray(this.customFieldValues[fieldId]) ? [...this.customFieldValues[fieldId]] : [];
    const idx = current.indexOf(option);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(option);
    this.customFieldValues[fieldId] = current;
  }

  recurrenceRuleOptions: SelectOption[] = [
    { value: 'none', label: 'Does not repeat' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'custom', label: 'Custom...' }
  ];

  recurrenceUnitOptions: SelectOption[] = [
    { value: 'days', label: 'Days' },
    { value: 'weeks', label: 'Weeks' },
    { value: 'months', label: 'Months' }
  ];
  initialUpdatedAt: string = '';
  conflictError = signal<string | null>(null);
  assigneeLoadError = signal<boolean>(false);
  modalZIndex = 2000;
  private readonly modalId = 'task-modal-' + Math.random().toString(36).substring(2, 9);

  attachments = signal<string[]>([]);
  uploadingAttachments = signal<boolean>(false);
  uploadCount = signal<number>(0);
  previewImage = signal<string | null>(null);
  isDraggingOver = signal<boolean>(false);

  typeOptions: SelectOption[] = [
    { value: 'task', label: 'Task', icon: 'fi fi-rr-checkbox text-cyan' },
    { value: 'story', label: 'Story', icon: 'fi fi-rr-book-alt text-cyan' },
    { value: 'bug', label: 'Bug', icon: 'fi fi-rr-bug text-rose' },
    { value: 'epic', label: 'Epic', icon: 'fi fi-rr-rocket text-amber' }
  ];

  priorityOptions: SelectOption[] = [
    { value: 'urgent', label: 'Urgent' },
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' }
  ];

  severityOptions: SelectOption[] = [
    { value: 'critical', label: 'Critical' },
    { value: 'major', label: 'Major' },
    { value: 'minor', label: 'Minor' },
    { value: 'trivial', label: 'Trivial' }
  ];

  reproducibilityOptions: SelectOption[] = [
    { value: 'always', label: 'Always' },
    { value: 'often', label: 'Often' },
    { value: 'sometimes', label: 'Sometimes' },
    { value: 'rarely', label: 'Rarely' },
    { value: 'unable', label: 'Unable to Reproduce' }
  ];

  get projectOptions(): SelectOption[] {
    return this.projectService.projects().map(p => ({
      value: p.id,
      label: p.name,
      icon: 'fi fi-rr-folder'
    }));
  }

  getTaskKeyStr(t: Task): string {
    return getTaskKey(t, this.projectService.projects(), this.taskService.tasks());
  }

  get sprintOptions(): SelectOption[] {
    if (!this.planningService) return [];
    const sprints = this.planningService.getSprintsForProject(this.projectId)
      .filter(s => s.status !== 'completed');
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

  get milestoneOptions(): SelectOption[] {
    if (!this.planningService) return [];
    const milestones = this.planningService.getMilestonesForProject(this.projectId);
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

  get parentOptions(): SelectOption[] {
    const projectTasks = this.taskService.tasks().filter(t => t.project_id === this.projectId);
    const validParents = this.taskService.getValidParentOptions(projectTasks, this.type, this.taskToEdit?.id);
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

  onTypeChange(newType: TaskType) {
    this.type = newType;
    const valid = this.parentOptions.some(o => o.value === this.parentId);
    if (!valid) {
      this.parentId = '';
    }
  }

  get statusOptions(): SelectOption[] {
    const statuses = this.getAvailableStatuses();
    if (!this.isEditMode) {
      return statuses.map(s => ({
        value: s.name,
        label: s.name
      }));
    }

    const currentStatus = this.status || this.taskToEdit?.status || '';
    return statuses.map(s => {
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

      const isAllowed = !currentStatus ? true : this.workflowService.canTransition(currentStatus, s.id, this.projectId);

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

  get isEditMode(): boolean {
    return !!this.taskToEdit;
  }

  get titleError(): string | null {
    const trimmed = (this.title || '').trim();
    if (!trimmed) {
      return 'Summary / Title is required';
    }
    if (trimmed.length < 2) {
      return 'Title must be at least 2 characters long';
    }
    if (trimmed.length > 255) {
      return 'Title cannot exceed 255 characters';
    }
    return null;
  }

  constructor(
    private taskService: TaskService,
    public projectService: ProjectService,
    public workflowService: WorkflowService,
    private taskShareService: TaskShareService,
    private elementRef: ElementRef,
    private planningService?: PlanningService
  ) { }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && isTopModal(this.modalId)) {
      e.preventDefault();
      this.close.emit();
      return;
    }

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

  async ngOnInit() {
    this.modalZIndex = registerModal(this.modalId);
    this.conflictError.set(null);
    if (this.taskToEdit) {
      this.initialUpdatedAt = this.taskToEdit.updated_at || '';
      this.title = this.taskToEdit.title;
      this.description = this.taskToEdit.description || '';
      this.projectId = this.taskToEdit.project_id || this.projectService.activeProject()?.id || (this.projectService.projects()[0]?.id || '');
      this.type = this.taskToEdit.type || 'task';
      this.parentId = this.taskToEdit.parent_id || '';
      this.milestoneId = this.taskToEdit.milestone_id || '';
      this.sprintId = this.taskToEdit.sprint_id || '';
      this.status = this.taskToEdit.status || '';
      this.priority = this.taskToEdit.priority || 'medium';
      this.severity = this.taskToEdit.severity || '';
      this.reproducibility = this.taskToEdit.reproducibility || '';
      this.assignee = (this.taskToEdit.assignee && this.taskToEdit.assignee !== 'Self') ? this.taskToEdit.assignee : 'Unassigned';
      this.startDate = this.taskToEdit.start_date || '';
      this.dueDate = this.taskToEdit.due_date || '';
      this.storyPoints = this.taskToEdit.story_points ?? null;
      this.estimatedHours = this.taskToEdit.estimated_hours ?? null;
      this.recurrenceRule = this.taskToEdit.recurrence_rule || 'none';
      this.recurrenceInterval = this.taskToEdit.recurrence_interval || 1;
      this.recurrenceUnit = this.taskToEdit.recurrence_unit || 'weeks';
      this.recurrenceEndDate = this.taskToEdit.recurrence_end_date || '';
      this.customFieldValues = this.taskToEdit.custom_field_values ? { ...this.taskToEdit.custom_field_values } : {};
      this.acceptanceCriteria = Array.isArray(this.taskToEdit.acceptance_criteria)
        ? this.taskToEdit.acceptance_criteria.map(c => ({ ...c }))
        : [];
      this.labelsInput = (this.taskToEdit.labels || []).join(', ');
      if (this.taskToEdit.attachments && Array.isArray(this.taskToEdit.attachments)) {
        this.attachments.set([...this.taskToEdit.attachments]);
      }
    } else {
      const activeProjId = this.projectService.activeProject()?.id;
      if (activeProjId) {
        this.projectId = activeProjId;
      } else if (this.defaultProjectId && this.defaultProjectId !== 'ALL' && this.defaultProjectId !== 'all') {
        this.projectId = this.defaultProjectId;
      } else {
        this.projectId = this.projectService.projects()[0]?.id || '';
      }
      this.severity = '';
      this.reproducibility = '';
      if (this.defaultMilestoneId) {
        this.milestoneId = this.defaultMilestoneId;
      }
      if (this.defaultSprintId) {
        this.sprintId = this.defaultSprintId;
      }
      if (this.defaultType) {
        this.type = this.defaultType;
      }
      this.parentId = '';
      if (this.defaultStatus) this.status = this.defaultStatus;
      if (this.defaultDueDate) this.dueDate = this.defaultDueDate;
    }
    await this.loadAssigneeOptions();
  }

  ngOnDestroy() {
    unregisterModal(this.modalId);
  }

  async loadAssigneeOptions() {
    try {
      const opts = await this.projectService.getWorkspaceMemberOptions(this.projectId, this.assignee);
      if (opts && opts.length > 0) {
        this.assigneeOptions = opts as SelectOption[];
        this.assigneeLoadError.set(false);
      } else {
        this.assigneeLoadError.set(true);
        this.assigneeOptions = [
          { value: 'Unassigned', label: 'Unassigned', icon: 'fi fi-rr-user-slash' },
          ...(this.assignee && this.assignee !== 'Unassigned' ? [{ value: this.assignee, label: this.assignee, icon: 'fi fi-rr-user' }] : [])
        ];
      }
    } catch (e) {
      console.warn('Failed to load workspace assignee options:', e);
      this.assigneeLoadError.set(true);
      this.assigneeOptions = [
        { value: 'Unassigned', label: 'Unassigned', icon: 'fi fi-rr-user-slash' },
        ...(this.assignee && this.assignee !== 'Unassigned' ? [{ value: this.assignee, label: this.assignee, icon: 'fi fi-rr-user' }] : [])
      ];
    }
    if (!this.assignee || this.assignee === 'Self') {
      this.assignee = 'Unassigned';
    }
  }

  ngAfterViewInit() {
    setTimeout(() => {
      if (this.titleInput) {
        this.titleInput.nativeElement.focus();
      }
    }, 50);
  }

  getAvailableStatuses(): Workflow[] {
    return this.workflowService.getWorkflowsForProject(this.projectId);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.processFiles(Array.from(input.files));
    }
    input.value = '';
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(true);
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(false);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.processFiles(Array.from(event.dataTransfer.files));
    }
  }

  async processFiles(files: File[]) {
    if (this.uploadingAttachments()) {
      this.taskShareService.showToast('Attachment upload in progress. Please wait.');
      return;
    }

    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      this.taskShareService.showToast('Please select valid image files.');
      return;
    }

    if (this.attachments().length + imageFiles.length > MAX_ATTACHMENTS_PER_TASK) {
      this.taskShareService.showToast(`Maximum ${MAX_ATTACHMENTS_PER_TASK} attachments allowed per task.`);
      return;
    }

    this.uploadingAttachments.set(true);
    this.uploadCount.set(imageFiles.length);

    try {
      let processedCount = 0;
      let remainingCount = imageFiles.length;

      for (const file of imageFiles) {
        this.uploadCount.set(remainingCount);

        if (file.size > MAX_ATTACHMENT_FILE_SIZE_BYTES) {
          this.taskShareService.showToast(`File "${file.name}" exceeds 10MB limit and was skipped.`);
          remainingCount--;
          continue;
        }

        try {
          const compressed = await compressImageFile(file);
          if (compressed) {
            const check = canAddAttachment(this.attachments(), compressed);
            if (!check.allowed) {
              this.taskShareService.showToast(check.reason || 'Cumulative task attachment size limit (1.5MB) reached.');
              break;
            }
            this.attachments.update(curr => [...curr, compressed]);
            processedCount++;
          }
        } catch (fileErr: any) {
          console.warn('[TaskModal] Image processing warning:', fileErr);
          const msg = fileErr?.message || `Failed to process image "${file.name}".`;
          this.taskShareService.showToast(msg);
        }

        remainingCount--;
        // Yield main event loop to allow GC and keep UI responsive between sequential files
        await new Promise(resolve => setTimeout(resolve, 15));
      }

      if (processedCount > 0) {
        this.taskShareService.showToast(`${processedCount} image(s) processed & attached.`);
      }
    } catch (err: any) {
      console.error('Error uploading image file:', err);
      this.taskShareService.showToast('Failed to process image file. Please try again.');
    } finally {
      this.uploadingAttachments.set(false);
      this.uploadCount.set(0);
    }
  }

  removeAttachment(index: number) {
    this.attachments.update(curr => curr.filter((_, i) => i !== index));
  }

  submitting = signal<boolean>(false);

  async saveTask() {
    this.submitted = true;
    if (this.titleError) return;

    this.submitting.set(true);
    try {
      this.title = this.title.trim();

    if (!this.projectId) {
      this.projectId = this.projectService.activeProject()?.id || (this.projectService.projects()[0]?.id || '');
    }

    const parsedLabels = sanitizeLabels(this.labelsInput.split(','));

    const available = this.getAvailableStatuses();
    const finalStatus = this.isEditMode
      ? (this.status || (available.length > 0 ? available[0].name : 'todo'))
      : (this.defaultStatus || (available.length > 0 ? available[0].name : 'todo'));
    const activeWf = available.find(w => w.name === finalStatus) || (available.length > 0 ? available[0] : undefined);

    const targetSeverity = (this.type === 'bug' && this.severity) ? (this.severity as TaskSeverity) : undefined;
    const targetReproducibility = (this.type === 'bug' && this.reproducibility) ? (this.reproducibility as TaskReproducibility) : undefined;

    let resTask: Task | undefined = undefined;

    if (this.isEditMode && this.taskToEdit) {
      const updated = await this.taskService.updateTask(
        this.taskToEdit.id,
        {
          title: this.title,
          description: this.description,
          project_id: this.projectId,
          workflow_id: activeWf?.id,
          type: this.type,
          status: finalStatus,
          priority: this.priority,
          severity: targetSeverity,
          reproducibility: targetReproducibility,
          assignee: this.assignee,
          start_date: this.startDate,
          due_date: this.dueDate,
          story_points: this.storyPoints !== null && this.storyPoints !== undefined && String(this.storyPoints) !== '' ? Number(this.storyPoints) : undefined,
          estimated_hours: this.estimatedHours !== null && this.estimatedHours !== undefined && String(this.estimatedHours) !== '' ? Number(this.estimatedHours) : undefined,
          labels: parsedLabels,
          attachments: this.attachments(),
          parent_id: this.parentId || undefined,
          milestone_id: this.milestoneId || undefined,
          sprint_id: this.sprintId || undefined,
          recurrence_rule: this.recurrenceRule !== 'none' ? this.recurrenceRule : undefined,
          recurrence_interval: this.recurrenceRule === 'custom' ? Math.max(1, Number(this.recurrenceInterval) || 1) : 1,
          recurrence_unit: this.recurrenceRule === 'custom' ? this.recurrenceUnit : undefined,
          recurrence_end_date: this.recurrenceRule !== 'none' && this.recurrenceEndDate ? this.recurrenceEndDate : undefined,
          custom_field_values: Object.keys(this.customFieldValues).length > 0 ? { ...this.customFieldValues } : undefined,
          acceptance_criteria: this.acceptanceCriteria.map(c => ({ ...c }))
        },
        this.initialUpdatedAt
      );
      if (!updated) {
        this.conflictError.set('Concurrent Edit Conflict: This task was modified by another user while you were editing. Your changes were canceled to prevent data loss.');
        return;
      }
      resTask = updated;
      this.taskShareService.showToast(`Task "${updated.title}" updated successfully!`);
    } else {
      const created = await this.taskService.createTask({
        title: this.title,
        description: this.description,
        project_id: this.projectId,
        workflow_id: activeWf?.id,
        type: this.type,
        status: finalStatus,
        priority: this.priority,
        severity: targetSeverity,
        reproducibility: targetReproducibility,
        assignee: this.assignee,
        start_date: this.startDate,
        due_date: this.dueDate,
        story_points: this.storyPoints !== null && this.storyPoints !== undefined && String(this.storyPoints) !== '' ? Number(this.storyPoints) : undefined,
        estimated_hours: this.estimatedHours !== null && this.estimatedHours !== undefined && String(this.estimatedHours) !== '' ? Number(this.estimatedHours) : undefined,
        remaining_hours: this.estimatedHours !== null && this.estimatedHours !== undefined && String(this.estimatedHours) !== '' ? Number(this.estimatedHours) : undefined,
        labels: parsedLabels,
        attachments: this.attachments(),
        parent_id: this.parentId || undefined,
        milestone_id: this.milestoneId || undefined,
        sprint_id: this.sprintId || undefined,
        recurrence_rule: this.recurrenceRule !== 'none' ? this.recurrenceRule : undefined,
        recurrence_interval: this.recurrenceRule === 'custom' ? Math.max(1, Number(this.recurrenceInterval) || 1) : 1,
        recurrence_unit: this.recurrenceRule === 'custom' ? this.recurrenceUnit : undefined,
        recurrence_end_date: this.recurrenceRule !== 'none' && this.recurrenceEndDate ? this.recurrenceEndDate : undefined,
        custom_field_values: Object.keys(this.customFieldValues).length > 0 ? { ...this.customFieldValues } : undefined,
        acceptance_criteria: this.acceptanceCriteria.map(c => ({ ...c }))
      });
      resTask = created;
      if (created) {
        this.taskShareService.showToast(`Task "${created.title}" created successfully!`);
      }
    }

      this.close.emit(resTask);
    } catch (err: any) {
      console.error('Error saving task:', err);
      this.taskShareService.showToast(err?.message || 'Failed to save task.');
    } finally {
      this.submitting.set(false);
    }
  }
}

