import { Component, Input, signal, OnInit, OnDestroy, Output, EventEmitter, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProjectService } from '../../../core/services/project/project.service';
import { AuthService } from '../../../core/services/auth/auth.service';
import { Project, ProjectMember, ProjectRole } from '../../../core/models/project.model';
import { PERMISSION_DEFINITIONS, PERMISSION_MATRIX, PROJECT_ROLES, ProjectPermission, hasPermission } from '../../../core/utils/security/permissions.util';
import { copyToClipboard } from '../../../core/utils/ui/clipboard.util';
import { ConfirmModalComponent } from './confirm-modal';
import { SelectComponent, SelectOption } from '../ui/select';
import { registerModal, unregisterModal, isTopModal, getModalZIndex } from '../../../core/utils/ui/modal-stack.util';

@Component({
  selector: 'app-project-access-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmModalComponent, SelectComponent],
  template: `
    <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="Project Access and Members" [style.z-index]="modalZIndex" (click)="closeModal()">
      <div class="modal-card access-modal-card paper-panel" (click)="$event.stopPropagation()">
        <!-- Header -->
        <div class="modal-header">
          <div class="header-title-box">
            <i class="fi fi-rr-users-alt text-cyan"></i>
            <div>
              <h3>Project Access & Members</h3>
              <span class="project-name-subtitle font-mono">
                {{ project.name }} • YOUR ROLE: <strong>{{ currentRole().toUpperCase() }}</strong>
              </span>
            </div>
          </div>
          <button class="btn btn-ghost btn-xs" (click)="closeModal()">
            <i class="fi fi-rr-cross"></i>
          </button>
        </div>

        <!-- Alert Notice -->
        @if (message()) {
          <div class="access-alert font-mono" [class.error]="isError()">
            <i [class]="isError() ? 'fi fi-rr-exclamation text-rose' : 'fi fi-rr-check-circle text-emerald'"></i>
            <span>{{ message() }}</span>
          </div>
        }

        <!-- Invite via Link Section (Owner & Admin only) -->
        @if (canManageMembers()) {
        <div class="invite-link-section paper-panel font-mono">
          <div class="invite-header">
            <label class="form-label">
              <i class="fi fi-rr-link text-cyan"></i> INVITE VIA LINK
            </label>
            <span class="expiration-hint text-cyan">
              <i class="fi fi-rr-clock"></i> Expires in {{ getExpirationLabel() }}
            </span>
          </div>
          <div class="invite-link-controls">
            <app-select
              class="role-select"
              [options]="roleOptions"
              [(value)]="inviteRole"
              (valueChange)="onInviteRoleChange($event)"
              [searchable]="false"
              [compact]="true"
            ></app-select>
            <app-select
              class="expiration-select"
              [options]="expirationOptions"
              [(value)]="inviteExpirationMs"
              (valueChange)="onInviteExpirationChange($event)"
              [searchable]="false"
              [compact]="true"
            ></app-select>
            <input
              type="text"
              class="form-input link-input"
              readonly
              [value]="generatedInviteLink()"
              (click)="copyInviteLink()"
            />
            <button class="btn btn-secondary btn-sm copy-btn" (click)="copyInviteLink()">
              @if (linkCopied()) {
                <i class="fi fi-rr-check text-emerald"></i> Copied!
              } @else {
                <i class="fi fi-rr-copy"></i> Copy
              }
            </button>
          </div>
          <div class="revoke-bar">
            <button type="button" class="btn btn-ghost btn-xs text-rose" (click)="revokeInviteLinks()" title="Revoke all previous invite links for this project">
              <i class="fi fi-rr-cross-circle"></i> Revoke Old Links
            </button>
            <span class="collaborator-notice">Former collaborators cannot rejoin via old links</span>
          </div>
        </div>

        <!-- Add Member Form -->
        <div class="add-member-section paper-panel font-mono">
          <label class="form-label">ADD TEAM MEMBER BY USER ID / EMAIL</label>
          <div class="add-member-form">
            <input
              type="text"
              class="form-input"
              placeholder="Enter User ID or Email"
              [(ngModel)]="newUserId"
            />
            <app-select
              class="role-select"
              [options]="roleOptions"
              [(value)]="newRole"
              [searchable]="false"
              [compact]="true"
            ></app-select>
            <button
              class="btn btn-primary btn-sm"
              [disabled]="submitting() || !newUserId.trim()"
              (click)="addMember()"
            >
              <i class="fi fi-rr-user-add"></i> Add
            </button>
          </div>
        </div>
        } @else {
          <div class="access-readonly-notice paper-panel font-mono">
            <i class="fi fi-rr-lock text-amber"></i>
            <span>Your role (<strong>{{ currentRole().toUpperCase() }}</strong>) has read-only access to project membership. Only Owners and Admins can invite or manage members.</span>
          </div>
        }

        <!-- Members List -->
        <div class="members-section font-mono">
          <div class="section-title">
            <span>CURRENT PROJECT MEMBERS ({{ members().length }})</span>
          </div>

          @if (loading()) {
            <div class="loading-state">
              <i class="fi fi-rr-spinner spinner-icon"></i> Loading project members...
            </div>
          } @else if (members().length === 0) {
            <div class="empty-state-card compact">
              <div class="empty-state-icon-badge warning">
                <i class="fi fi-rr-users-slash"></i>
              </div>
              <h4 class="empty-state-title">Solo Workspace</h4>
              <p class="empty-state-subtitle">No explicit team members added yet. Invite team members using the invite link or User ID / Email above to collaborate.</p>
            </div>
          } @else {
            <div class="members-list">
              @for (m of members(); track m.id) {
                <div class="member-item">
                  <div class="member-info">
                    <i class="fi fi-rr-user member-icon"></i>
                    <div class="member-text">
                      <span class="member-name">{{ getUserDisplayName(m) }}</span>
                      <span class="member-subtext">{{ getUserSubtext(m) }} • Added {{ m.created_at | date:'shortDate' }}</span>
                    </div>
                  </div>

                  <div class="member-actions">
                    @if (canManageMembers() && m.role !== 'owner') {
                      <select
                        class="form-input role-inline-select font-mono"
                        [ngModel]="m.role"
                        (ngModelChange)="changeMemberRole(m, $event)"
                        title="Change member role"
                      >
                        <option value="admin">admin</option>
                        <option value="member">member</option>
                        <option value="viewer">viewer</option>
                      </select>
                    } @else {
                      <span class="role-badge" [ngClass]="'role-' + m.role">{{ m.role }}</span>
                    }

                    @if (canTransferOwnership() && m.role !== 'owner') {
                      <button
                        class="btn btn-ghost btn-xs text-amber"
                        (click)="transferOwnership(m)"
                        title="Transfer project ownership (Owner only)"
                      >
                        Transfer
                      </button>
                    }

                    @if (canManageMembers() && m.role !== 'owner') {
                      <button
                        class="btn btn-ghost btn-xs text-rose"
                        (click)="removeMember(m.id)"
                        title="Remove member from project"
                      >
                        <i class="fi fi-rr-trash"></i>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </div>

        <!-- Role Permission Matrix -->
        <div class="perm-matrix-section font-mono">
          <div class="section-title">
            <span>ROLE PERMISSION MATRIX (SERVER-ENFORCED)</span>
          </div>
          <table class="perm-matrix-table">
            <thead>
              <tr>
                <th>Action</th>
                @for (r of rolesList; track r) {
                  <th [class.active-role-col]="currentRole() === r">{{ r | titlecase }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (perm of permissionDefs; track perm.key) {
                <tr>
                  <td>{{ perm.label }}</td>
                  @for (r of rolesList; track r) {
                    <td [class.active-role-col]="currentRole() === r">
                      @if (roleHasPerm(r, perm.key)) {
                        <span class="perm-yes">✓</span>
                      } @else {
                        <span class="perm-no">—</span>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Footer -->
        <div class="modal-footer font-mono">
          <button class="btn btn-secondary btn-sm" (click)="closeModal()">Done</button>
        </div>
      </div>
    </div>

    @if (confirmState(); as cs) {
      <app-confirm-modal
        [isOpen]="cs.open"
        [title]="cs.title"
        [message]="cs.message"
        [confirmText]="cs.confirmText || 'Confirm'"
        [type]="cs.type || 'danger'"
        [requireText]="cs.requireText"
        (confirm)="handleConfirm()"
        (cancel)="confirmState.set(null)"
      />
    }
  `,
  styles: [`
    .access-modal-card {
      max-width: 600px;
      max-height: 90vh;
      overflow-y: auto;
    }
    .access-readonly-notice {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.65rem 0.85rem;
      margin-bottom: 0.85rem;
      font-size: 0.72rem;
      color: var(--text-secondary);
      border-left: 3px solid var(--amber, #f59e0b);
    }
    .role-inline-select {
      padding: 0.15rem 0.4rem;
      font-size: 0.7rem;
      height: auto;
      width: auto;
      text-transform: uppercase;
    }
    .perm-matrix-section {
      margin-top: 1rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }
    .perm-matrix-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.7rem;
      margin-top: 0.45rem;
    }
    .perm-matrix-table th,
    .perm-matrix-table td {
      padding: 0.32rem 0.45rem;
      border-bottom: 1px solid var(--border-subtle);
      text-align: center;
    }
    .perm-matrix-table th:first-child,
    .perm-matrix-table td:first-child {
      text-align: left;
      color: var(--text-primary);
    }
    .perm-matrix-table th {
      color: var(--text-muted);
      font-size: 0.65rem;
      text-transform: uppercase;
    }
    .perm-matrix-table .active-role-col {
      background: rgba(6, 182, 212, 0.08);
    }
    .perm-yes { color: #22c55e; font-weight: 700; }
    .perm-no { color: var(--text-muted); opacity: 0.5; }
    .header-title-box {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }
    .header-title-box h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
    }
    .project-name-subtitle {
      font-size: 0.725rem;
      color: var(--text-muted);
    }
    .access-alert {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.55rem 0.75rem;
      border-radius: var(--radius-xs);
      font-size: 0.75rem;
      margin-bottom: 0.85rem;
      background: rgba(34, 197, 94, 0.12);
      border: 1px solid rgba(34, 197, 94, 0.3);
      color: #4ade80;
    }
    .access-alert.error {
      background: rgba(244, 63, 94, 0.12);
      border: 1px solid rgba(244, 63, 94, 0.3);
      color: #fb7185;
    }
    .add-member-section, .invite-link-section {
      padding: 0.75rem 0.85rem;
      margin-bottom: 0.85rem;
      background: var(--bg-surface-subtle);
    }
    .invite-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 0.35rem;
    }
    .invite-header .form-label {
      margin-bottom: 0;
    }
    .expiration-hint {
      font-size: 0.65rem;
      display: flex;
      align-items: center;
      gap: 0.25rem;
      opacity: 0.9;
    }
    .invite-link-controls {
      display: flex;
      gap: 0.4rem;
      margin-top: 0.35rem;
    }
    .expiration-select {
      width: 105px;
      min-width: 105px;
      flex-shrink: 0;
    }
    .revoke-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 0.5rem;
      padding-top: 0.35rem;
      border-top: 1px dashed var(--border-subtle);
    }
    .collaborator-notice {
      font-size: 0.625rem;
      color: var(--text-muted);
      font-style: italic;
    }
    .link-input {
      flex: 1;
      font-size: 0.75rem;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      color: var(--text-muted);
      cursor: pointer;
    }
    .copy-btn {
      white-space: nowrap;
    }
    .form-label {
      font-size: 0.65rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
      margin-bottom: 0.4rem;
      display: block;
    }
    .add-member-form {
      display: flex;
      gap: 0.4rem;
    }
    .add-member-form input {
      flex: 1;
    }
    .role-select {
      width: 105px;
      min-width: 105px;
      flex-shrink: 0;
    }
    .members-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .section-title {
      font-size: 0.675rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }
    .members-list {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      max-height: 240px;
      overflow-y: auto;
    }
    .member-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.75rem;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
    }
    .member-info {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .member-icon {
      color: var(--text-muted);
    }
    .member-text {
      display: flex;
      flex-direction: column;
    }
    .member-name {
      font-size: 0.825rem;
      font-weight: 700;
      color: var(--text-main);
    }
    .member-subtext {
      font-size: 0.675rem;
      color: var(--text-muted);
    }
    .member-actions {
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    .role-badge {
      font-size: 0.65rem;
      font-weight: 700;
      padding: 0.1rem 0.4rem;
      border-radius: var(--radius-xs);
      text-transform: uppercase;

    }
    .role-owner {
      background: rgba(168, 85, 247, 0.18);
      color: #c084fc;
      border: 1px solid rgba(168, 85, 247, 0.35);
    }
    .role-admin {
      background: rgba(6, 182, 212, 0.18);
      color: #38bdf8;
      border: 1px solid rgba(6, 182, 212, 0.35);
    }
    .role-member {
      background: rgba(34, 197, 94, 0.18);
      color: #4ade80;
      border: 1px solid rgba(34, 197, 94, 0.35);
    }
    .role-viewer {
      background: rgba(113, 113, 122, 0.2);
      color: #a1a1aa;
      border: 1px solid rgba(113, 113, 122, 0.35);
    }
    .loading-state, .empty-state {
      padding: 1rem;
      text-align: center;
      font-size: 0.775rem;
      color: var(--text-muted);
    }
    .modal-footer {
      margin-top: 1rem;
      display: flex;
      justify-content: flex-end;
    }
    .spinner-icon {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  `]
})
export class ProjectAccessModalComponent implements OnInit, OnDestroy {
  @Input() project!: Project;
  @Output() close = new EventEmitter<void>();

  private readonly modalId = 'project-access-modal-' + Math.random().toString(36).substring(2, 9);

  get modalZIndex(): number {
    return getModalZIndex(this.modalId);
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && isTopModal(this.modalId)) {
      e.preventDefault();
      this.closeModal();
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

  members = signal<ProjectMember[]>([]);
  loading = signal<boolean>(true);
  submitting = signal<boolean>(false);
  newUserId = '';
  newRole: ProjectRole = 'member';
  inviteRole: ProjectRole = 'member';
  inviteExpirationMs: number = 604800000; // 7 days default
  linkCopied = signal<boolean>(false);

  roleOptions: SelectOption[] = [
    { value: 'member', label: 'Member' },
    { value: 'admin', label: 'Admin' },
    { value: 'viewer', label: 'Viewer' }
  ];

  expirationOptions: SelectOption[] = [
    { value: 86400000, label: '24 Hours' },
    { value: 604800000, label: '7 Days' },
    { value: 2592000000, label: '30 Days' }
  ];

  message = signal<string>('');
  isError = signal<boolean>(false);
  generatedInviteLink = signal<string>('');

  getExpirationLabel(): string {
    const found = this.expirationOptions.find(o => String(o.value) === String(this.inviteExpirationMs));
    return found ? found.label : '7 Days';
  }

  async updateInviteLink() {
    if (!this.project) return;
    const link = await this.projectService.generateInviteLink(this.project.id, this.inviteRole, Number(this.inviteExpirationMs));
    this.generatedInviteLink.set(link);
  }

  async onInviteRoleChange(role: ProjectRole) {
    this.inviteRole = role;
    await this.updateInviteLink();
  }

  async onInviteExpirationChange(expMs: number) {
    this.inviteExpirationMs = Number(expMs);
    await this.updateInviteLink();
  }

  async revokeInviteLinks() {
    if (!this.project) return;
    this.projectService.revokeInviteLinks(this.project.id);
    await this.updateInviteLink();
    this.message.set('Previous invite links revoked. A new link has been generated.');
    this.isError.set(false);
  }

  async copyInviteLink() {
    let link = this.generatedInviteLink();
    if (!link && this.project) {
      link = await this.projectService.generateInviteLink(this.project.id, this.inviteRole, Number(this.inviteExpirationMs));
      this.generatedInviteLink.set(link);
    }
    if (!link) return;
    const success = await copyToClipboard(link);
    if (success) {
      this.linkCopied.set(true);
      setTimeout(() => this.linkCopied.set(false), 3000);
    }
  }

  constructor(
    public projectService: ProjectService,
    public authService: AuthService,
    private elementRef: ElementRef
  ) {}

  async ngOnInit() {
    registerModal(this.modalId);
    this.loadMembers();
    await this.updateInviteLink();
  }

  ngOnDestroy() {
    unregisterModal(this.modalId);
  }

  readonly rolesList = PROJECT_ROLES;
  readonly permissionDefs = PERMISSION_DEFINITIONS;

  roleHasPerm(role: ProjectRole, perm: ProjectPermission): boolean {
    return !!PERMISSION_MATRIX[role]?.[perm];
  }

  currentRole(): ProjectRole {
    if (this.isOwner()) return 'owner';
    return this.projectService.getUserRole(this.project?.id) || 'viewer';
  }

  canManageMembers(): boolean {
    return hasPermission(this.currentRole(), 'manage_members');
  }

  canTransferOwnership(): boolean {
    return hasPermission(this.currentRole(), 'transfer_ownership');
  }

  async changeMemberRole(m: ProjectMember, newRole: ProjectRole) {
    if (!this.canManageMembers() || m.role === 'owner' || m.role === newRole) return;
    const ok = await this.projectService.updateMemberRole(this.project.id, m.id, newRole);
    if (ok) {
      this.message.set(`Updated ${this.getUserDisplayName(m)} to ${newRole.toUpperCase()}.`);
      this.isError.set(false);
      await this.loadMembers();
    } else {
      this.isError.set(true);
      this.message.set('Permission denied or failed to update member role.');
    }
  }

  isOwner(): boolean {
    const user = this.authService.user();
    if (!user) return false;
    return this.project.user_id === user.id;
  }

  getUserDisplayName(m: ProjectMember): string {
    if (m.user_name && m.user_name.trim() && m.user_name !== m.user_id) {
      return m.user_name;
    }

    const currentUser = this.authService.user();
    if (currentUser && (m.user_id === currentUser.id || (m.user_email && m.user_email === currentUser.email))) {
      const meta = currentUser.user_metadata;
      if (meta && meta['display_name']) return meta['display_name'];
      if (meta && meta['full_name']) return meta['full_name'];
      if (meta && meta['name']) return meta['name'];
      if (currentUser.email) {
        const parts = currentUser.email.split('@')[0];
        return parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
      }
    }

    if (m.user_email) {
      const parts = m.user_email.split('@')[0];
      return parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    }

    if (m.user_id && m.user_id.includes('@')) {
      const parts = m.user_id.split('@')[0];
      return parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(m.user_id);
    if (!isUuid && m.user_id) {
      const clean = m.user_id.replace(/^usr_/, '').replace(/^user_/, '');
      return clean.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    }

    if (m.role === 'owner' || m.user_id === this.project?.user_id) {
      return 'Project Owner';
    }

    return `Team Member (${m.user_id.slice(0, 6)})`;
  }

  getUserSubtext(m: ProjectMember): string {
    if (m.user_email) return m.user_email;
    if (m.user_id && m.user_id.includes('@')) return m.user_id;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(m.user_id);
    if (isUuid) return `ID: ${m.user_id.slice(0, 8)}...`;
    return `ID: ${m.user_id}`;
  }

  async loadMembers() {
    if (!this.project) return;
    this.loading.set(true);
    let list = await this.projectService.getProjectMembers(this.project.id);
    const currentUser = this.authService.user();
    const ownerId = this.project.user_id || currentUser?.id;

    if (ownerId && !list.some(m => m.role === 'owner' || m.user_id === ownerId)) {
      const isCurrentOwner = currentUser && ownerId === currentUser.id;
      let ownerName = 'Project Owner';
      let ownerEmail = undefined;

      if (isCurrentOwner) {
        const meta = currentUser.user_metadata;
        ownerName = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
          (currentUser.email ? currentUser.email.split('@')[0].split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') : 'Project Owner');
        ownerEmail = currentUser.email;
      }

      const ownerMember: ProjectMember = {
        id: `owner-${ownerId}`,
        project_id: this.project.id,
        user_id: ownerId,
        role: 'owner',
        user_name: ownerName,
        user_email: ownerEmail,
        created_at: this.project.created_at || new Date().toISOString()
      };
      list = [ownerMember, ...list];
    } else {
      list = list.map(m => {
        if ((m.role === 'owner' || m.user_id === ownerId) && (!m.user_name || m.user_name === m.user_id)) {
          if (currentUser && ownerId === currentUser.id) {
            const meta = currentUser.user_metadata;
            const name = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
              (currentUser.email ? currentUser.email.split('@')[0].split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') : 'Project Owner');
            return { ...m, user_name: name, user_email: m.user_email || currentUser.email };
          } else {
            return { ...m, user_name: m.user_name || 'Project Owner' };
          }
        }
        return m;
      });
    }

    this.members.set(list);
    this.loading.set(false);
  }

  async addMember() {
    if (!this.newUserId.trim()) return;
    this.submitting.set(true);
    this.message.set('');
    this.isError.set(false);

    const result = await this.projectService.addProjectMemberDetailed(
      this.project.id,
      this.newUserId.trim(),
      this.newRole
    );

    if (result.success) {
      this.message.set(result.message || 'Member added successfully.');
      this.isError.set(false);
      this.newUserId = '';
      await this.loadMembers();
    } else {
      this.isError.set(true);
      this.message.set(result.error || 'Failed to add member.');
    }
    this.submitting.set(false);
  }

  confirmState = signal<{
    open: boolean;
    title: string;
    message: string;
    confirmText?: string;
    type?: 'danger' | 'warning' | 'info';
    requireText?: string;
    action: () => void;
  } | null>(null);

  removeMember(memberId: string) {
    this.confirmState.set({
      open: true,
      title: 'Remove Member',
      message: 'Are you sure you want to remove this member from the project?',
      confirmText: 'Remove',
      type: 'danger',
      action: async () => {
        const success = await this.projectService.removeProjectMember(this.project.id, memberId);
        if (success) {
          this.message.set('Member removed.');
          this.isError.set(false);
          await this.loadMembers();
        } else {
          this.isError.set(true);
          this.message.set('Failed to remove member.');
        }
      }
    });
  }

  transferOwnership(target: ProjectMember | string) {
    const targetUserId = typeof target === 'string' ? target : target.user_id;
    const recipientName = typeof target === 'string' 
      ? target 
      : this.getUserDisplayName(target);

    this.confirmState.set({
      open: true,
      title: 'Transfer Project Ownership',
      message: `PERMANENT ACTION: You are transferring ownership of project "${this.project.name}" to ${recipientName}. You will lose owner administrative privileges. This transfer cannot be undone.`,
      confirmText: 'Transfer Ownership',
      type: 'warning',
      requireText: this.project.name,
      action: async () => {
        const success = await this.projectService.transferOwnership(this.project.id, targetUserId);
        if (success) {
          this.message.set('Ownership transferred successfully.');
          this.isError.set(false);
          await this.loadMembers();
        } else {
          this.isError.set(true);
          this.message.set('Failed to transfer ownership.');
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

  closeModal() {
    this.close.emit();
  }
}
