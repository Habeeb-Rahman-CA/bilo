import { Injectable, signal, OnDestroy } from '@angular/core';
import { ThemeService } from './theme.service';

export type WorkspaceSection = '01 TODAY' | '03 BACKLOG' | '04 TASKS' | '05 CALENDAR' | '06 ARCHIVE' | '07 SETTINGS' | '02 PLANNING';

export interface WorkspaceItem {
  id: WorkspaceSection;
  key: string;
  name: string;
  code: string;
  icon: string;
  desc: string;
}

export interface GlobalShortcutItem {
  title: string;
  desc: string;
  keys: string[];
}

const WORKSPACE_HASH_MAP: Record<string, WorkspaceSection> = {
  'today': '01 TODAY',
  'dashboard': '01 TODAY',
  'backlog': '03 BACKLOG',
  'tasks': '04 TASKS',
  'board': '04 TASKS',
  'calendar': '05 CALENDAR',
  'archive': '06 ARCHIVE',
  'settings': '07 SETTINGS',
  'planning': '02 PLANNING',
  'roadmap': '02 PLANNING'
};

const WORKSPACE_SECTION_TO_HASH: Record<WorkspaceSection, string> = {
  '01 TODAY': 'today',
  '03 BACKLOG': 'backlog',
  '04 TASKS': 'tasks',
  '05 CALENDAR': 'calendar',
  '06 ARCHIVE': 'archive',
  '07 SETTINGS': 'settings',
  '02 PLANNING': 'planning'
};

@Injectable({
  providedIn: 'root'
})
export class WorkspaceService implements OnDestroy {
  activeWorkspace = signal<WorkspaceSection>(this.getInitialWorkspace());
  maintenanceMode = signal<boolean>(false);
  commandPaletteOpen = signal<boolean>(false);
  shortcutsModalOpen = signal<boolean>(false);
  globalCreateTaskModalOpen = signal<boolean>(false);
  reportIssueModalOpen = signal<boolean>(false);

  readonly workspaces: WorkspaceItem[] = [
    { id: '01 TODAY', key: '1', name: 'DASHBOARD', code: '01', icon: 'fi fi-rr-dashboard', desc: 'My Work & workspace overview' },
    { id: '02 PLANNING', key: '2', name: 'PLANNING', code: '02', icon: 'fi fi-rr-bullseye', desc: 'Goals, roadmap, milestones, sprints, epics & releases' },
    { id: '03 BACKLOG', key: '3', name: 'BACKLOG', code: '03', icon: 'fi fi-rr-list-check', desc: 'Workspace task backlog & saved views' },
    { id: '04 TASKS', key: '4', name: 'BOARD', code: '04', icon: 'fi fi-rr-layout-fluid', desc: 'Kanban workflow board' },
    { id: '05 CALENDAR', key: '5', name: 'CALENDAR', code: '05', icon: 'fi fi-rr-calendar', desc: 'Month calendar & Gantt timeline' },
    { id: '06 ARCHIVE', key: '6', name: 'ARCHIVE', code: '06', icon: 'fi fi-rr-box-alt', desc: 'Completed history, exports & Trash bin' },
    { id: '07 SETTINGS', key: '7', name: 'SETTINGS', code: '07', icon: 'fi fi-rr-settings', desc: 'Workflows, RBAC, security, API, webhooks & automations' }
  ];

  readonly globalShortcuts: GlobalShortcutItem[] = [
    { title: 'Command Palette Search', desc: 'Search tasks, projects, or trigger actions', keys: ['⌘', 'K'] },
    { title: 'Create New Task', desc: 'Open quick task creation modal in any workspace', keys: ['N', '/', 'C'] },
    { title: 'Create New Project', desc: 'Open template-powered Create Project modal', keys: ['⇧', 'N'] },
    { title: 'Focus Workspace Search', desc: 'Jump straight into search/filter bar', keys: ['/'] },
    { title: 'Toggle Sidebar', desc: 'Collapse or expand left navigation sidebar', keys: ['['] },
    { title: 'Go-To Workspace Chords', desc: 'Press G then T (Today), B (Board), L (Backlog), P (Planning), C (Calendar), A (Archive), S (Settings)', keys: ['G', '…'] },
    { title: 'List / My Work Navigation', desc: 'Move focus down/up, Enter to open, D to mark Done, X to select', keys: ['J', 'K', 'D', 'X'] },
    { title: 'Kanban Keyboard Move', desc: 'Focus card + Shift+Arrows to move column, Shift+D for Done', keys: ['⇧', '←', '→'] },
    { title: 'Toggle View Mode', desc: 'Switch My Work / Overview or Month / Gantt Timeline', keys: ['V'] },
    { title: 'Toggle My Work Scope', desc: 'Switch Assigned to Me vs All Accessible Projects', keys: ['M'] },
    { title: 'Switch Project Workspace', desc: 'Open top-bar Workspace Switcher dropdown', keys: ['W'] },
    { title: 'Notifications Inbox', desc: 'Open or close top-bar Notifications popover', keys: ['I'] },
    { title: 'User Profile Menu', desc: 'Open or close top-bar Account & Profile menu', keys: ['U'] },
    { title: 'Refresh Workspace Data', desc: 'Reload latest projects and tasks from Supabase', keys: ['R'] },
    { title: 'Back to Settings Overview', desc: 'Return from a Settings sub-section', keys: ['⌫'] },
    { title: 'Toggle Dark / Light Theme', desc: 'Switch between Dark Theme and Light Theme', keys: ['T'] },
    { title: 'System Reference Guide', desc: 'Toggle this help & keyboard cheat sheet', keys: ['?'] },
    { title: 'Close Modal / Dismiss Overlay', desc: 'Exit open dialogs, drawers, or palettes', keys: ['ESC'] }
  ];

  get workspaceKeyRange(): string {
    if (!this.workspaces || this.workspaces.length === 0) return '';
    const firstKey = this.workspaces[0].key;
    const lastKey = this.workspaces[this.workspaces.length - 1].key;
    return firstKey === lastKey ? firstKey : `${firstKey}-${lastKey}`;
  }

  constructor(public themeService: ThemeService) {
    this.initKeyboardListeners();
    this.initHashListener();
  }

  private cleanHash(hashOrHref: string): string {
    if (!hashOrHref) return '';
    let hash = hashOrHref;
    if (hash.includes('#')) {
      hash = hash.split('#').pop() || '';
    }
    if (hash.includes('?')) {
      hash = hash.split('?')[0];
    }
    return hash.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase().trim();
  }

  private getSavedOrDefaultWorkspace(): WorkspaceSection {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bilo_active_workspace') as WorkspaceSection;
      if (saved && WORKSPACE_SECTION_TO_HASH[saved]) {
        return saved;
      }
    }
    return '01 TODAY';
  }

  private getInitialWorkspace(): WorkspaceSection {
    if (typeof window !== 'undefined') {
      const rawHash = this.cleanHash(window.location.hash || window.location.href);
      if (rawHash) {
        if (WORKSPACE_HASH_MAP[rawHash]) {
          return WORKSPACE_HASH_MAP[rawHash];
        } else {
          // Invalid or unknown hash: fallback to saved or default workspace and correct the URL
          const fallback = this.getSavedOrDefaultWorkspace();
          const correctedHash = WORKSPACE_SECTION_TO_HASH[fallback] || 'today';
          window.history.replaceState(null, '', '#' + correctedHash);
          return fallback;
        }
      }

      const saved = localStorage.getItem('bilo_active_workspace') as WorkspaceSection;
      if (saved && WORKSPACE_SECTION_TO_HASH[saved]) {
        return saved;
      }
    }
    return '01 TODAY';
  }

  setWorkspace(workspace: WorkspaceSection, updateHash: boolean = true) {
    this.activeWorkspace.set(workspace);
    if (typeof window !== 'undefined') {
      localStorage.setItem('bilo_active_workspace', workspace);
      if (updateHash) {
        const hash = WORKSPACE_SECTION_TO_HASH[workspace] || 'today';
        window.history.replaceState(null, '', '#' + hash);
      }
    }
  }

  private hashChangeHandler: (() => void) | null = null;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;

  private initHashListener() {
    if (typeof window === 'undefined') return;
    this.hashChangeHandler = () => {
      const hash = this.cleanHash(window.location.hash);
      if (hash && WORKSPACE_HASH_MAP[hash]) {
        this.setWorkspace(WORKSPACE_HASH_MAP[hash], false);
      } else {
        const fallback = this.activeWorkspace() || this.getSavedOrDefaultWorkspace();
        this.setWorkspace(fallback, true);
      }
    };
    window.addEventListener('hashchange', this.hashChangeHandler);
  }

  toggleMaintenanceMode() {
    this.maintenanceMode.update(v => !v);
  }

  toggleCommandPalette() {
    this.commandPaletteOpen.update(v => !v);
  }

  toggleShortcutsModal() {
    this.shortcutsModalOpen.update(v => !v);
  }

  openCreateTaskModal() {
    this.globalCreateTaskModalOpen.set(true);
  }

  closeCreateTaskModal() {
    this.globalCreateTaskModalOpen.set(false);
  }

  openReportIssueModal() {
    this.reportIssueModalOpen.set(true);
  }

  closeReportIssueModal() {
    this.reportIssueModalOpen.set(false);
  }

  private hasBlockingModal(): boolean {
    if (
      this.commandPaletteOpen() ||
      this.shortcutsModalOpen() ||
      this.globalCreateTaskModalOpen() ||
      this.reportIssueModalOpen()
    ) {
      return true;
    }
    if (typeof document !== 'undefined') {
      return document.querySelectorAll('[role="dialog"], .modal-overlay').length > 0;
    }
    return false;
  }

  private initKeyboardListeners() {
    if (typeof window === 'undefined') return;

    this.keydownHandler = (e: KeyboardEvent) => {
      // Don't intercept shortcuts when typing in inputs/textareas/contenteditable
      const target = e.target as HTMLElement;
      const isInput = !!(
        target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          (typeof target.closest === 'function' && (
            !!target.closest('[contenteditable="true"]') ||
            !!target.closest('[contenteditable=""]') ||
            !!target.closest('.ProseMirror') ||
            !!target.closest('.ql-editor') ||
            !!target.closest('[role="textbox"]')
          ))
        )
      );

      // Global hotkeys (Cmd+K / Ctrl+K)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggleCommandPalette();
        return;
      }

      // Escape closes modals
      if (e.key === 'Escape') {
        if (this.reportIssueModalOpen()) {
          this.reportIssueModalOpen.set(false);
          return;
        }
        if (this.globalCreateTaskModalOpen()) {
          this.globalCreateTaskModalOpen.set(false);
          return;
        }
        if (this.commandPaletteOpen()) {
          this.commandPaletteOpen.set(false);
          return;
        }
        if (this.shortcutsModalOpen()) {
          this.shortcutsModalOpen.set(false);
          return;
        }
      }

      // Respect already-handled shortcuts/chords (e.g., G -> T chord) and open modals
      if (isInput || e.defaultPrevented || this.hasBlockingModal()) return;

      // New Task shortcut (N without Shift; Shift+N is reserved for New Project)
      if (e.key.toLowerCase() === 'n' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this.openCreateTaskModal();
        return;
      }

      // Numeric shortcuts for switching workspace based on workspaces array
      const navItem = this.workspaces.find(w => w.key === e.key);
      if (navItem && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this.setWorkspace(navItem.id);
        return;
      }

      // Toggle theme shortcut (T or t)
      if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this.themeService.toggleTheme();
        return;
      }

      // Help shortcut (?)
      if (e.key === '?') {
        e.preventDefault();
        this.toggleShortcutsModal();
      }
    };
    window.addEventListener('keydown', this.keydownHandler);
  }

  ngOnDestroy() {
    if (typeof window !== 'undefined') {
      if (this.hashChangeHandler) {
        window.removeEventListener('hashchange', this.hashChangeHandler);
        this.hashChangeHandler = null;
      }
      if (this.keydownHandler) {
        window.removeEventListener('keydown', this.keydownHandler);
        this.keydownHandler = null;
      }
    }
  }
}
