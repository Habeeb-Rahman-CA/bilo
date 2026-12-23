import { describe, it, expect } from 'vitest';
import {
  calculateContrastRatio,
  meetsWcagAA,
  trapFocusInContainer,
  getFocusableElements
} from './a11y.util';

describe('WCAG 2.1 AA Accessibility Utilities', () => {
  it('verifies Light Theme text/surface color pairs meet WCAG 2.1 AA (>= 4.5:1)', () => {
    expect(calculateContrastRatio('#1c1917', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(meetsWcagAA('#1c1917', '#ffffff')).toBe(true);
    expect(meetsWcagAA('#44403c', '#ffffff')).toBe(true);
    expect(meetsWcagAA('#57534e', '#f8f6f0')).toBe(true);
    expect(meetsWcagAA('#be123c', '#ffffff')).toBe(true);
    expect(meetsWcagAA('#15803d', '#ffffff')).toBe(true);
  });

  it('verifies Dark Theme text/surface color pairs meet WCAG 2.1 AA (>= 4.5:1)', () => {
    expect(meetsWcagAA('#fafafa', '#141416')).toBe(true);
    expect(meetsWcagAA('#d4d4d8', '#141416')).toBe(true);
    expect(meetsWcagAA('#a1a1aa', '#141416')).toBe(true);
    expect(meetsWcagAA('#fafafa', '#09090b')).toBe(true);
  });

  it('rejects low-contrast color combinations under WCAG AA', () => {
    expect(meetsWcagAA('#cccccc', '#ffffff')).toBe(false);
    expect(calculateContrastRatio('#cccccc', '#ffffff')).toBeLessThan(4.5);
  });

  it('traps Tab and Shift+Tab focus cleanly inside modal containers', () => {
    const modal = document.createElement('div');
    const btn1 = document.createElement('button');
    const btn2 = document.createElement('button');
    modal.appendChild(btn1);
    modal.appendChild(btn2);
    document.body.appendChild(modal);

    expect(getFocusableElements(modal)).toHaveLength(2);

    // Tab from last element wraps to first
    btn2.focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    expect(trapFocusInContainer(tabEvent, modal)).toBe(true);
    expect(document.activeElement).toBe(btn1);

    // Shift+Tab from first element wraps to last
    const shiftTabEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    expect(trapFocusInContainer(shiftTabEvent, modal)).toBe(true);
    expect(document.activeElement).toBe(btn2);

    document.body.removeChild(modal);
  });
});
