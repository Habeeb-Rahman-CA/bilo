import { describe, it, expect, vi, beforeEach } from 'vitest';
import { KeyboardShortcutService, isEditableEventTarget } from './keyboard-shortcut.service';

function key(k: string, opts: KeyboardEventInit = {}, target?: HTMLElement): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key: k, cancelable: true, ...opts });
  if (target) Object.defineProperty(ev, 'target', { value: target });
  return ev;
}

describe('KeyboardShortcutService', () => {
  let ws: any;
  let svc: KeyboardShortcutService;

  beforeEach(() => {
    document.body.innerHTML = '';
    ws = {
      setWorkspace: vi.fn(),
      openCreateTaskModal: vi.fn(),
      commandPaletteOpen: () => false,
      shortcutsModalOpen: () => false,
      globalCreateTaskModalOpen: () => false,
      reportIssueModalOpen: () => false
    };
    svc = new KeyboardShortcutService(ws);
  });

  it('completes g-chords to navigate workspaces', () => {
    svc.handleKeydown(key('g'));
    expect(svc.pendingChord()).toBe('g');
    svc.handleKeydown(key('b'));
    expect(ws.setWorkspace).toHaveBeenCalledWith('04 TASKS');
    expect(svc.pendingChord()).toBeNull();

    svc.handleKeydown(key('g'));
    svc.handleKeydown(key('p'));
    expect(ws.setWorkspace).toHaveBeenCalledWith('02 PLANNING');
  });

  it('emits list navigation and action events', () => {
    svc.handleKeydown(key('j'));
    expect(svc.lastAction()?.type).toBe('nav_next');
    svc.handleKeydown(key('k'));
    expect(svc.lastAction()?.type).toBe('nav_prev');
    svc.handleKeydown(key('d'));
    expect(svc.lastAction()?.type).toBe('mark_done');
    svc.handleKeydown(key('/'));
    expect(svc.lastAction()?.type).toBe('focus_search');
    svc.handleKeydown(key('N', { shiftKey: true }));
    expect(svc.lastAction()?.type).toBe('new_project');
  });

  it('emits top-bar and screen control actions (W, I, U, R, M, Backspace)', () => {
    svc.handleKeydown(key('w'));
    expect(svc.lastAction()?.type).toBe('toggle_workspace_switcher');
    svc.handleKeydown(key('i'));
    expect(svc.lastAction()?.type).toBe('toggle_notifications');
    svc.handleKeydown(key('u'));
    expect(svc.lastAction()?.type).toBe('toggle_user_menu');
    svc.handleKeydown(key('r'));
    expect(svc.lastAction()?.type).toBe('refresh_data');
    svc.handleKeydown(key('m'));
    expect(svc.lastAction()?.type).toBe('toggle_my_work_scope');
    svc.handleKeydown(key('Backspace'));
    expect(svc.lastAction()?.type).toBe('go_back');
  });

  it('opens the create-task modal on C', () => {
    svc.handleKeydown(key('c'));
    expect(ws.openCreateTaskModal).toHaveBeenCalled();
  });

  it('ignores shortcuts while typing in inputs or when modifiers are held', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    svc.handleKeydown(key('j', {}, input));
    expect(svc.lastAction()).toBeNull();

    svc.handleKeydown(key('j', { ctrlKey: true }));
    expect(svc.lastAction()).toBeNull();
    expect(isEditableEventTarget(input)).toBe(true);
  });

  it('ignores single-key actions while a dialog is open', () => {
    const dlg = document.createElement('div');
    dlg.setAttribute('role', 'dialog');
    document.body.appendChild(dlg);
    svc.handleKeydown(key('j'));
    expect(svc.lastAction()).toBeNull();
  });
});
