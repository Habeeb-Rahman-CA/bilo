import { Component, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProjectService } from '../../core/services/project/project.service';
import { WorkflowService } from '../../core/services/project/workflow.service';
import { WorkspaceService } from '../../core/services/ui/workspace.service';
import { TaskService } from '../../core/services/project/task.service';
import { PushNotificationService, NotificationEventType } from '../../core/services/platform/push-notification.service';
import { AuthService, MfaFactorSummary, OAuthProvider } from '../../core/services/auth/auth.service';
import { WebhookService, WEBHOOK_EVENTS } from '../../core/services/integrations/webhook.service';
import { AutomationService } from '../../core/services/integrations/automation.service';
import { ErrorMonitorService } from '../../core/services/platform/error-monitor.service';
import { KeyboardShortcutService } from '../../core/services/ui/keyboard-shortcut.service';
import {
  AUTOMATION_TRIGGERS,
  AUTOMATION_ACTIONS,
  BUILT_IN_AUTOMATION_PRESETS,
  formatAutomationRuleSummary
} from '../../core/utils/project/automation-engine.util';
import {
  Project,
  Workflow,
  CustomFieldType,
  ProjectRole,
  WebhookEventType,
  AutomationTriggerType,
  AutomationConditionField,
  AutomationConditionOperator,
  AutomationAction,
  AutomationActionType
} from '../../core/models/project.model';
import { copyToClipboard } from '../../core/utils/ui/clipboard.util';
import { formatShortDate } from '../../core/utils/ui/date.util';
import { PERMISSION_DEFINITIONS, PERMISSION_MATRIX, PROJECT_ROLES, ProjectPermission } from '../../core/utils/security/permissions.util';
import { ProjectAccessModalComponent } from '../../shared/components/modals/project-access-modal';
import { ProjectModalComponent } from '../../shared/components/modals/project-modal';
import { ConfirmModalComponent } from '../../shared/components/modals/confirm-modal';
import { ColorPickerComponent } from '../../shared/components/ui/color-picker';

export type SettingsSection = 'overview' | 'workflow' | 'notifications' | 'custom_fields' | 'permissions' | 'security' | 'integrations' | 'automations' | 'diagnostics';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, ProjectAccessModalComponent, ProjectModalComponent, ConfirmModalComponent, ColorPickerComponent],
  template: `
    <div class="settings-workspace font-mono">
      <!-- Top Banner Bar -->
      <div class="view-header-strip paper-panel">
        <div class="view-header-left">
          @if (activeSection() !== 'overview') {
            <button
              type="button"
              class="btn btn-ghost btn-xs back-btn font-mono"
              (click)="activeSection.set('overview')"
              title="Back to Settings Overview"
            >
              <i class="fi fi-rr-arrow-left"></i> Back to Settings
            </button>
            <span class="header-sep">/</span>
          }
          <span class="badge-mono">07 SETTINGS</span>
          <h2 class="view-header-title">
            @switch (activeSection()) {
              @case ('workflow') { Status Workflow Configuration }
              @case ('notifications') { Push Notification Settings }
              @case ('custom_fields') { Project Custom Fields }
              @case ('permissions') { Roles & Permissions Matrix }
              @case ('security') { Account & Security }
              @case ('integrations') { API & Webhooks }
              @case ('automations') { Automation Engine (WHEN / IF / THEN) }
              @case ('diagnostics') { Monitoring & Error Diagnostics }
              @default { Workspace Settings }
            }
          </h2>
          @if (activeProject(); as proj) {
            <span class="badge-mono text-cyan">
              <i [class]="proj.icon || 'fi fi-rr-folder'"></i> {{ proj.name }}
            </span>
            <span class="badge-mono badge-emerald">
              ROLE: {{ (projectService.getUserRole(proj.id) || 'owner').toUpperCase() }}
            </span>
          }
        </div>
      </div>

      <div class="settings-content">
        @switch (activeSection()) {

          <!-- SECTION 1: OVERVIEW & CARDS GRID -->
          @case ('overview') {
            @if (activeProject(); as proj) {
              <!-- Workspace Details Card -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <div class="proj-avatar-box" [style.border-color]="proj.color || '#06b6d4'">
                      @if (proj.image_url) {
                        <img [src]="proj.image_url" alt="Workspace Logo" class="proj-avatar-img" />
                      } @else {
                        <i [class]="proj.icon || 'fi fi-rr-folder'" [style.color]="proj.color || '#06b6d4'"></i>
                      }
                    </div>
                    <div>
                      <div class="title-with-badge">
                        <h3>{{ proj.name }}</h3>
                        <span class="badge-mono" [ngClass]="{
                          'badge-emerald': proj.status === 'active',
                          'badge-amber': proj.status === 'archived',
                          'badge-cyan': proj.status === 'completed'
                        }">
                          {{ (proj.status || 'active').toUpperCase() }}
                        </span>
                      </div>
                      <span class="sub-key-text">KEY: {{ proj.slug || proj.name.slice(0, 3).toUpperCase() }} • ID: {{ proj.id }}</span>
                    </div>
                  </div>
                  <div class="header-actions">
                    <button class="btn btn-secondary btn-xs" (click)="accessModalOpen.set(true)">
                      <i class="fi fi-rr-link text-cyan"></i> Invite via Link
                    </button>
                    <button class="btn btn-secondary btn-xs" (click)="editProjectModalOpen.set(true)">
                      <i class="fi fi-rr-edit"></i> Edit Details
                    </button>
                    <button class="btn btn-secondary btn-xs" (click)="accessModalOpen.set(true)">
                      <i class="fi fi-rr-users-alt"></i> Members & Access
                    </button>
                  </div>
                </div>

                <!-- Workspace Quick Metrics Strip -->
                <div class="metrics-strip">
                  <div class="metric-item">
                    <span class="metric-num">{{ getWorkspaceTaskCount(proj.id) }}</span>
                    <span class="metric-label">Total Tasks</span>
                  </div>
                  <div class="metric-item">
                    <span class="metric-num text-emerald">{{ getWorkspaceCompletedTaskCount(proj.id) }}</span>
                    <span class="metric-label">Completed</span>
                  </div>
                  <div class="metric-item">
                    <span class="metric-num text-cyan">{{ columns.length }}</span>
                    <span class="metric-label">Status Columns</span>
                  </div>
                  <div class="metric-item">
                    <span class="metric-num text-amber">{{ getWorkspaceMemberCount(proj.id) }}</span>
                    <span class="metric-label">Members</span>
                  </div>
                </div>

                <!-- Detailed Information Grid -->
                <div class="project-info-grid">
                  <div class="info-group">
                    <label class="info-label">WORKSPACE SLUG / KEY</label>
                    <div class="info-value">
                      <span class="badge-mono">{{ proj.slug || proj.name.slice(0, 3).toUpperCase() }}</span>
                    </div>
                  </div>

                  <div class="info-group">
                    <label class="info-label">COLOR ACCENT</label>
                    <div class="info-value">
                      <span class="color-swatch-pill" [style.background-color]="proj.color || '#06b6d4'"></span>
                      <span>{{ proj.color || '#06b6d4' }}</span>
                    </div>
                  </div>


                  <div class="info-group">
                    <label class="info-label">CREATED DATE</label>
                    <div class="info-value">
                      <i class="fi fi-rr-calendar text-muted"></i>
                      <span>{{ formatDate(proj.created_at) }}</span>
                    </div>
                  </div>

                  <div class="info-group full-width">
                    <label class="info-label">TAGS / TECH STACK</label>
                    <div class="info-labels-row">
                      @if (proj.labels && proj.labels.length > 0) {
                        @for (lbl of proj.labels; track lbl) {
                          <span class="tag-pill font-mono">#{{ lbl }}</span>
                        }
                      } @else {
                        <span class="text-muted font-mono">No tech stack labels assigned</span>
                      }
                    </div>
                  </div>

                  <div class="info-group full-width">
                    <label class="info-label">DESCRIPTION / SUMMARY</label>
                    <p class="info-desc">{{ proj.description || 'No description configured for this workspace.' }}</p>
                  </div>
                </div>
              </div>

              <!-- Settings Categories Cards Grid -->
              <div class="settings-cards-grid">
                <!-- Card 1: Workflow Configuration -->
                <div class="setting-nav-card paper-panel" (click)="activeSection.set('workflow')">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-cyan">
                      <i class="fi fi-rr-layout-fluid"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Status Workflow</span>
                        <span class="badge-mono text-cyan">{{ columns.length }} COLUMNS</span>
                      </h4>
                      <p class="nav-card-desc">
                        Configure Kanban board columns, status names, and custom colors per workspace.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">Customize Kanban & Backlog statuses</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Configure <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 2: Push Notifications -->
                <div class="setting-nav-card paper-panel" (click)="activeSection.set('notifications')">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-amber">
                      <i class="fi fi-rr-bell-ring"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Push Notifications</span>
                        <span class="badge-mono" [ngClass]="pushService.notificationsEnabled() ? 'badge-emerald' : 'badge-amber'">
                          {{ pushService.notificationsEnabled() ? 'ACTIVE' : 'PAUSED' }}
                        </span>
                      </h4>
                      <p class="nav-card-desc">
                        Manage PWA web push alerts, browser permissions, triggers, and dispatch logs.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">Manage permissions & triggers</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Manage <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 3: Custom Fields -->
                <div class="setting-nav-card paper-panel" (click)="activeSection.set('custom_fields')">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-cyan">
                      <i class="fi fi-rr-apps-add"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Custom Fields</span>
                        <span class="badge-mono text-cyan">{{ (proj.custom_fields || []).length }} FIELDS</span>
                      </h4>
                      <p class="nav-card-desc">
                        Define project-specific fields: Text, Number, Boolean, Select, Multi-Select, Date, User, and URL.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">Environment, Component, Customer, Release, Team</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Configure <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>
                <!-- Card 4: Roles & Permissions Matrix -->
                <div class="setting-nav-card paper-panel" (click)="activeSection.set('permissions')">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-emerald">
                      <i class="fi fi-rr-shield-check"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Roles & Permissions</span>
                        <span class="badge-mono badge-emerald">{{ (projectService.getUserRole(proj.id) || 'owner').toUpperCase() }}</span>
                      </h4>
                      <p class="nav-card-desc">
                        Review the server-enforced permission matrix for Owner, Admin, Member, and Viewer roles.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">RLS & server-side enforcement</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      View Matrix <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 5: Account & Security -->
                <div class="setting-nav-card paper-panel" (click)="openSecuritySection()">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-amber">
                      <i class="fi fi-rr-lock"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Account & Security</span>
                        <span class="badge-mono" [ngClass]="authService?.isEmailVerified() ? 'badge-emerald' : 'badge-amber'">
                          {{ authService?.isEmailVerified() ? 'VERIFIED' : 'CHECK' }}
                        </span>
                      </h4>
                      <p class="nav-card-desc">
                        Manage OAuth (GitHub, Google, Microsoft), password reset, email verification, 2FA/MFA, active sessions, and account deletion.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">2FA, sessions & account controls</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Manage <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 6: API & Webhooks -->
                <div class="setting-nav-card paper-panel" (click)="openIntegrationsSection(proj.id)">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-cyan">
                      <i class="fi fi-rr-plug-connection"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>API & Webhooks</span>
                        <span class="badge-mono text-cyan">
                          {{ (webhookService?.getWebhooksForProject(proj.id) || []).length }} HOOKS
                        </span>
                      </h4>
                      <p class="nav-card-desc">
                        Generate scoped REST API keys (Projects, Tasks, Comments API) and configure outbound webhooks with HMAC signing.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">task.created, updated, completed, assigned, comment.created</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Configure <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 7: Automation Engine -->
                <div class="setting-nav-card paper-panel" (click)="openAutomationsSection(proj.id)">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-emerald">
                      <i class="fi fi-rr-bolt"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Automation Engine</span>
                        <span class="badge-mono badge-emerald">
                          {{ (automationService?.getRulesForProject(proj.id) || []).length }} RULES
                        </span>
                      </h4>
                      <p class="nav-card-desc">
                        Build WHEN / IF / THEN workflow rules: auto-archive on Done, alert admins on Urgent, and auto-complete on PR merge.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">WHEN → IF → THEN rule builder</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Automate <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>

                <!-- Card 8: Monitoring & Error Diagnostics -->
                <div class="setting-nav-card paper-panel" (click)="activeSection.set('diagnostics')">
                  <div class="nav-card-header">
                    <div class="nav-card-icon text-rose">
                      <i class="fi fi-rr-pulse"></i>
                    </div>
                    <div class="nav-card-info">
                      <h4 class="nav-card-title">
                        <span>Monitoring & Diagnostics</span>
                        <span class="badge-mono" [ngClass]="(errorMonitor?.unresolvedCount() || 0) > 0 ? 'badge-rose' : 'badge-emerald'">
                          {{ (errorMonitor?.unresolvedCount() || 0) > 0 ? (errorMonitor?.unresolvedCount() + ' ALERTS') : 'HEALTHY' }}
                        </span>
                      </h4>
                      <p class="nav-card-desc">
                        Track runtime errors, failed sync operations with retry, API errors, Service Worker failures, and performance timings.
                      </p>
                    </div>
                  </div>
                  <div class="nav-card-footer">
                    <span class="footer-hint">Errors, sync retries & performance</span>
                    <button type="button" class="btn btn-secondary btn-xs">
                      Inspect <i class="fi fi-rr-angle-small-right"></i>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Danger Zone Card -->
              <div class="danger-zone-card paper-panel">
                <div class="danger-header">
                  <div class="danger-title-wrap">
                    <i class="fi fi-rr-triangle-warning text-rose danger-icon"></i>
                    <div>
                      <h4 class="danger-card-title text-rose">Danger Zone</h4>
                      <span class="danger-card-sub">Irreversible workspace action</span>
                    </div>
                  </div>
                  <span class="badge-mono badge-rose">DANGER</span>
                </div>

                <div class="danger-content font-mono">
                  <div class="danger-desc-wrap">
                    <strong>Delete Workspace "{{ proj.name }}"</strong>
                    <p class="danger-desc-text">
                      Permanently delete <strong>{{ proj.name }}</strong> (<code>{{ (proj.slug || proj.name).toUpperCase() }}</code>), all {{ getWorkspaceTaskCount(proj.id) }} task(s), Kanban status workflows, task comments, and project activity history.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm font-mono btn-delete-ws"
                    [disabled]="!canDeleteProject(proj.id)"
                    [title]="canDeleteProject(proj.id) ? 'Delete this workspace' : 'Only the project owner can delete this workspace'"
                    (click)="openDeleteWorkspaceModal(proj)"
                  >
                    <i class="fi fi-rr-trash"></i>
                    {{ canDeleteProject(proj.id) ? 'Delete Workspace' : 'Owner Only' }}
                  </button>
                </div>
              </div>
            } @else {
              <div class="empty-state paper-panel font-mono">
                <i class="fi fi-rr-folder-open empty-icon"></i>
                <h3>No Active Workspace Selected</h3>
                <p>Please select a workspace project from the workspace switcher in the top bar.</p>
              </div>
            }
          }

          <!-- SECTION 2: WORKFLOW CONFIGURATION PAGE -->
          @case ('workflow') {
            @if (activeProject(); as proj) {
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-layout-fluid text-cyan"></i>
                    <h3>Status Workflow Configuration</h3>
                  </div>
                  <div class="header-actions">
                    <button
                      type="button"
                      class="btn btn-secondary btn-xs"
                      (click)="applySequentialPreset(proj.id)"
                      title="Set strict sequential pipeline (Start -> To Do -> In Progress -> In Review -> Done)"
                    >
                      <i class="fi fi-rr-diagram-project text-cyan"></i> Sequential Pipeline
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary btn-xs"
                      (click)="applyAllowAllPreset(proj.id)"
                      title="Allow transitions between all status columns"
                    >
                      <i class="fi fi-rr-globe text-emerald"></i> Allow All
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-xs text-rose"
                      (click)="resetToDefaults(proj.id)"
                      title="Reset status columns to default backlog workflow"
                    >
                      <i class="fi fi-rr-refresh"></i> Reset Defaults
                    </button>
                  </div>
                </div>

                <p class="section-subtext">
                  Configure status columns and allowed transition rules for <strong>{{ proj.name }}</strong>.
                </p>

                @if (!canManageWorkflow(proj.id)) {
                  <div class="perm-readonly-banner font-mono">
                    <i class="fi fi-rr-lock text-amber"></i>
                    <span>Read-only: Only project <strong>Owners</strong> and <strong>Admins</strong> can modify workflow columns or transitions.</span>
                  </div>
                }

                <div class="rules-section-wrapper">
                  <div class="columns-list">
                    @if (columns.length === 0) {
                        <div class="empty-list">
                          <i class="fi fi-rr-info empty-icon"></i>
                          <p>No workflow status columns defined. Add your first status column below!</p>
                        </div>
                      } @else {
                        @for (col of columns; track col.id; let i = $index) {
                          @let isAllowAll = col.allow_all_transitions !== false;

                          <div class="column-item-card paper-panel font-mono">
                            <div class="column-item-top">
                              <span class="drag-handle"><i class="fi fi-rr-menu-dots-vertical"></i></span>

                              <app-color-picker
                                [(color)]="col.color"
                                title="Column accent color"
                              ></app-color-picker>

                              <input
                                type="text"
                                class="form-input col-name-input"
                                [(ngModel)]="col.name"
                                placeholder="Status Column Name (e.g. In Review, Testing)"
                              />

                              <div class="col-actions">
                                @if (i > 0) {
                                  <button type="button" class="btn btn-ghost btn-xs btn-icon" (click)="moveColumn(i, -1)" title="Move left / up">
                                    <i class="fi fi-rr-angle-left"></i>
                                  </button>
                                }
                                @if (i < columns.length - 1) {
                                  <button type="button" class="btn btn-ghost btn-xs btn-icon" (click)="moveColumn(i, 1)" title="Move right / down">
                                    <i class="fi fi-rr-angle-right"></i>
                                  </button>
                                }
                                <button type="button" class="btn btn-ghost btn-xs btn-icon btn-danger" (click)="removeColumn(col, i)" title="Delete status column">
                                  <i class="fi fi-rr-trash"></i>
                                </button>
                              </div>
                            </div>

                            <!-- Transition Rules Configuration Row -->
                            <div class="transition-rules-config">
                              <div class="rule-toggle-line">
                                <label class="checkbox-label">
                                  <input
                                    type="checkbox"
                                    [checked]="isAllowAll"
                                    (change)="toggleAllowAllForColumn(col, $event)"
                                  />
                                  <span>Allow transitions from <strong>ANY</strong> status</span>
                                </label>
                              </div>

                              @if (!isAllowAll) {
                                <div class="allowed-from-picker">
                                  <span class="picker-label">Allowed Predecessors (Incoming Statuses):</span>
                                  <div class="predecessor-chips">
                                    @for (pred of columns; track pred.id) {
                                      @if (pred.id !== col.id) {
                                        @let isChecked = (col.allowed_transitions || []).includes(pred.id);
                                        <button
                                          type="button"
                                          class="pred-toggle-chip"
                                          [class.chip-active]="isChecked"
                                          (click)="togglePredecessor(col, pred.id)"
                                        >
                                          <span class="dot" [style.background-color]="pred.color"></span>
                                          {{ pred.name }}
                                          @if (isChecked) { <i class="fi fi-rr-check"></i> }
                                        </button>
                                      }
                                    }
                                  </div>
                                </div>
                              }
                            </div>
                          </div>
                        }
                      }
                    </div>

                    <!-- Add Column Row -->
                    <div class="add-col-row">
                      <input
                        type="text"
                        class="form-input new-col-input"
                        placeholder="New status column name (e.g. QA Review, Deployment)..."
                        [(ngModel)]="newColumnName"
                        (keyup.enter)="addNewWorkflowColumn(proj.id)"
                      />
                    </div>
                  </div>

                <div class="card-footer">
                  @if (savedToast()) {
                    <span class="save-toast-msg text-emerald font-mono">
                      <i class="fi fi-rr-check-circle"></i> Workflow transition rules saved successfully!
                    </span>
                  } @else {
                    <span>&nbsp;</span>
                  }

                  <button type="button" class="btn btn-primary btn-sm font-mono" [disabled]="!canManageWorkflow(proj.id)" (click)="saveWorkflowChanges(proj.id)">
                    <i class="fi fi-rr-check"></i> Save Workflow Rules
                  </button>
                </div>
              </div>
            }
          }

          <!-- SECTION 4: CUSTOM FIELDS PAGE -->
          @case ('custom_fields') {
            @if (activeProject(); as proj) {
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-apps-add text-cyan"></i>
                    <h3>Project Custom Fields</h3>
                  </div>
                  <span class="badge-mono text-cyan">{{ (proj.custom_fields || []).length }} DEFINED</span>
                </div>

                <p class="section-subtext">
                  Add tailored metadata fields for tasks in <strong>{{ proj.name }}</strong> (e.g., Environment, Component, Customer, Release, Team).
                </p>

                <!-- Add New Custom Field Form -->
                <div style="display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid var(--border-color); border-radius: 8px; margin-bottom: 16px;">
                  <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 180px;">
                      <label style="display: block; font-size: 0.7rem; color: var(--text-muted); margin-bottom: 4px;">FIELD NAME *</label>
                      <input
                        type="text"
                        class="form-input font-mono"
                        [(ngModel)]="newCustomFieldName"
                        placeholder="e.g. Environment, Component, Customer..."
                      />
                    </div>
                    <div style="min-width: 170px;">
                      <label style="display: block; font-size: 0.7rem; color: var(--text-muted); margin-bottom: 4px;">FIELD TYPE</label>
                      <select class="form-input font-mono" [(ngModel)]="newCustomFieldType">
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="boolean">Boolean (Yes / No)</option>
                        <option value="select">Select (Single)</option>
                        <option value="multi_select">Multi-Select</option>
                        <option value="date">Date</option>
                        <option value="user">User</option>
                        <option value="url">URL</option>
                      </select>
                    </div>
                  </div>

                  @if (newCustomFieldType === 'select' || newCustomFieldType === 'multi_select') {
                    <div>
                      <label style="display: block; font-size: 0.7rem; color: var(--text-muted); margin-bottom: 4px;">OPTIONS (COMMA-SEPARATED)</label>
                      <input
                        type="text"
                        class="form-input font-mono"
                        [(ngModel)]="newCustomFieldOptions"
                        placeholder="e.g. Production, Staging, Development"
                      />
                    </div>
                  }

                  <div style="display: flex; justify-content: flex-end;">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm font-mono"
                      (click)="addProjectCustomField(proj.id)"
                      [disabled]="!newCustomFieldName.trim()"
                    >
                      <i class="fi fi-rr-plus"></i> Add Custom Field
                    </button>
                  </div>
                </div>

                <!-- Existing Custom Fields List -->
                @if ((proj.custom_fields || []).length === 0) {
                  <div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 0.8rem;">
                    No custom fields defined for this project yet.
                  </div>
                } @else {
                  <div style="display: flex; flex-direction: column; gap: 8px;">
                    @for (field of proj.custom_fields || []; track field.id) {
                      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border: 1px solid var(--border-color); border-radius: 6px;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                          <strong>{{ field.name }}</strong>
                          <span class="badge-mono text-cyan">{{ field.type.replace('_', ' ').toUpperCase() }}</span>
                          @if (field.options && field.options.length > 0) {
                            <span style="font-size: 0.72rem; color: var(--text-muted);">({{ field.options.join(', ') }})</span>
                          }
                        </div>
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs text-rose"
                          (click)="removeProjectCustomField(proj.id, field.id)"
                          title="Delete custom field"
                        >
                          <i class="fi fi-rr-trash"></i>
                        </button>
                      </div>
                    }
                  </div>
                }
              </div>
            }
          }

          <!-- SECTION 3: PUSH NOTIFICATIONS PAGE -->
          @case ('notifications') {
            <div class="settings-card paper-panel">
              <div class="card-header">
                <div class="header-title">
                  <i class="fi fi-rr-bell-ring text-amber"></i>
                  <h3>Push Notification Settings</h3>
                </div>
              </div>

              <p class="section-subtext">
                Manage Web Push notification alerts, browser permissions, and real-time event triggers.
              </p>

              <!-- Permission Status Banner -->
              <div class="status-box" [ngClass]="{
                'status-granted': pushService.permissionStatus() === 'granted',
                'status-denied': pushService.permissionStatus() === 'denied',
                'status-default': pushService.permissionStatus() === 'default',
                'status-unsupported': pushService.permissionStatus() === 'unsupported'
              }">
                <div class="status-left">
                  @if (pushService.permissionStatus() === 'granted') {
                    <i class="fi fi-rr-check-circle icon-lg text-emerald"></i>
                    <div>
                      <strong>Browser Permission Granted</strong>
                      <p class="status-desc">Web Push notifications are allowed in this browser.</p>
                    </div>
                  } @else if (pushService.permissionStatus() === 'denied') {
                    <i class="fi fi-rr-cross-circle icon-lg text-rose"></i>
                    <div>
                      <strong>Browser Permission Blocked</strong>
                      <p class="status-desc">Notifications are blocked in your browser site settings.</p>
                    </div>
                  } @else if (pushService.permissionStatus() === 'default') {
                    <i class="fi fi-rr-info icon-lg text-amber"></i>
                    <div>
                      <strong>Permission Action Required</strong>
                      <p class="status-desc">Click Grant Permission to enable Web Push alerts.</p>
                    </div>
                  } @else {
                    <i class="fi fi-rr-ban icon-lg text-muted"></i>
                    <div>
                      <strong>Unsupported Browser</strong>
                      <p class="status-desc">Desktop Push Notifications API is not supported in this browser.</p>
                    </div>
                  }
                </div>

                <div class="status-action">
                  @if (pushService.permissionStatus() === 'default') {
                    <button class="btn btn-primary btn-xs" (click)="pushService.requestPermission()">
                      <i class="fi fi-rr-bell-ring"></i> Grant Permission
                    </button>
                  } @else if (pushService.permissionStatus() === 'granted') {
                    <button class="btn btn-secondary btn-xs" (click)="pushService.sendTestNotification()">
                      <i class="fi fi-rr-paper-plane"></i> Send Test Notification
                    </button>
                  }
                </div>
              </div>

              <!-- Notification Toggles & Controls -->
              <div class="toggle-list">
                <!-- Master Push Toggle -->
                <div class="toggle-item master-toggle">
                  <div class="toggle-info">
                    <span class="toggle-title">
                      <i class="fi fi-rr-signal-alt text-amber"></i> Master Push Notification Switch
                    </span>
                    <span class="toggle-desc">Enable or pause all Web Push alerts from Bilo PWA</span>
                  </div>
                  <button
                    class="btn btn-xs font-mono"
                    [class.btn-primary]="pushService.isSupported() && pushService.notificationsEnabled()"
                    [class.btn-secondary]="!pushService.isSupported() || !pushService.notificationsEnabled()"
                    [disabled]="!pushService.isSupported()"
                    (click)="pushService.toggleNotifications()"
                    [title]="!pushService.isSupported() ? 'Push notifications not supported in this browser' : ''"
                  >
                    {{ !pushService.isSupported() ? 'UNSUPPORTED' : pushService.notificationsEnabled() ? 'ENABLED' : 'DISABLED' }}
                  </button>
                </div>

                <!-- Notification Channels (Push, In-App, Email) -->
                <div class="toggle-item" style="flex-direction: column; align-items: stretch; gap: 10px;">
                  <div class="toggle-info">
                    <span class="toggle-title"><i class="fi fi-rr-share text-cyan"></i> Notification Channels</span>
                    <span class="toggle-desc">Choose where Bilo delivers alerts</span>
                  </div>
                  <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button type="button" class="btn btn-xs font-mono" [class.btn-primary]="pushService.channels().inApp" [class.btn-secondary]="!pushService.channels().inApp" (click)="pushService.toggleChannel('inApp')">
                      In-App: {{ pushService.channels().inApp ? 'ON' : 'OFF' }}
                    </button>
                    <button type="button" class="btn btn-xs font-mono" [class.btn-primary]="pushService.channels().push" [class.btn-secondary]="!pushService.channels().push" (click)="pushService.toggleChannel('push')">
                      Web Push: {{ pushService.channels().push ? 'ON' : 'OFF' }}
                    </button>
                    <button type="button" class="btn btn-xs font-mono" [class.btn-primary]="pushService.channels().email" [class.btn-secondary]="!pushService.channels().email" (click)="pushService.toggleChannel('email')">
                      Email: {{ pushService.channels().email ? 'ON' : 'OFF' }}
                    </button>
                  </div>
                </div>

                <!-- Granular Event Triggers -->
                <div class="toggle-item" style="flex-direction: column; align-items: stretch; gap: 8px;">
                  <div class="toggle-info">
                    <span class="toggle-title"><i class="fi fi-rr-bell text-amber"></i> Event Triggers</span>
                    <span class="toggle-desc">Configure which workspace events generate notifications</span>
                  </div>
                  <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 6px;">
                    @for (ev of notificationEventItems; track ev.type) {
                      <label style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.74rem; cursor: pointer;">
                        <input type="checkbox" [checked]="pushService.isEventEnabled(ev.type)" (change)="pushService.toggleEventPreference(ev.type)" />
                        <span>{{ ev.label }}</span>
                      </label>
                    }
                  </div>
                </div>

                <!-- Trigger 1: Task Creation -->
                <div class="toggle-item" [class.item-disabled]="!pushService.isSupported()">
                  <div class="toggle-info">
                    <span class="toggle-title">
                      <i class="fi fi-rr-add text-emerald"></i> New Task Creation Alerts
                    </span>
                    <span class="toggle-desc">Receive notification whenever a new task is created</span>
                  </div>
                  <button
                    class="toggle-checkbox"
                    [class.checked]="pushService.isSupported() && pushService.notifyOnTaskCreate()"
                    [disabled]="!pushService.isSupported()"
                    (click)="pushService.toggleSetting('create')"
                    [title]="!pushService.isSupported() ? 'Push notifications not supported in this browser' : ''"
                  >
                    <i [class]="pushService.isSupported() && pushService.notifyOnTaskCreate() ? 'fi fi-rr-check' : ''"></i>
                  </button>
                </div>

                <!-- Trigger 2: Task Status Change -->
                <div class="toggle-item" [class.item-disabled]="!pushService.isSupported()">
                  <div class="toggle-info">
                    <span class="toggle-title">
                      <i class="fi fi-rr-refresh text-cyan"></i> Task Status Change Alerts
                    </span>
                    <span class="toggle-desc">Receive notification when any task's status changes</span>
                  </div>
                  <button
                    class="toggle-checkbox"
                    [class.checked]="pushService.isSupported() && pushService.notifyOnStatusChange()"
                    [disabled]="!pushService.isSupported()"
                    (click)="pushService.toggleSetting('status_change')"
                    [title]="!pushService.isSupported() ? 'Push notifications not supported in this browser' : ''"
                  >
                    <i [class]="pushService.isSupported() && pushService.notifyOnStatusChange() ? 'fi fi-rr-check' : ''"></i>
                  </button>
                </div>
              </div>

              <!-- Recent Dispatched Notifications Log -->
              <div class="logs-section">
                <div class="logs-header">
                  <span class="info-label">RECENT NOTIFICATION DISPATCH LOG ({{ pushService.notificationHistory().length }})</span>
                  @if (pushService.notificationHistory().length > 0) {
                    <button class="btn btn-ghost btn-xs text-rose" (click)="pushService.clearHistory()">
                      <i class="fi fi-rr-trash"></i> Clear Log
                    </button>
                  }
                </div>

                @if (pushService.notificationHistory().length === 0) {
                  <div class="empty-log-box font-mono">
                    <i class="fi fi-rr-bell-slash text-muted empty-icon"></i>
                    <p>No push notifications dispatched in this session yet.</p>
                  </div>
                } @else {
                  <div class="log-list">
                    @for (log of pushService.notificationHistory(); track log.id) {
                      <div class="log-item">
                        <div class="log-details">
                          <div class="log-title-row">
                            <span class="log-title"><i class="fi fi-rr-bell text-amber"></i> {{ log.title }}</span>
                            <span class="log-time">{{ log.time }}</span>
                          </div>
                          <p class="log-body">{{ log.body }}</p>
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </div>
          }
          <!-- SECTION 5: ROLES & PERMISSIONS MATRIX -->
          @case ('permissions') {
            @if (activeProject(); as proj) {
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-shield-check text-emerald"></i>
                    <h3>Role Permission Matrix</h3>
                  </div>
                  <div class="header-actions">
                    <span class="badge-mono badge-emerald">
                      YOUR ROLE: {{ (projectService.getUserRole(proj.id) || 'owner').toUpperCase() }}
                    </span>
                    <button type="button" class="btn btn-secondary btn-xs" (click)="accessModalOpen.set(true)">
                      <i class="fi fi-rr-users-alt"></i> Manage Members
                    </button>
                  </div>
                </div>
                <p class="section-subtext">
                  Permissions are enforced both in the UI and server-side via PostgreSQL Row Level Security (RLS) policies and triggers.
                </p>

                <div class="rbac-table-wrap">
                  <table class="rbac-matrix-table font-mono">
                    <thead>
                      <tr>
                        <th>Action</th>
                        @for (role of rolesList; track role) {
                          <th [class.active-role-col]="(projectService.getUserRole(proj.id) || 'owner') === role">
                            {{ role | titlecase }}
                          </th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (perm of permissionDefs; track perm.key) {
                        <tr>
                          <td>
                            <div class="perm-name">{{ perm.label }}</div>
                            <div class="perm-desc">{{ perm.description }}</div>
                          </td>
                          @for (role of rolesList; track role) {
                            <td [class.active-role-col]="(projectService.getUserRole(proj.id) || 'owner') === role">
                              @if (roleHasPerm(role, perm.key)) {
                                <span class="rbac-yes">✓</span>
                              } @else {
                                <span class="rbac-no">—</span>
                              }
                            </td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
          }
          <!-- SECTION 6: ACCOUNT & SECURITY -->
          @case ('security') {
            <div class="security-sections-stack">
              @if (securityBanner(); as banner) {
                <div class="security-banner font-mono" [class.error]="banner.error">
                  <i [class]="banner.error ? 'fi fi-rr-exclamation text-rose' : 'fi fi-rr-check-circle text-emerald'"></i>
                  <span>{{ banner.text }}</span>
                </div>
              }

              <!-- 1. Identity & Email Verification -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-envelope text-cyan"></i>
                    <h3>Identity & Email Verification</h3>
                  </div>
                  <span class="badge-mono" [ngClass]="authService?.isEmailVerified() ? 'badge-emerald' : 'badge-amber'">
                    {{ authService?.isEmailVerified() ? 'EMAIL VERIFIED' : 'UNVERIFIED' }}
                  </span>
                </div>
                <div class="security-row font-mono">
                  <div>
                    <div class="sec-label">SIGNED IN AS</div>
                    <div class="sec-val">{{ authService?.userEmail() || 'Local Workspace User' }}</div>
                    <div class="sec-sub">Primary provider: <strong>{{ (authService?.authProvider() || 'email').toUpperCase() }}</strong></div>
                  </div>
                  @if (!authService?.isEmailVerified() && authService?.userEmail()) {
                    <button type="button" class="btn btn-secondary btn-xs" [disabled]="securityBusy()" (click)="resendVerification()">
                      <i class="fi fi-rr-paper-plane"></i> Resend Verification Email
                    </button>
                  }
                </div>

                <!-- OAuth Quick Connect / Sign-In -->
                <div class="oauth-providers-bar font-mono">
                  <span class="sec-label">OAUTH PROVIDERS</span>
                  <div class="oauth-btn-row">
                    <button type="button" class="btn btn-secondary btn-xs" (click)="connectOAuth('github')">
                      <i class="fi fi-brands-github"></i> GitHub
                    </button>
                    <button type="button" class="btn btn-secondary btn-xs" (click)="connectOAuth('google')">
                      <i class="fi fi-brands-google"></i> Google
                    </button>
                    <button type="button" class="btn btn-secondary btn-xs" (click)="connectOAuth('azure')">
                      <i class="fi fi-brands-microsoft"></i> Microsoft
                    </button>
                  </div>
                </div>
              </div>

              <!-- 2. Password Management & Reset -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-key text-amber"></i>
                    <h3>Password & Recovery</h3>
                  </div>
                  <button type="button" class="btn btn-secondary btn-xs" [disabled]="securityBusy()" (click)="sendResetLink()">
                    <i class="fi fi-rr-envelope"></i> Send Password Reset Email
                  </button>
                </div>
                <div class="password-update-grid font-mono">
                  <input
                    type="password"
                    class="form-input"
                    placeholder="New password (min 6 chars)"
                    [(ngModel)]="newPasswordInput"
                  />
                  <input
                    type="password"
                    class="form-input"
                    placeholder="Confirm new password"
                    [(ngModel)]="confirmNewPasswordInput"
                  />
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    [disabled]="securityBusy() || newPasswordInput.length < 6 || newPasswordInput !== confirmNewPasswordInput"
                    (click)="updateAccountPassword()"
                  >
                    <i class="fi fi-rr-check"></i> Update Password
                  </button>
                </div>
              </div>

              <!-- 3. Two-Factor Authentication (MFA / 2FA) -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-shield-check text-emerald"></i>
                    <h3>Two-Factor Authentication (MFA / 2FA)</h3>
                  </div>
                  <span class="badge-mono" [ngClass]="mfaFactors().length > 0 ? 'badge-emerald' : 'badge-amber'">
                    {{ mfaFactors().length > 0 ? (mfaFactors().length + ' FACTOR ACTIVE') : 'NOT ENABLED' }}
                  </span>
                </div>
                <p class="section-subtext">
                  Protect your account with an authenticator app (TOTP — Google Authenticator, 1Password, Authy).
                </p>

                @if (mfaFactors().length > 0) {
                  <div class="mfa-factors-list font-mono">
                    @for (f of mfaFactors(); track f.id) {
                      <div class="mfa-factor-row">
                        <div>
                          <strong>{{ f.friendlyName }}</strong>
                          <span class="badge-mono badge-emerald" style="margin-left: 0.5rem;">{{ f.status.toUpperCase() }}</span>
                        </div>
                        <button type="button" class="btn btn-ghost btn-xs text-rose" [disabled]="securityBusy()" (click)="disableMfaFactor(f.id)">
                          <i class="fi fi-rr-trash"></i> Disable
                        </button>
                      </div>
                    }
                  </div>
                }

                @if (mfaEnrollment(); as enroll) {
                  <div class="mfa-enroll-box paper-panel font-mono">
                    <div class="mfa-enroll-grid">
                      @if (enroll.qrCode) {
                        <img [src]="enroll.qrCode" alt="2FA QR Code" class="mfa-qr-img" />
                      }
                      <div class="mfa-enroll-details">
                        <div class="sec-label">SCAN QR OR ENTER SECRET KEY</div>
                        <code class="mfa-secret-code">{{ enroll.secret }}</code>
                        <div class="mfa-verify-row">
                          <input
                            type="text"
                            class="form-input"
                            placeholder="6-digit code"
                            maxlength="6"
                            [(ngModel)]="mfaVerifyCode"
                          />
                          <button type="button" class="btn btn-primary btn-sm" [disabled]="securityBusy() || mfaVerifyCode.trim().length < 6" (click)="confirmMfaEnrollment()">
                            Verify & Activate
                          </button>
                          <button type="button" class="btn btn-ghost btn-sm" (click)="mfaEnrollment.set(null)">
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                } @else {
                  <button type="button" class="btn btn-secondary btn-sm font-mono" [disabled]="securityBusy()" (click)="startMfaEnrollment()">
                    <i class="fi fi-rr-shield-plus text-emerald"></i> Enable 2FA Authenticator App
                  </button>
                }
              </div>

              <!-- 4. Active Sessions & Revocation -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-laptop text-cyan"></i>
                    <h3>Active Sessions & Revocation</h3>
                  </div>
                  <span class="badge-mono badge-cyan">CURRENT SESSION</span>
                </div>
                @if (getSessionSummary(); as sess) {
                  <div class="session-summary-grid font-mono">
                    <div class="session-item">
                      <span class="sec-label">DEVICE / BROWSER</span>
                      <span class="sec-val">{{ sess.deviceLabel }}</span>
                    </div>
                    <div class="session-item">
                      <span class="sec-label">AUTH PROVIDER</span>
                      <span class="sec-val">{{ sess.provider.toUpperCase() }}</span>
                    </div>
                    <div class="session-item">
                      <span class="sec-label">LAST SIGN-IN</span>
                      <span class="sec-val">{{ sess.lastSignInAt ? formatDate(sess.lastSignInAt) : 'Active now' }}</span>
                    </div>
                    <div class="session-item">
                      <span class="sec-label">TOKEN EXPIRES</span>
                      <span class="sec-val">{{ sess.expiresAt ? formatDate(sess.expiresAt) : 'Session managed' }}</span>
                    </div>
                  </div>
                }
                <div class="session-actions-bar font-mono">
                  <button type="button" class="btn btn-secondary btn-sm" [disabled]="securityBusy()" (click)="revokeOtherSessions()">
                    <i class="fi fi-rr-sign-out-alt text-amber"></i> Revoke All Other Sessions
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm text-rose" [disabled]="securityBusy()" (click)="revokeAllSessions()">
                    <i class="fi fi-rr-power"></i> Sign Out Everywhere
                  </button>
                </div>
              </div>

              <!-- 5. Account Deletion Danger Zone -->
              <div class="danger-zone-card paper-panel">
                <div class="danger-header">
                  <div class="danger-title-wrap">
                    <i class="fi fi-rr-triangle-warning text-rose danger-icon"></i>
                    <div>
                      <h4 class="danger-card-title text-rose">Delete Account</h4>
                      <span class="danger-card-sub">Permanently erase your user account and owned workspaces</span>
                    </div>
                  </div>
                  <span class="badge-mono badge-rose">IRREVERSIBLE</span>
                </div>
                <div class="danger-content font-mono">
                  <div class="danger-desc-wrap">
                    <strong>Permanently delete {{ authService?.userEmail() || 'your account' }}</strong>
                    <p class="danger-desc-text">
                      This revokes all active sessions and permanently deletes your profile, owned projects, and credentials.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm font-mono"
                    [disabled]="securityBusy()"
                    (click)="showDeleteAccountModal.set(true)"
                  >
                    <i class="fi fi-rr-trash"></i> Delete Account
                  </button>
                </div>
              </div>
            </div>
          }
          <!-- SECTION 7: API & WEBHOOKS -->
          @case ('integrations') {
            @if (activeProject(); as proj) {
              <div class="security-sections-stack">
                @if (integrationBanner(); as ib) {
                  <div class="security-banner font-mono" [class.error]="ib.error">
                    <i [class]="ib.error ? 'fi fi-rr-exclamation text-rose' : 'fi fi-rr-check-circle text-emerald'"></i>
                    <span>{{ ib.text }}</span>
                  </div>
                }

                <!-- 1. REST API Keys & Endpoints -->
                <div class="settings-card paper-panel">
                  <div class="card-header">
                    <div class="header-title">
                      <i class="fi fi-rr-key text-cyan"></i>
                      <h3>External REST API Keys</h3>
                    </div>
                    <span class="badge-mono text-cyan">PROJECTS • TASKS • COMMENTS API</span>
                  </div>
                  <p class="section-subtext">
                    Authenticate external integrations against <code>/functions/v1/bilo-api</code> with <code>Authorization: Bearer &lt;API_KEY&gt;</code>.
                  </p>

                  <div class="api-key-create-row font-mono">
                    <input
                      type="text"
                      class="form-input"
                      placeholder="Key name (e.g. CI Pipeline, Slack Bot)"
                      [(ngModel)]="newApiKeyName"
                    />
                    <button type="button" class="btn btn-primary btn-sm" (click)="generateApiKey(proj.id)">
                      <i class="fi fi-rr-plus"></i> Generate API Key
                    </button>
                  </div>

                  @if (newlyGeneratedRawKey(); as rawKey) {
                    <div class="raw-key-box paper-panel font-mono">
                      <div class="sec-label text-amber">COPY NOW — THIS KEY WILL NOT BE SHOWN AGAIN</div>
                      <div class="raw-key-row">
                        <code class="mfa-secret-code">{{ rawKey }}</code>
                        <button type="button" class="btn btn-secondary btn-xs" (click)="copyRawApiKey(rawKey)">
                          <i class="fi fi-rr-copy"></i> Copy
                        </button>
                      </div>
                    </div>
                  }

                  @let keys = webhookService?.getApiKeysForProject(proj.id) || [];
                  @if (keys.length > 0) {
                    <div class="mfa-factors-list font-mono" style="margin-top: 0.75rem;">
                      @for (k of keys; track k.id) {
                        <div class="mfa-factor-row">
                          <div>
                            <strong>{{ k.name }}</strong>
                            <code style="margin-left: 0.5rem;">{{ k.key_prefix }}••••••••</code>
                            <span class="badge-mono text-cyan" style="margin-left: 0.5rem;">{{ k.scopes.length }} SCOPES</span>
                          </div>
                          <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="revokeKey(k.id)">
                            <i class="fi fi-rr-trash"></i> Revoke
                          </button>
                        </div>
                      }
                    </div>
                  }

                  <!-- Quick API Endpoint Reference -->
                  <div class="api-endpoints-ref font-mono">
                    <div class="sec-label">ENDPOINTS FOR {{ proj.name.toUpperCase() }}</div>
                    <div class="endpoint-line"><span class="ep-method ep-get">GET</span> <code>/projects/{{ proj.id }}</code> — Project details</div>
                    <div class="endpoint-line"><span class="ep-method ep-get">GET</span> <code>/projects/{{ proj.id }}/tasks</code> — List project tasks</div>
                    <div class="endpoint-line"><span class="ep-method ep-post">POST</span> <code>/projects/{{ proj.id }}/tasks</code> — Create task (emits <code>task.created</code>)</div>
                    <div class="endpoint-line"><span class="ep-method ep-patch">PATCH</span> <code>/tasks/:id</code> — Update task (emits <code>task.updated</code>, <code>task.completed</code>, <code>task.assigned</code>)</div>
                    <div class="endpoint-line"><span class="ep-method ep-post">POST</span> <code>/tasks/:id/comments</code> — Add comment (emits <code>comment.created</code>)</div>
                  </div>
                </div>

                <!-- 2. Outbound Webhooks -->
                <div class="settings-card paper-panel">
                  <div class="card-header">
                    <div class="header-title">
                      <i class="fi fi-rr-plug-connection text-emerald"></i>
                      <h3>Outbound Webhooks</h3>
                    </div>
                    <span class="badge-mono badge-emerald">HMAC-SHA256 SIGNED</span>
                  </div>
                  <p class="section-subtext">
                    Receive real-time HTTP POST payloads when tasks or comments change in <strong>{{ proj.name }}</strong>.
                  </p>

                  <div class="webhook-form-grid font-mono">
                    <input type="text" class="form-input" placeholder="Webhook name (e.g. Discord / n8n)" [(ngModel)]="newWebhookName" />
                    <input type="url" class="form-input" placeholder="https://example.com/webhooks/bilo" [(ngModel)]="newWebhookUrl" />
                    <input type="text" class="form-input" placeholder="Signing secret (optional)" [(ngModel)]="newWebhookSecret" />
                  </div>

                  <div class="webhook-events-picker font-mono">
                    @for (ev of webhookEventsList; track ev.key) {
                      <label class="webhook-ev-chip" [class.selected]="isWebhookEventSelected(ev.key)">
                        <input
                          type="checkbox"
                          [checked]="isWebhookEventSelected(ev.key)"
                          (change)="toggleWebhookEventSelection(ev.key)"
                        />
                        <span>{{ ev.label }}</span>
                      </label>
                    }
                  </div>

                  <button
                    type="button"
                    class="btn btn-primary btn-sm font-mono"
                    [disabled]="!newWebhookUrl.trim()"
                    (click)="addWebhook(proj.id)"
                  >
                    <i class="fi fi-rr-plus"></i> Add Webhook
                  </button>

                  @let hooks = webhookService?.getWebhooksForProject(proj.id) || [];
                  @if (hooks.length > 0) {
                    <div class="mfa-factors-list font-mono" style="margin-top: 1rem;">
                      @for (h of hooks; track h.id) {
                        <div class="webhook-row-card">
                          <div class="webhook-row-main">
                            <div>
                              <strong>{{ h.name }}</strong>
                              <span class="badge-mono" [ngClass]="h.active ? 'badge-emerald' : 'badge-amber'" style="margin-left: 0.5rem;">
                                {{ h.active ? 'ACTIVE' : 'PAUSED' }}
                              </span>
                              @if (h.last_status_code) {
                                <span class="badge-mono text-cyan" style="margin-left: 0.4rem;">HTTP {{ h.last_status_code }}</span>
                              }
                            </div>
                            <code class="webhook-url-text">{{ h.url }}</code>
                            <div class="webhook-ev-tags">
                              @for (ev of h.events; track ev) {
                                <span class="tag-pill">{{ ev }}</span>
                              }
                            </div>
                          </div>
                          <div class="webhook-row-actions">
                            <button type="button" class="btn btn-secondary btn-xs" (click)="testWebhook(h.id)">Test</button>
                            <button type="button" class="btn btn-ghost btn-xs" (click)="toggleHook(h.id, !h.active)">
                              {{ h.active ? 'Pause' : 'Resume' }}
                            </button>
                            <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="removeHook(h.id)">
                              <i class="fi fi-rr-trash"></i>
                            </button>
                          </div>
                        </div>
                      }
                    </div>
                  }
                </div>

                <!-- 3. Recent Webhook Deliveries -->
                @let delivs = webhookService?.getDeliveriesForProject(proj.id) || [];
                @if (delivs.length > 0) {
                  <div class="settings-card paper-panel">
                    <div class="card-header">
                      <div class="header-title">
                        <i class="fi fi-rr-list-check text-cyan"></i>
                        <h3>Recent Webhook Deliveries</h3>
                      </div>
                      <span class="badge-mono">{{ delivs.length }} LOGGED</span>
                    </div>
                    <div class="mfa-factors-list font-mono">
                      @for (d of delivs.slice(0, 12); track d.id) {
                        <div class="mfa-factor-row">
                          <div>
                            <span class="badge-mono" [ngClass]="d.success ? 'badge-emerald' : 'badge-rose'">
                              {{ d.success ? ('OK ' + (d.status_code || 200)) : (d.error_message || 'FAILED') }}
                            </span>
                            <code style="margin-left: 0.5rem;">{{ d.event }}</code>
                          </div>
                          <span class="sec-sub">{{ d.delivered_at | date:'short' }}</span>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          }
          <!-- SECTION 8: AUTOMATION ENGINE (WHEN / IF / THEN) -->
          @case ('automations') {
            @if (activeProject(); as proj) {
              <div class="security-sections-stack">
                @if (automationBanner(); as ab) {
                  <div class="security-banner font-mono" [class.error]="ab.error">
                    <i [class]="ab.error ? 'fi fi-rr-exclamation text-rose' : 'fi fi-rr-check-circle text-emerald'"></i>
                    <span>{{ ab.text }}</span>
                  </div>
                }

                <!-- 1-Click Automation Presets -->
                <div class="settings-card paper-panel">
                  <div class="card-header">
                    <div class="header-title">
                      <i class="fi fi-rr-bolt text-emerald"></i>
                      <h3>Quick Automation Presets</h3>
                    </div>
                    <span class="badge-mono badge-emerald">1-CLICK INSTALL</span>
                  </div>
                  <div class="presets-grid font-mono">
                    @for (preset of automationPresets; track preset.key) {
                      <div class="preset-card paper-panel">
                        <div class="preset-title">{{ preset.name }}</div>
                        <div class="preset-desc">{{ preset.description }}</div>
                        <button type="button" class="btn btn-secondary btn-xs" (click)="installAutomationPreset(proj.id, preset.key)">
                          <i class="fi fi-rr-plus"></i> Enable Preset
                        </button>
                      </div>
                    }
                  </div>
                </div>

                <!-- Custom WHEN / IF / THEN Rule Builder -->
                <div class="settings-card paper-panel">
                  <div class="card-header">
                    <div class="header-title">
                      <i class="fi fi-rr-settings-sliders text-cyan"></i>
                      <h3>Create Custom Rule (WHEN / IF / THEN)</h3>
                    </div>
                  </div>

                  <div class="auto-builder-stack font-mono">
                    <input
                      type="text"
                      class="form-input"
                      placeholder="Rule name (e.g. Escalate Urgent Bugs)"
                      [(ngModel)]="newAutoRuleName"
                    />

                    <!-- WHEN -->
                    <div class="auto-clause-row">
                      <span class="clause-pill clause-when">WHEN</span>
                      <select class="form-input" [(ngModel)]="newAutoTrigger">
                        @for (tr of automationTriggers; track tr.value) {
                          <option [value]="tr.value">{{ tr.label }}</option>
                        }
                      </select>
                    </div>

                    <!-- IF (Optional Condition) -->
                    <div class="auto-clause-row">
                      <span class="clause-pill clause-if">IF</span>
                      <select class="form-input" [(ngModel)]="newAutoCondField">
                        <option value="status">Status</option>
                        <option value="priority">Priority</option>
                        <option value="type">Task Type</option>
                        <option value="assignee">Assignee</option>
                        <option value="label">Label</option>
                      </select>
                      <select class="form-input" [(ngModel)]="newAutoCondOp">
                        <option value="equals">equals</option>
                        <option value="not_equals">does not equal</option>
                        <option value="contains">contains</option>
                      </select>
                      <input
                        type="text"
                        class="form-input"
                        placeholder="Value (optional, e.g. Done, urgent)"
                        [(ngModel)]="newAutoCondValue"
                      />
                    </div>

                    <!-- THEN (Actions) -->
                    <div class="auto-clause-row">
                      <span class="clause-pill clause-then">THEN</span>
                      <select class="form-input" [(ngModel)]="newAutoActionType">
                        @for (act of automationActions; track act.value) {
                          <option [value]="act.value">{{ act.label }}</option>
                        }
                      </select>
                      @if (selectedAutoActionNeedsValue()) {
                        <input
                          type="text"
                          class="form-input"
                          [placeholder]="selectedAutoActionPlaceholder()"
                          [(ngModel)]="newAutoActionValue"
                        />
                      }
                      <button type="button" class="btn btn-secondary btn-xs" (click)="addPendingAutoAction()">
                        <i class="fi fi-rr-plus"></i> Add Action
                      </button>
                    </div>

                    @if (pendingAutoActions().length > 0) {
                      <div class="pending-actions-row">
                        @for (pa of pendingAutoActions(); track $index) {
                          <span class="tag-pill">
                            {{ pa.type }}{{ pa.value ? ': ' + pa.value : '' }}
                            <button type="button" class="btn-chip-x" (click)="removePendingAutoAction($index)">×</button>
                          </span>
                        }
                      </div>
                    }

                    <div>
                      <button type="button" class="btn btn-primary btn-sm" (click)="saveCustomAutomation(proj.id)">
                        <i class="fi fi-rr-check"></i> Save Automation Rule
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Active Rules List -->
                @let rules = automationService?.getRulesForProject(proj.id) || [];
                <div class="settings-card paper-panel">
                  <div class="card-header">
                    <div class="header-title">
                      <i class="fi fi-rr-list text-cyan"></i>
                      <h3>Project Automation Rules ({{ rules.length }})</h3>
                    </div>
                  </div>
                  @if (rules.length === 0) {
                    <p class="section-subtext">No automation rules configured yet. Install a 1-click preset or create a custom rule above.</p>
                  } @else {
                    <div class="mfa-factors-list font-mono">
                      @for (rule of rules; track rule.id) {
                        <div class="webhook-row-card">
                          <div class="webhook-row-main">
                            <div>
                              <strong>{{ rule.name }}</strong>
                              <span class="badge-mono" [ngClass]="rule.enabled ? 'badge-emerald' : 'badge-amber'" style="margin-left: 0.5rem;">
                                {{ rule.enabled ? 'ENABLED' : 'PAUSED' }}
                              </span>
                              <span class="badge-mono text-cyan" style="margin-left: 0.4rem;">{{ rule.run_count || 0 }} RUNS</span>
                            </div>
                            <code class="webhook-url-text">{{ formatAutoRule(rule) }}</code>
                          </div>
                          <div class="webhook-row-actions">
                            <button type="button" class="btn btn-ghost btn-xs" (click)="toggleAutoRule(rule.id, !rule.enabled)">
                              {{ rule.enabled ? 'Pause' : 'Enable' }}
                            </button>
                            <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="deleteAutoRule(rule.id)">
                              <i class="fi fi-rr-trash"></i>
                            </button>
                          </div>
                        </div>
                      }
                    </div>
                  }
                </div>

                <!-- Recent Execution Logs -->
                @let autoLogs = automationService?.getLogsForProject(proj.id) || [];
                @if (autoLogs.length > 0) {
                  <div class="settings-card paper-panel">
                    <div class="card-header">
                      <div class="header-title">
                        <i class="fi fi-rr-time-past text-emerald"></i>
                        <h3>Recent Automation Runs</h3>
                      </div>
                      <span class="badge-mono">{{ autoLogs.length }} LOGGED</span>
                    </div>
                    <div class="mfa-factors-list font-mono">
                      @for (log of autoLogs.slice(0, 12); track log.id) {
                        <div class="mfa-factor-row">
                          <div>
                            <strong>{{ log.rule_name }}</strong> on <code>{{ log.task_title }}</code>
                            <div class="sec-sub">{{ log.actions_summary.join(' → ') }}</div>
                          </div>
                          <span class="sec-sub">{{ log.executed_at | date:'short' }}</span>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          }
          <!-- SECTION 9: MONITORING & DIAGNOSTICS -->
          @case ('diagnostics') {
            <div class="security-sections-stack">
              <!-- Performance Metrics Card -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-dashboard text-cyan"></i>
                    <h3>Performance Monitoring</h3>
                  </div>
                  <div class="header-actions">
                    <button type="button" class="btn btn-secondary btn-xs" (click)="copyDiagnosticsReport()">
                      <i class="fi fi-rr-copy"></i> Copy Diagnostics JSON
                    </button>
                    <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="errorMonitor?.clearAll()">
                      <i class="fi fi-rr-trash"></i> Clear All
                    </button>
                  </div>
                </div>
                @let perfList = errorMonitor?.performanceMetrics() || [];
                @if (perfList.length === 0) {
                  <p class="section-subtext">No performance timings captured yet.</p>
                } @else {
                  <div class="mfa-factors-list font-mono">
                    @for (m of perfList.slice(0, 15); track m.id) {
                      <div class="mfa-factor-row">
                        <div>
                          <strong>{{ m.name }}</strong>
                          <span class="badge-mono" [ngClass]="m.slow ? 'badge-amber' : 'badge-emerald'" style="margin-left: 0.5rem;">
                            {{ m.durationMs }}ms {{ m.slow ? '(SLOW)' : '' }}
                          </span>
                        </div>
                        <span class="sec-sub">{{ m.timestamp | date:'shortTime' }}</span>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- Tracked Errors & Failed Sync Operations -->
              <div class="settings-card paper-panel">
                <div class="card-header">
                  <div class="header-title">
                    <i class="fi fi-rr-triangle-warning text-rose"></i>
                    <h3>Error, API, Sync & Service Worker Log</h3>
                  </div>
                  <span class="badge-mono" [ngClass]="(errorMonitor?.unresolvedCount() || 0) > 0 ? 'badge-rose' : 'badge-emerald'">
                    {{ errorMonitor?.unresolvedCount() || 0 }} UNRESOLVED
                  </span>
                </div>
                @let errEvents = errorMonitor?.events() || [];
                @if (errEvents.length === 0) {
                  <p class="section-subtext">All clear — no runtime, API, sync, or Service Worker errors recorded.</p>
                } @else {
                  <div class="mfa-factors-list font-mono">
                    @for (ev of errEvents.slice(0, 25); track ev.id) {
                      <div class="webhook-row-card">
                        <div class="webhook-row-main">
                          <div>
                            <span class="badge-mono" [ngClass]="ev.resolved ? 'badge-emerald' : 'badge-rose'">
                              {{ ev.resolved ? 'RESOLVED' : ev.category.toUpperCase() }}
                            </span>
                            @if (ev.entityKey || ev.operation) {
                              <code style="margin-left: 0.45rem;">{{ ev.entityKey || '' }} {{ ev.operation || '' }}</code>
                            }
                          </div>
                          <div style="font-size: 0.78rem;">{{ ev.message }}</div>
                          <div class="sec-sub">{{ ev.timestamp | date:'short' }}</div>
                        </div>
                        <div class="webhook-row-actions">
                          @if (!ev.resolved && ev.hasRetry) {
                            <button type="button" class="btn btn-primary btn-xs" (click)="errorMonitor?.retryEvent(ev.id)">
                              Retry
                            </button>
                          }
                          <button type="button" class="btn btn-secondary btn-xs" (click)="errorMonitor?.selectedEventForDetails?.set(ev)">
                            View details
                          </button>
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </div>
          }
        }
      </div>

      @if (accessModalOpen() && activeProject(); as proj) {
        <app-project-access-modal [project]="proj" (close)="accessModalOpen.set(false)" />
      }

      @if (editProjectModalOpen() && activeProject(); as proj) {
        <app-project-modal [projectToEdit]="proj" (close)="editProjectModalOpen.set(false)" />
      }

      <app-confirm-modal
        [isOpen]="resetConfirmOpen()"
        title="Reset Workflow Defaults"
        message="Are you sure you want to reset status columns and transition rules for this workspace to default?"
        confirmText="Reset Defaults"
        type="warning"
        (confirm)="executeResetToDefaults()"
        (cancel)="resetConfirmOpen.set(false)"
      />

      <!-- Uniform Delete Workspace Confirmation Modal -->
      <app-confirm-modal
        [isOpen]="showDeleteWorkspaceModal()"
        title="Delete Workspace"
        [message]="'Are you sure you want to delete workspace &quot;' + (projectToDelete()?.name || '') + '&quot;? This action CANNOT be undone and will permanently delete the workspace, all associated tasks, workflows, and activity logs.'"
        confirmText="Delete Workspace"
        cancelText="Cancel"
        type="danger"
        [requireText]="(projectToDelete()?.slug || projectToDelete()?.name || '').toUpperCase()"
        (confirm)="executeDeleteWorkspace()"
        (cancel)="closeDeleteWorkspaceModal()"
      />
      @if (showDeleteAccountModal()) {
        <app-confirm-modal
          [isOpen]="true"
          title="Delete Account Permanently"
          message="This will permanently delete your account, profile, and all owned projects, and revoke all active sessions. Type DELETE to confirm."
          confirmText="Delete My Account"
          type="danger"
          requireText="DELETE"
          (confirm)="confirmDeleteAccount()"
          (cancel)="showDeleteAccountModal.set(false)"
        />
      }
    </div>
  `,
  styles: [`
    .settings-workspace {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding: 1rem;
      width: 100%;
    }
    .back-btn {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .header-sep {
      color: var(--text-subtle);
    }
    .settings-content {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
      width: 100%;
    }
    .settings-card {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1.15rem;
      background: var(--bg-surface);
      width: 100%;
      box-sizing: border-box;
    }
    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid var(--border-subtle);
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .header-title {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .header-title h3 {
      font-size: 1rem;
      font-weight: 700;
      margin: 0;
      color: var(--text-main);
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .proj-avatar-box {
      width: 44px;
      height: 44px;
      border-radius: var(--radius-xs);
      border: 2px solid var(--accent-cyan);
      background: var(--bg-surface-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.35rem;
      overflow: hidden;
      flex-shrink: 0;
    }
    .proj-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .title-with-badge {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .sub-key-text {
      font-size: 0.675rem;
      color: var(--text-muted);
    }

    /* Workspace Quick Metrics Strip */
    .metrics-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
    }
    .metric-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.15rem;
    }
    .metric-num {
      font-size: 1.15rem;
      font-weight: 700;
      color: var(--text-main);
    }
    .metric-label {
      font-size: 0.65rem;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .section-subtext {
      font-size: 0.8rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.45;
    }
    .project-info-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1rem;
    }
    .full-width {
      grid-column: 1 / -1;
    }
    .info-group {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .info-label {
      font-size: 0.675rem;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      font-weight: 700;
    }
    .info-value {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-main);
    }
    .info-desc {
      font-size: 0.825rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.4;
    }
    .color-swatch-pill {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      display: inline-block;
      border: 1px solid var(--border-subtle);
    }
    .repo-link {
      color: var(--accent-cyan);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      word-break: break-all;
    }
    .repo-link:hover {
      text-decoration: underline;
    }
    .info-labels-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .tag-pill {
      font-size: 0.7rem;
      padding: 0.15rem 0.45rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      color: var(--text-muted);
    }

    /* Cards Navigation Grid */
    .settings-cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 1.25rem;
      width: 100%;
    }
    .setting-nav-card {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 1.25rem;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .setting-nav-card:hover {
      background: var(--bg-surface-hover);
      border-color: var(--border-medium);
      transform: translateY(-2px);
    }
    .nav-card-header {
      display: flex;
      align-items: flex-start;
      gap: 0.85rem;
    }
    .nav-card-icon {
      font-size: 1.5rem;
      padding: 0.65rem;
      border-radius: var(--radius-xs);
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .nav-card-info {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .nav-card-title {
      font-size: 0.95rem;
      font-weight: 700;
      color: var(--text-main);
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .nav-card-desc {
      font-size: 0.775rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.45;
    }
    .nav-card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }
    .footer-hint {
      font-size: 0.725rem;
      color: var(--text-muted);
    }

    .columns-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      overflow-y: auto;
    }
    .empty-list {
      padding: 1.5rem;
      text-align: center;
      color: var(--text-subtle);
      border: 1px dashed var(--border-subtle);
      border-radius: var(--radius-xs);
      font-size: 0.825rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
    }
    .column-item {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      background: var(--bg-surface-subtle);
      padding: 0.45rem 0.65rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
    }
    .drag-handle {
      color: var(--text-subtle);
      font-size: 0.8rem;
    }
    .color-picker-inline {
      width: 26px;
      height: 26px;
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0;
    }
    .col-name-input {
      flex: 1;
      padding: 0.35rem 0.6rem;
      font-size: 0.825rem;
    }
    .col-actions {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .add-col-row {
      display: flex;
      gap: 0.65rem;
    }
    .new-col-input {
      flex: 1;
      font-size: 0.825rem;
    }
    .card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }
    .save-toast-msg {
      font-size: 0.8rem;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }

    /* Notification Settings Styles */
    .status-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.85rem 1rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface-subtle);
      gap: 1rem;
    }
    .status-box.status-granted {
      border-color: rgba(16, 185, 129, 0.3);
      background: rgba(16, 185, 129, 0.05);
    }
    .status-box.status-denied {
      border-color: rgba(244, 63, 94, 0.3);
      background: rgba(244, 63, 94, 0.05);
    }
    .status-box.status-default {
      border-color: rgba(245, 158, 11, 0.3);
      background: rgba(245, 158, 11, 0.05);
    }
    .status-left {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .icon-lg {
      font-size: 1.4rem;
    }
    .status-desc {
      font-size: 0.725rem;
      color: var(--text-muted);
      margin: 0.15rem 0 0 0;
    }
    .toggle-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .toggle-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.65rem 0.85rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
    }
    .toggle-item.master-toggle {
      border-color: var(--border-medium);
      background: var(--bg-surface);
    }
    .toggle-info {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }
    .toggle-title {
      font-size: 0.825rem;
      font-weight: 700;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .toggle-desc {
      font-size: 0.7rem;
      color: var(--text-muted);
    }
    .toggle-checkbox {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: var(--text-main);
    }
    .toggle-checkbox.checked {
      background: var(--text-main);
      color: var(--bg-canvas);
      border-color: var(--text-main);
    }
    .logs-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }
    .logs-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .empty-log-box {
      padding: 1.25rem;
      text-align: center;
      background: var(--bg-surface-subtle);
      border: 1px dashed var(--border-subtle);
      border-radius: var(--radius-xs);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    .log-list {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      max-height: 200px;
      overflow-y: auto;
    }
    .log-item {
      display: flex;
      align-items: flex-start;
      gap: 0.65rem;
      padding: 0.55rem 0.75rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
    }
    .log-details {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
    }
    .log-title-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .log-title {
      font-size: 0.775rem;
      font-weight: 700;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .log-time {
      font-size: 0.65rem;
      color: var(--text-muted);
    }
    .log-body {
      font-size: 0.7rem;
      color: var(--text-muted);
      margin: 0;
    }

    .empty-state {
      padding: 3rem 1.5rem;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
    }
    .empty-icon {
      font-size: 2rem;
      color: var(--accent-cyan);
    }

    /* Workflow Diagram & Transition Rules Styles */
    .workflow-tabs-strip {
      display: flex;
      gap: 0.5rem;
      border-bottom: 1px solid var(--border-subtle);
      padding-bottom: 0.65rem;
      margin-bottom: 1rem;
    }
    .wf-tab-btn {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      color: var(--text-muted);
      border-radius: var(--radius-xs);
      padding: 0.4rem 0.85rem;
      font-size: 0.775rem;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.45rem;
      transition: var(--transition-fast);
    }
    .wf-tab-btn:hover {
      color: var(--text-main);
      border-color: var(--border-medium);
    }
    .wf-tab-btn.active {
      background: var(--bg-surface);
      color: var(--accent-cyan);
      border-color: var(--accent-cyan);
      box-shadow: 0 0 0 1px rgba(6, 182, 212, 0.2);
    }

    .section-subtitle {
      font-size: 0.825rem;
      font-weight: 700;
      color: var(--text-main);
      margin: 1.25rem 0 0.85rem 0;
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }

    .column-item-card {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      padding: 0.85rem 1rem;
      margin-bottom: 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }
    .column-item-top {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }

    .transition-rules-config {
      padding-top: 0.5rem;
      border-top: 1px dashed var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .rule-toggle-line {
      display: flex;
      align-items: center;
    }
    .checkbox-label {
      font-size: 0.75rem;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 0.45rem;
      cursor: pointer;
    }
    .checkbox-label input[type="checkbox"] {
      accent-color: var(--accent-cyan);
      cursor: pointer;
    }

    .allowed-from-picker {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      padding-left: 1.25rem;
      margin-top: 0.2rem;
    }
    .picker-label {
      font-size: 0.675rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.04em;
    }
    .predecessor-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .pred-toggle-chip {
      background: var(--bg-surface);
      border: 1px solid var(--border-medium);
      color: var(--text-muted);
      border-radius: 12px;
      padding: 0.2rem 0.55rem;
      font-size: 0.7rem;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.35rem;
      transition: var(--transition-fast);
    }
    .pred-toggle-chip:hover {
      border-color: var(--text-main);
      color: var(--text-main);
    }
    .pred-toggle-chip.chip-active {
      background: rgba(6, 182, 212, 0.12);
      border-color: var(--accent-cyan);
      color: var(--accent-cyan);
    }
    .pred-toggle-chip .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    /* Desktop Features & Guides Styles */
    .desktop-features-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.85rem;
      margin-top: 0.5rem;
    }
    .feature-card {
      padding: 1rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .feature-icon {
      font-size: 1.35rem;
      margin-bottom: 0.1rem;
    }
    .feature-card h4 {
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--text-main);
      margin: 0;
    }
    .feature-card p {
      font-size: 0.725rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.4;
    }

    .install-guides-wrapper {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      margin-top: 0.75rem;
    }
    .guides-title {
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--text-main);
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .guide-cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 0.85rem;
    }
    .guide-card {
      padding: 1rem 1.1rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .guide-header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.825rem;
      font-weight: 700;
      color: var(--text-main);
    }
    .guide-steps {
      margin: 0;
      padding-left: 1.1rem;
      font-size: 0.75rem;
      color: var(--text-muted);
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      line-height: 1.4;
    }
    .guide-steps code {
      background: var(--bg-canvas);
      padding: 0.1rem 0.3rem;
      border-radius: 3px;
      font-size: 0.7rem;
      color: var(--accent-cyan);
    }

    /* Danger Zone & Delete Workspace Modal Styles */
    .danger-zone-card {
      margin-top: 1rem;
      padding: 1.25rem;
      background: rgba(225, 29, 72, 0.04);
      border: 1px solid rgba(225, 29, 72, 0.35);
      border-radius: var(--radius-xs);
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .danger-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .danger-title-wrap {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }
    .danger-icon {
      font-size: 1.25rem;
    }
    .danger-card-title {
      font-size: 0.95rem;
      font-weight: 700;
      margin: 0;
    }
    .danger-card-sub {
      font-size: 0.65rem;
      color: var(--text-muted);
    }
    .danger-content {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .danger-desc-wrap {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .danger-desc-text {
      font-size: 0.775rem;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.4;
    }

    /* Mobile Responsive Styles for Workspace Details & Danger Zone */
    @media (max-width: 768px) {
      .settings-workspace {
        padding: 0.75rem;
        gap: 0.75rem;
      }
      .settings-card {
        padding: 0.9rem;
        gap: 0.85rem;
      }
      .card-header {
        flex-direction: column;
        align-items: stretch;
        gap: 0.85rem;
      }
      .header-title {
        width: 100%;
      }
      .header-actions {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
        gap: 0.45rem;
      }
      .header-actions .btn {
        width: 100%;
        justify-content: center;
        height: 34px;
        font-size: 0.75rem;
      }
      .metrics-strip {
        grid-template-columns: repeat(2, 1fr);
        gap: 0.5rem;
        padding: 0.65rem;
      }
      .metric-item {
        padding: 0.4rem;
        background: var(--bg-surface);
        border-radius: var(--radius-xs);
        border: 1px solid var(--border-subtle);
      }
      .metric-num {
        font-size: 1.05rem;
      }
      .project-info-grid {
        grid-template-columns: 1fr;
        gap: 0.65rem;
      }
      .info-group {
        padding: 0.55rem 0.75rem;
        background: var(--bg-surface-subtle);
        border: 1px solid var(--border-subtle);
        border-radius: var(--radius-xs);
      }
      .settings-cards-grid {
        grid-template-columns: 1fr;
        gap: 0.85rem;
      }
      .setting-nav-card {
        padding: 1rem;
        gap: 0.85rem;
      }

      /* Danger Zone Mobile Optimizations */
      .danger-zone-card {
        padding: 1rem;
        gap: 0.85rem;
        border: 1px solid rgba(225, 29, 72, 0.4);
        background: rgba(225, 29, 72, 0.06);
      }
      .danger-header {
        padding-bottom: 0.55rem;
        border-bottom: 1px dashed rgba(225, 29, 72, 0.25);
      }
      .danger-content {
        flex-direction: column;
        align-items: stretch;
        gap: 0.85rem;
      }
      .danger-desc-wrap {
        width: 100%;
      }
      .btn-delete-ws {
        width: 100%;
        height: 34px;
        justify-content: center;
        font-size: 0.75rem;
      }
    }
  .perm-readonly-banner {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.65rem 0.85rem;
    margin-bottom: 1rem;
    border: 1px solid rgba(245, 158, 11, 0.35);
    background: rgba(245, 158, 11, 0.08);
    border-radius: var(--radius-xs);
    font-size: 0.75rem;
    color: var(--text-secondary);
  }
  .rbac-table-wrap {
    overflow-x: auto;
    margin-top: 0.75rem;
  }
  .rbac-matrix-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.78rem;
  }
  .rbac-matrix-table th,
  .rbac-matrix-table td {
    padding: 0.65rem 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
    text-align: center;
  }
  .rbac-matrix-table th:first-child,
  .rbac-matrix-table td:first-child {
    text-align: left;
  }
  .rbac-matrix-table th {
    font-size: 0.7rem;
    text-transform: uppercase;
    color: var(--text-muted);
    letter-spacing: 0.05em;
  }
  .rbac-matrix-table .active-role-col {
    background: rgba(6, 182, 212, 0.08);
  }
  .perm-name {
    font-weight: 700;
    color: var(--text-primary);
  }
  .perm-desc {
    font-size: 0.68rem;
    color: var(--text-muted);
    margin-top: 0.15rem;
  }
  .rbac-yes {
    color: #22c55e;
    font-weight: 700;
    font-size: 0.95rem;
  }
  .rbac-no {
    color: var(--text-muted);
    opacity: 0.45;
  }
  .security-sections-stack {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .security-banner {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.65rem 0.85rem;
    border-radius: var(--radius-xs);
    font-size: 0.78rem;
    background: rgba(34, 197, 94, 0.12);
    border: 1px solid rgba(34, 197, 94, 0.35);
    color: #4ade80;
  }
  .security-banner.error {
    background: rgba(244, 63, 94, 0.12);
    border-color: rgba(244, 63, 94, 0.35);
    color: #fb7185;
  }
  .security-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.5rem 0;
  }
  .sec-label {
    font-size: 0.65rem;
    color: var(--text-muted);
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .sec-val {
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--text-primary);
    margin-top: 0.15rem;
  }
  .sec-sub {
    font-size: 0.72rem;
    color: var(--text-muted);
    margin-top: 0.2rem;
  }
  .oauth-providers-bar {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
  .oauth-btn-row {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .password-update-grid {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 0.6rem;
    align-items: center;
  }
  .mfa-factors-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.85rem;
  }
  .mfa-factor-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    font-size: 0.78rem;
  }
  .mfa-enroll-box {
    padding: 0.85rem;
    margin-top: 0.5rem;
    background: var(--bg-surface-subtle);
  }
  .mfa-enroll-grid {
    display: flex;
    gap: 1rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .mfa-qr-img {
    width: 140px;
    height: 140px;
    background: #fff;
    padding: 6px;
    border-radius: 6px;
  }
  .mfa-enroll-details {
    flex: 1;
    min-width: 220px;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .mfa-secret-code {
    padding: 0.35rem 0.5rem;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: 4px;
    font-size: 0.75rem;
    word-break: break-all;
  }
  .mfa-verify-row {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .session-summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.75rem;
    margin-bottom: 1rem;
  }
  .session-item {
    display: flex;
    flex-direction: column;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
  }
  .session-actions-bar {
    display: flex;
    gap: 0.65rem;
    flex-wrap: wrap;
  }
  .api-key-create-row {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .api-key-create-row .form-input {
    flex: 1;
    min-width: 200px;
  }
  .raw-key-box {
    margin-top: 0.75rem;
    padding: 0.75rem;
    border-left: 3px solid var(--amber, #f59e0b);
  }
  .raw-key-row {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    margin-top: 0.35rem;
  }
  .api-endpoints-ref {
    margin-top: 1rem;
    padding-top: 0.85rem;
    border-top: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    font-size: 0.74rem;
  }
  .endpoint-line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .ep-method {
    padding: 0.1rem 0.4rem;
    border-radius: 3px;
    font-size: 0.65rem;
    font-weight: 700;
  }
  .ep-get { background: rgba(6, 182, 212, 0.15); color: #22d3ee; }
  .ep-post { background: rgba(34, 197, 94, 0.15); color: #4ade80; }
  .ep-patch { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }
  .webhook-form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.55rem;
    margin-bottom: 0.75rem;
  }
  .webhook-events-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-bottom: 0.75rem;
  }
  .webhook-ev-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.55rem;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-subtle);
    font-size: 0.72rem;
    cursor: pointer;
  }
  .webhook-ev-chip.selected {
    border-color: var(--accent-cyan, #06b6d4);
    background: rgba(6, 182, 212, 0.1);
  }
  .webhook-row-card {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    flex-wrap: wrap;
  }
  .webhook-row-main {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .webhook-url-text {
    font-size: 0.72rem;
    color: var(--text-muted);
    word-break: break-all;
  }
  .webhook-ev-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .webhook-row-actions {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .presets-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.75rem;
  }
  .preset-card {
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    background: var(--bg-surface-subtle);
  }
  .preset-title {
    font-weight: 700;
    font-size: 0.8rem;
  }
  .preset-desc {
    font-size: 0.72rem;
    color: var(--text-muted);
    flex: 1;
  }
  .auto-builder-stack {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  .auto-clause-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .auto-clause-row .form-input {
    flex: 1;
    min-width: 140px;
  }
  .clause-pill {
    display: inline-block;
    min-width: 54px;
    text-align: center;
    padding: 0.22rem 0.5rem;
    border-radius: 4px;
    font-size: 0.68rem;
    font-weight: 700;
  }
  .clause-when { background: rgba(6, 182, 212, 0.16); color: #22d3ee; }
  .clause-if { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
  .clause-then { background: rgba(34, 197, 94, 0.16); color: #4ade80; }
  .pending-actions-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .btn-chip-x {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    margin-left: 0.25rem;
    font-weight: 700;
  }
  `]
})
export class SettingsComponent {
  activeSection = signal<SettingsSection>('overview');
  activeProject = computed(() => this.projectService.activeProject());
  readonly rolesList = PROJECT_ROLES;
  readonly permissionDefs = PERMISSION_DEFINITIONS;

  roleHasPerm(role: ProjectRole, perm: ProjectPermission): boolean {
    return !!PERMISSION_MATRIX[role]?.[perm];
  }

  canDeleteProject(projectId: string): boolean {
    return this.projectService.can('delete_project', projectId);
  }

  canManageWorkflow(projectId: string): boolean {
    return this.projectService.can('manage_workflow', projectId);
  }
  accessModalOpen = signal<boolean>(false);
  editProjectModalOpen = signal<boolean>(false);
  resetConfirmOpen = signal<boolean>(false);
  showDeleteWorkspaceModal = signal<boolean>(false);
  showDeleteAccountModal = signal<boolean>(false);
  projectToDelete = signal<Project | null>(null);
  securityBusy = signal<boolean>(false);
  securityBanner = signal<{ text: string; error: boolean } | null>(null);
  mfaFactors = signal<MfaFactorSummary[]>([]);
  mfaEnrollment = signal<{ factorId: string; qrCode?: string; secret?: string } | null>(null);
  mfaVerifyCode = '';
  newPasswordInput = '';
  confirmNewPasswordInput = '';
  readonly webhookEventsList = WEBHOOK_EVENTS;
  readonly automationTriggers = AUTOMATION_TRIGGERS;
  readonly automationActions = AUTOMATION_ACTIONS;
  readonly automationPresets = BUILT_IN_AUTOMATION_PRESETS;
  readonly formatAutoRule = formatAutomationRuleSummary;
  automationBanner = signal<{ text: string; error: boolean } | null>(null);
  newAutoRuleName = '';
  newAutoTrigger: AutomationTriggerType = 'status_changed';
  newAutoCondField: AutomationConditionField = 'status';
  newAutoCondOp: AutomationConditionOperator = 'equals';
  newAutoCondValue = '';
  newAutoActionType: AutomationActionType = 'notify_reporter';
  newAutoActionValue = '';
  pendingAutoActions = signal<AutomationAction[]>([]);
  integrationBanner = signal<{ text: string; error: boolean } | null>(null);
  newlyGeneratedRawKey = signal<string | null>(null);
  newApiKeyName = '';
  newWebhookName = '';
  newWebhookUrl = '';
  newWebhookSecret = '';
  selectedWebhookEvents = signal<WebhookEventType[]>([
    'task.created',
    'task.updated',
    'task.completed',
    'task.assigned',
    'comment.created'
  ]);
  columns: Workflow[] = [];
  deletedColumnIds: string[] = [];
  newColumnName = '';
  savedToast = signal<boolean>(false);

  constructor(
    public projectService: ProjectService,
    public workflowService: WorkflowService,
    public workspaceService: WorkspaceService,
    public taskService: TaskService,
    public pushService: PushNotificationService,
    public authService?: AuthService,
    public webhookService?: WebhookService,
    public automationService?: AutomationService,
    public errorMonitor?: ErrorMonitorService,
    private keyboardService?: KeyboardShortcutService
  ) {
    effect(() => {
      const action = this.keyboardService?.lastAction();
      if (action?.type === 'go_back' && this.workspaceService.activeWorkspace() === '07 SETTINGS' && this.activeSection() !== 'overview') {
        this.activeSection.set('overview');
      }
    });
    effect(() => {
      const proj = this.activeProject();
      if (proj) {
        this.loadProjectColumns(proj.id);
      } else {
        this.columns = [];
      }
    });
  }

  loadProjectColumns(projectId: string) {
    const existing = this.workflowService.getWorkflowsForProject(projectId);
    this.columns = JSON.parse(JSON.stringify(existing));
    this.deletedColumnIds = [];
  }

  async openSecuritySection() {
    this.activeSection.set('security');
    this.securityBanner.set(null);
    await this.refreshMfaFactors();
  }

  async openIntegrationsSection(projectId: string) {
    this.activeSection.set('integrations');
    this.integrationBanner.set(null);
    this.newlyGeneratedRawKey.set(null);
    await this.webhookService?.loadForProject(projectId);
  }

  async generateApiKey(projectId: string) {
    if (!this.webhookService) return;
    const { rawKey } = await this.webhookService.createApiKey(projectId, this.newApiKeyName || 'External API Key');
    this.newlyGeneratedRawKey.set(rawKey);
    this.newApiKeyName = '';
    this.integrationBanner.set({ text: 'API key generated. Copy it now — it will not be shown again.', error: false });
  }

  async copyRawApiKey(rawKey: string) {
    const ok = await copyToClipboard(rawKey);
    if (ok) {
      this.integrationBanner.set({ text: 'API key copied to clipboard.', error: false });
    }
  }

  async revokeKey(keyId: string) {
    if (!this.webhookService) return;
    await this.webhookService.revokeApiKey(keyId);
    this.integrationBanner.set({ text: 'API key revoked.', error: false });
  }

  isWebhookEventSelected(ev: WebhookEventType): boolean {
    return this.selectedWebhookEvents().includes(ev);
  }

  toggleWebhookEventSelection(ev: WebhookEventType) {
    this.selectedWebhookEvents.update(list =>
      list.includes(ev) ? list.filter(x => x !== ev) : [...list, ev]
    );
  }

  async addWebhook(projectId: string) {
    if (!this.webhookService) return;
    const created = await this.webhookService.createWebhook(projectId, {
      name: this.newWebhookName || 'Webhook',
      url: this.newWebhookUrl,
      secret: this.newWebhookSecret,
      events: this.selectedWebhookEvents()
    });
    if (!created) {
      this.integrationBanner.set({ text: 'Please enter a valid http:// or https:// webhook URL.', error: true });
      return;
    }
    this.newWebhookName = '';
    this.newWebhookUrl = '';
    this.newWebhookSecret = '';
    this.integrationBanner.set({ text: `Webhook "${created.name}" registered.`, error: false });
  }

  async testWebhook(webhookId: string) {
    if (!this.webhookService) return;
    const res = await this.webhookService.sendTestWebhook(webhookId);
    if (res?.success) {
      this.integrationBanner.set({ text: `Test delivery succeeded (HTTP ${res.status_code || 200}).`, error: false });
    } else {
      this.integrationBanner.set({ text: `Test delivery logged (${res?.error_message || 'CORS / endpoint unreachable from browser'}).`, error: true });
    }
  }

  async toggleHook(id: string, active: boolean) {
    await this.webhookService?.toggleWebhook(id, active);
  }

  async removeHook(id: string) {
    await this.webhookService?.deleteWebhook(id);
    this.integrationBanner.set({ text: 'Webhook deleted.', error: false });
  }

  async openAutomationsSection(projectId: string) {
    this.activeSection.set('automations');
    this.automationBanner.set(null);
    await this.automationService?.loadForProject(projectId);
  }

  selectedAutoActionNeedsValue(): boolean {
    return !!this.automationActions.find(a => a.value === this.newAutoActionType)?.needsValue;
  }

  selectedAutoActionPlaceholder(): string {
    return this.automationActions.find(a => a.value === this.newAutoActionType)?.placeholder || 'Value';
  }

  addPendingAutoAction() {
    const needsVal = this.selectedAutoActionNeedsValue();
    const val = this.newAutoActionValue.trim();
    if (needsVal && !val) return;
    this.pendingAutoActions.update(list => [
      ...list,
      { type: this.newAutoActionType, ...(needsVal ? { value: val } : {}) }
    ]);
    this.newAutoActionValue = '';
  }

  removePendingAutoAction(index: number) {
    this.pendingAutoActions.update(list => list.filter((_, i) => i !== index));
  }

  async saveCustomAutomation(projectId: string) {
    if (!this.automationService) return;
    let actions = [...this.pendingAutoActions()];
    if (actions.length === 0) {
      const needsVal = this.selectedAutoActionNeedsValue();
      const val = this.newAutoActionValue.trim();
      if (!needsVal || val) {
        actions.push({ type: this.newAutoActionType, ...(needsVal ? { value: val } : {}) });
      }
    }
    if (actions.length === 0) {
      this.automationBanner.set({ text: 'Add at least one THEN action.', error: true });
      return;
    }

    const conditions = this.newAutoCondValue.trim()
      ? [{ field: this.newAutoCondField, operator: this.newAutoCondOp, value: this.newAutoCondValue.trim() }]
      : [];

    const created = await this.automationService.createRule(projectId, {
      name: this.newAutoRuleName.trim() || 'Custom Automation',
      trigger_type: this.newAutoTrigger,
      conditions,
      actions
    });

    if (created) {
      this.newAutoRuleName = '';
      this.newAutoCondValue = '';
      this.newAutoActionValue = '';
      this.pendingAutoActions.set([]);
      this.automationBanner.set({ text: `Automation "${created.name}" created and enabled.`, error: false });
    }
  }

  async installAutomationPreset(projectId: string, presetKey: string) {
    if (!this.automationService) return;
    const rule = await this.automationService.installPreset(projectId, presetKey);
    if (rule) {
      this.automationBanner.set({ text: `Preset "${rule.name}" installed!`, error: false });
    }
  }

  async toggleAutoRule(id: string, enabled: boolean) {
    await this.automationService?.toggleRule(id, enabled);
  }

  async deleteAutoRule(id: string) {
    await this.automationService?.deleteRule(id);
    this.automationBanner.set({ text: 'Automation rule deleted.', error: false });
  }

  async copyDiagnosticsReport() {
    if (!this.errorMonitor) return;
    await copyToClipboard(this.errorMonitor.exportDiagnosticsJson());
  }

  getSessionSummary() {
    return this.authService?.getActiveSessionSummary(this.mfaFactors().length) || null;
  }

  async refreshMfaFactors() {
    if (!this.authService) return;
    const { factors } = await this.authService.listMfaFactors();
    this.mfaFactors.set(factors);
  }

  async connectOAuth(provider: OAuthProvider) {
    if (!this.authService) return;
    this.securityBusy.set(true);
    const { error } = await this.authService.signInWithOAuth(provider);
    if (error) {
      this.securityBanner.set({ text: error.message || 'OAuth sign-in failed.', error: true });
    } else {
      this.securityBanner.set({ text: `Redirecting to ${provider === 'azure' ? 'Microsoft' : provider}...`, error: false });
    }
    this.securityBusy.set(false);
  }

  async resendVerification() {
    if (!this.authService) return;
    this.securityBusy.set(true);
    const { error } = await this.authService.resendVerificationEmail();
    if (error) {
      this.securityBanner.set({ text: error.message || 'Could not resend verification email.', error: true });
    } else {
      this.securityBanner.set({ text: 'Verification email resent! Check your inbox.', error: false });
    }
    this.securityBusy.set(false);
  }

  async sendResetLink() {
    if (!this.authService) return;
    const email = this.authService.userEmail();
    if (!email) {
      this.securityBanner.set({ text: 'No email associated with this account.', error: true });
      return;
    }
    this.securityBusy.set(true);
    const { error } = await this.authService.requestPasswordReset(email);
    if (error) {
      this.securityBanner.set({ text: error.message || 'Failed to send password reset email.', error: true });
    } else {
      this.securityBanner.set({ text: `Password reset link sent to ${email}.`, error: false });
    }
    this.securityBusy.set(false);
  }

  async updateAccountPassword() {
    if (!this.authService) return;
    if (this.newPasswordInput !== this.confirmNewPasswordInput) {
      this.securityBanner.set({ text: 'Passwords do not match.', error: true });
      return;
    }
    this.securityBusy.set(true);
    const { error } = await this.authService.updatePassword(this.newPasswordInput);
    if (error) {
      this.securityBanner.set({ text: error.message || 'Failed to update password.', error: true });
    } else {
      this.newPasswordInput = '';
      this.confirmNewPasswordInput = '';
      this.securityBanner.set({ text: 'Password updated successfully.', error: false });
    }
    this.securityBusy.set(false);
  }

  async startMfaEnrollment() {
    if (!this.authService) return;
    this.securityBusy.set(true);
    const res = await this.authService.enrollTotpMfa();
    if (res.error || !res.factorId) {
      this.securityBanner.set({ text: res.error || 'Could not initiate 2FA enrollment.', error: true });
    } else {
      this.mfaEnrollment.set({ factorId: res.factorId, qrCode: res.qrCode, secret: res.secret });
      this.mfaVerifyCode = '';
    }
    this.securityBusy.set(false);
  }

  async confirmMfaEnrollment() {
    const enroll = this.mfaEnrollment();
    if (!this.authService || !enroll) return;
    this.securityBusy.set(true);
    const res = await this.authService.verifyTotpMfa(enroll.factorId, this.mfaVerifyCode);
    if (!res.success) {
      this.securityBanner.set({ text: res.error || 'Invalid verification code.', error: true });
    } else {
      this.mfaEnrollment.set(null);
      this.mfaVerifyCode = '';
      await this.refreshMfaFactors();
      this.securityBanner.set({ text: 'Two-factor authentication enabled!', error: false });
    }
    this.securityBusy.set(false);
  }

  async disableMfaFactor(factorId: string) {
    if (!this.authService) return;
    this.securityBusy.set(true);
    const res = await this.authService.unenrollMfaFactor(factorId);
    if (!res.success) {
      this.securityBanner.set({ text: res.error || 'Failed to disable 2FA factor.', error: true });
    } else {
      await this.refreshMfaFactors();
      this.securityBanner.set({ text: 'Two-factor authentication factor removed.', error: false });
    }
    this.securityBusy.set(false);
  }

  async revokeOtherSessions() {
    if (!this.authService) return;
    this.securityBusy.set(true);
    const res = await this.authService.revokeOtherSessions();
    if (!res.success) {
      this.securityBanner.set({ text: res.error || 'Failed to revoke other sessions.', error: true });
    } else {
      this.securityBanner.set({ text: 'All other active sessions have been revoked.', error: false });
    }
    this.securityBusy.set(false);
  }

  async revokeAllSessions() {
    if (!this.authService) return;
    this.securityBusy.set(true);
    await this.authService.revokeAllSessions();
    this.securityBusy.set(false);
  }

  async confirmDeleteAccount() {
    this.showDeleteAccountModal.set(false);
    if (!this.authService) return;
    this.securityBusy.set(true);
    const res = await this.authService.deleteAccount();
    if (!res.success) {
      this.securityBanner.set({ text: res.error || 'Failed to delete account.', error: true });
    }
    this.securityBusy.set(false);
  }

  formatDate(dateStr?: string): string {
    return formatShortDate(dateStr, 'N/A');
  }

  getWorkspaceTaskCount(projectId: string): number {
    return this.taskService.tasks().filter(t => t.project_id === projectId).length;
  }

  getWorkspaceCompletedTaskCount(projectId: string): number {
    return this.taskService.tasks().filter(t => t.project_id === projectId && (t.completed || t.status?.toLowerCase() === 'done')).length;
  }

  newCustomFieldName = '';
  newCustomFieldType: CustomFieldType = 'text';
  newCustomFieldOptions = '';

  readonly notificationEventItems: Array<{ type: NotificationEventType; label: string }> = [
    { type: 'task_assigned', label: 'Task assigned to you' },
    { type: 'mention', label: 'You were mentioned (@user)' },
    { type: 'due_tomorrow', label: 'Task due tomorrow' },
    { type: 'overdue', label: 'Task overdue' },
    { type: 'comment_added', label: 'Comment added' },
    { type: 'comment_reply', label: 'Comment reply' },
    { type: 'status_change', label: 'Status changed' },
    { type: 'priority_change', label: 'Priority changed' },
    { type: 'task_blocked', label: 'Task blocked' },
    { type: 'sprint_started', label: 'Sprint started' },
    { type: 'sprint_ending', label: 'Sprint ending' },
    { type: 'milestone_completed', label: 'Milestone completed' },
    { type: 'project_added', label: 'Added to a project' }
  ];

  async addProjectCustomField(projectId: string) {
    const name = this.newCustomFieldName.trim();
    if (!name) return;
    const options =
      this.newCustomFieldType === 'select' || this.newCustomFieldType === 'multi_select'
        ? this.newCustomFieldOptions.split(',').map(o => o.trim()).filter(Boolean)
        : undefined;
    await this.projectService.addCustomField(projectId, {
      name,
      type: this.newCustomFieldType,
      options
    });
    this.newCustomFieldName = '';
    this.newCustomFieldOptions = '';
    this.newCustomFieldType = 'text';
  }

  async removeProjectCustomField(projectId: string, fieldId: string) {
    await this.projectService.removeCustomField(projectId, fieldId);
  }

  getWorkspaceMemberCount(projectId: string): number {
    return 1;
  }

  async addNewWorkflowColumn(projectId: string) {
    if (!this.newColumnName.trim()) return;
    const name = this.newColumnName.trim();
    const existingNames = this.columns.map(c => c.name.trim().toLowerCase());
    if (existingNames.includes(name.toLowerCase())) {
      alert(`A workflow status column named "${name}" already exists in this project.`);
      return;
    }
    const created = await this.workflowService.createWorkflow(projectId, name);
    this.columns.push(JSON.parse(JSON.stringify(created)));
    this.newColumnName = '';
  }

  removeColumn(col: Workflow, index: number) {
    if (this.columns.length <= 1) {
      alert('Cannot delete the only remaining status column in a workflow.');
      return;
    }

    const projId = this.activeProject()?.id || 'global';
    const colNameLower = col.name.trim().toLowerCase();

    const assignedTasks = this.taskService.tasks().filter(t => {
      if (projId !== 'global' && t.project_id !== projId) return false;
      if (t.workflow_id === col.id) return true;
      if (t.status === col.id) return true;
      if (colNameLower && t.status?.trim().toLowerCase() === colNameLower) return true;
      return false;
    });

    if (assignedTasks.length > 0) {
      const remainingCols = this.columns.filter((_, i) => i !== index);
      const fallbackName = remainingCols.length > 0 ? remainingCols[0].name : 'Backlog';
      const confirmed = window.confirm(
        `Column "${col.name}" currently has ${assignedTasks.length} task(s) assigned to it.\n\nDeleting this column will reassign those task(s) to "${fallbackName}". Are you sure you want to proceed?`
      );
      if (!confirmed) return;
    }

    this.columns.splice(index, 1);
    if (col.id && !col.id.startsWith('temp-')) {
      if (!this.deletedColumnIds.includes(col.id)) {
        this.deletedColumnIds.push(col.id);
      }
    }
  }

  moveColumn(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= this.columns.length) return;
    const temp = this.columns[index];
    this.columns[index] = this.columns[target];
    this.columns[target] = temp;
  }

  toggleAllowAllForColumn(col: Workflow, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    col.allow_all_transitions = checked;
    if (checked) {
      col.allowed_transitions = [];
    }
  }

  togglePredecessor(col: Workflow, predId: string) {
    if (!col.allowed_transitions) col.allowed_transitions = [];
    const idx = col.allowed_transitions.indexOf(predId);
    if (idx >= 0) {
      col.allowed_transitions.splice(idx, 1);
    } else {
      col.allowed_transitions.push(predId);
    }
  }

  async applySequentialPreset(projectId: string) {
    await this.workflowService.resetToSequentialPipeline(projectId);
    this.loadProjectColumns(projectId);
    this.triggerSavedToast();
  }

  async applyAllowAllPreset(projectId: string) {
    await this.workflowService.allowAllTransitionsForProject(projectId);
    this.loadProjectColumns(projectId);
    this.triggerSavedToast();
  }

  resetToDefaults(projectId: string) {
    this.resetConfirmOpen.set(true);
  }

  async executeResetToDefaults() {
    this.resetConfirmOpen.set(false);
    const proj = this.activeProject();
    if (!proj) return;
    const defaults = await this.workflowService.resetToDefaultWorkflows(proj.id);
    this.columns = JSON.parse(JSON.stringify(defaults));
    this.triggerSavedToast();
  }

  async saveWorkflowChanges(projectId: string) {
    this.triggerSavedToast();
    for (const delId of this.deletedColumnIds) {
      await this.workflowService.deleteWorkflow(delId, projectId);
    }
    this.deletedColumnIds = [];
    await this.workflowService.updateWorkflowPositions(projectId, this.columns);
  }

  private triggerSavedToast() {
    this.savedToast.set(true);
    setTimeout(() => {
      this.savedToast.set(false);
    }, 3000);
  }

  openDeleteWorkspaceModal(project: Project) {
    this.projectToDelete.set(project);
    this.showDeleteWorkspaceModal.set(true);
  }

  closeDeleteWorkspaceModal() {
    this.showDeleteWorkspaceModal.set(false);
    this.projectToDelete.set(null);
  }

  async executeDeleteWorkspace() {
    const proj = this.projectToDelete();
    if (!proj) return;

    const projId = proj.id;
    this.closeDeleteWorkspaceModal();

    await this.projectService.deleteProject(projId);
    this.activeSection.set('overview');
  }
}
