import { describe, it, expect, vi } from 'vitest';
import { UiButtonComponent } from './ui-button';
import { UiTabsComponent } from './ui-tabs';
import { UiChipComponent } from './ui-chip';
import { UiCheckboxComponent } from './ui-checkbox';
import { UiDropdownComponent } from './ui-dropdown';
import { UiDialogComponent } from './ui-dialog';
import { sha256Hex, hmacSha256Hex } from '../../../core/utils/security/crypto.util';
import { formatShortDate, formatDateTime } from '../../../core/utils/ui/date.util';

describe('Uniform Reusable UI Kit & Shared Utils', () => {
  it('UiButtonComponent emits clicked only when enabled and not loading', () => {
    const btn = new UiButtonComponent();
    const spy = vi.fn();
    btn.clicked.subscribe(spy);

    btn.onClick(new MouseEvent('click'));
    expect(spy).toHaveBeenCalledTimes(1);

    btn.loading = true;
    btn.onClick(new MouseEvent('click'));
    expect(spy).toHaveBeenCalledTimes(1);

    btn.loading = false;
    btn.disabled = true;
    btn.onClick(new MouseEvent('click'));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('UiTabsComponent updates active value and emits valueChange', () => {
    const tabs = new UiTabsComponent();
    tabs.options = [
      { value: 'my_work', label: 'My Work' },
      { value: 'overview', label: 'Overview' }
    ];
    tabs.value = 'my_work';
    const spy = vi.fn();
    tabs.valueChange.subscribe(spy);

    tabs.selectTab('my_work');
    expect(spy).not.toHaveBeenCalled();

    tabs.selectTab('overview');
    expect(tabs.value).toBe('overview');
    expect(spy).toHaveBeenCalledWith('overview');
  });

  it('UiCheckboxComponent toggles checked state and emits checkedChange', () => {
    const cb = new UiCheckboxComponent();
    const spy = vi.fn();
    cb.checkedChange.subscribe(spy);

    cb.onToggle({ target: { checked: true } } as any);
    expect(cb.checked).toBe(true);
    expect(spy).toHaveBeenCalledWith(true);
  });

  it('UiDropdownComponent toggles menu, supports offsetPx, and closes on item selection or Escape', () => {
    const host = document.createElement('div');
    const dd = new UiDropdownComponent({ nativeElement: host } as any);
    dd.offsetPx = 8;
    const spy = vi.fn();
    dd.itemSelected.subscribe(spy);

    dd.toggle(new Event('click'));
    expect(dd.open()).toBe(true);

    dd.selectItem({ id: 'archive', label: 'Archive' });
    expect(dd.open()).toBe(false);
    expect(spy).toHaveBeenCalledWith({ id: 'archive', label: 'Archive' });

    dd.toggle(new Event('click'));
    dd.onEscape();
    expect(dd.open()).toBe(false);
  });

  it('UiDialogComponent registers in modal stack and emits close on backdrop click', () => {
    const host = document.createElement('div');
    const dlg = new UiDialogComponent({ nativeElement: host } as any);
    const spy = vi.fn();
    dlg.close.subscribe(spy);

    dlg.ngOnInit();
    expect(dlg.modalZIndex).toBeGreaterThanOrEqual(2000);
    dlg.onBackdropClick();
    expect(spy).toHaveBeenCalledTimes(1);
    dlg.ngOnDestroy();
  });

  it('UiChipComponent defaults cleanly and supports variants', () => {
    const chip = new UiChipComponent();
    expect(chip.variant).toBe('default');
    chip.variant = 'emerald';
    expect(chip.variant).toBe('emerald');
  });

  it('shared crypto and date utilities produce deterministic outputs', async () => {
    const hash = await sha256Hex('bilo');
    expect(hash).toHaveLength(64);
    const sig = await hmacSha256Hex('secret', '{"ok":true}');
    expect(sig).toHaveLength(64);

    expect(formatShortDate(undefined, 'N/A')).toBe('N/A');
    expect(formatShortDate('2026-12-23T00:00:00Z')).toContain('2026');
    expect(formatDateTime('')).toBe('N/A');
  });
});
