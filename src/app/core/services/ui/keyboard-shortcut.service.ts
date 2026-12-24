import { Injectable, signal, OnDestroy } from '@angular/core';
import { WorkspaceService, WorkspaceSection } from './workspace.service';

export type KeyboardActionType =
  | 'focus_search'
  | 'toggle_sidebar'
  | 'new_project'
  | 'nav_next'
  | 'nav_prev'
  | 'open_focused'
  | 'mark_done'
  | 'toggle_select'
  | 'toggle_view_mode'
  | 'toggle_workspace_switcher'
  | 'toggle_notifications'
  | 'toggle_user_menu'
  | 'refresh_data'
  | 'toggle_my_work_scope'
  | 'go_back';

export interface KeyboardActionEvent {
  type: KeyboardActionType;
  seq: number;
}

const GO_CHORD_MAP: Record<string, WorkspaceSection> = {
  t: '01 TODAY',
  d: '01 TODAY',
  l: '03 BACKLOG',
  b: '04 TASKS',
  c: '05 CALENDAR',
  a: '06 ARCHIVE',
  s: '07 SETTINGS',
  p: '02 PLANNING'
};

export function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  ) {
    return true;
  }
  if (typeof el.closest === 'function') {
    return !!(
      el.closest('[contenteditable="true"]') ||
      el.closest('[contenteditable=""]') ||
      el.closest('.ProseMirror') ||
      el.closest('.ql-editor') ||
      el.closest('[role="textbox"]')
    );
  }
  return false;
}

@Injectable({
  providedIn: 'root'
})
export class KeyboardShortcutService implements OnDestroy {
  pendingChord = signal<string | null>(null);
  lastAction = signal<KeyboardActionEvent | null>(null);

  private chordTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(private workspaceService: WorkspaceService) {
    this.attachListener();
  }

  private attachListener(): void {
    if (typeof window === 'undefined') return;
    this.keydownHandler = (e: KeyboardEvent) => this.handleKeydown(e);
    window.addEventListener('keydown', this.keydownHandler);
  }

  ngOnDestroy(): void {
    if (this.keydownHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.keydownHandler);
      this.keydownHandler = null;
    }
    this.clearChord();
  }

  private clearChord(): void {
    if (this.chordTimer) {
      clearTimeout(this.chordTimer);
      this.chordTimer = null;
    }
    this.pendingChord.set(null);
  }

  private emitAction(type: KeyboardActionType): void {
    this.seq++;
    this.lastAction.set({ type, seq: this.seq });
  }

  private hasOpenModal(): boolean {
    if (typeof document === 'undefined') return false;
    return (
      this.workspaceService.commandPaletteOpen() ||
      this.workspaceService.shortcutsModalOpen() ||
      this.workspaceService.globalCreateTaskModalOpen() ||
      this.workspaceService.reportIssueModalOpen() ||
      document.querySelectorAll('[role="dialog"], .modal-overlay').length > 0
    );
  }

  handleKeydown(e: KeyboardEvent): void {
    if (isEditableEventTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();

    // 1. Complete pending 'g' Go-To chord (e.g., g -> b for Board)
    if (this.pendingChord() === 'g') {
      const targetWs = GO_CHORD_MAP[key];
      this.clearChord();
      if (targetWs) {
        e.preventDefault();
        this.workspaceService.setWorkspace(targetWs);
      }
      return;
    }

    // Do not fire single-key page actions while a modal/dialog is open
    if (this.hasOpenModal()) return;

    // 2. Initiate 'g' Go-To chord
    if (key === 'g' && !e.shiftKey) {
      e.preventDefault();
      this.pendingChord.set('g');
      if (this.chordTimer) clearTimeout(this.chordTimer);
      this.chordTimer = setTimeout(() => this.clearChord(), 1100);
      return;
    }

    // 3. Global single-key power actions
    if (e.key === '/') {
      e.preventDefault();
      this.emitAction('focus_search');
      return;
    }

    if (e.key === '[') {
      e.preventDefault();
      this.emitAction('toggle_sidebar');
      return;
    }

    if (e.shiftKey && key === 'n') {
      e.preventDefault();
      this.emitAction('new_project');
      return;
    }

    if (key === 'c' && !e.shiftKey) {
      e.preventDefault();
      this.workspaceService.openCreateTaskModal();
      return;
    }

    // 4. Universal List / Execution Navigation (Vim J/K, Enter, D, X, V)
    if (key === 'j' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('nav_next');
      return;
    }
    if (key === 'k' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('nav_prev');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      this.emitAction('open_focused');
      return;
    }
    if (key === 'd' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('mark_done');
      return;
    }
    if (key === 'x' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_select');
      return;
    }
    if (key === 'v' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_view_mode');
      return;
    }

    // 5. Top-bar & screen controls (W switcher, I notifications, U profile, R refresh, M scope, Backspace back)
    if (key === 'w' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_workspace_switcher');
      return;
    }
    if (key === 'i' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_notifications');
      return;
    }
    if (key === 'u' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_user_menu');
      return;
    }
    if (key === 'r' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('refresh_data');
      return;
    }
    if (key === 'm' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('toggle_my_work_scope');
      return;
    }
    if (e.key === 'Backspace' && !e.shiftKey) {
      e.preventDefault();
      this.emitAction('go_back');
    }
  }
}
