import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface UiTabOption<T = string> {
  value: T;
  label: string;
  icon?: string;
  badge?: string | number;
}

@Component({
  selector: 'app-ui-tabs',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="ui-tabs font-mono"
      [class.ui-tabs-underline]="variant === 'underline'"
      role="tablist"
      [attr.aria-label]="ariaLabel"
    >
      @for (tab of options; track tab.value) {
        <button
          type="button"
          role="tab"
          class="ui-tab-btn"
          [class.active]="value === tab.value"
          [attr.aria-selected]="value === tab.value"
          (click)="selectTab(tab.value)"
        >
          @if (tab.icon) {
            <i [class]="tab.icon"></i>
          }
          <span>{{ tab.label }}</span>
          @if (tab.badge !== undefined && tab.badge !== null) {
            <span class="ui-tab-badge">{{ tab.badge }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [`
    .ui-tabs {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-xs);
      overflow: hidden;
      background: var(--bg-surface-subtle);
    }
    .ui-tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.32rem 0.68rem;
      font-size: 0.72rem;
      font-family: var(--font-mono);
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .ui-tab-btn:hover {
      color: var(--text-main);
    }
    .ui-tab-btn.active {
      background: var(--bg-surface-active);
      color: var(--text-main);
      font-weight: 700;
    }
    .ui-tabs-underline {
      border: none;
      border-bottom: 1px solid var(--border-subtle);
      border-radius: 0;
      background: transparent;
      gap: 0.25rem;
    }
    .ui-tabs-underline .ui-tab-btn.active {
      background: transparent;
      border-bottom: 2px solid var(--accent-cyan);
    }
    .ui-tab-badge {
      font-size: 0.62rem;
      padding: 0.05rem 0.3rem;
      border-radius: 999px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
    }
  `]
})
export class UiTabsComponent {
  @Input() options: UiTabOption<any>[] = [];
  @Input() value: any = '';
  @Input() variant: 'segmented' | 'underline' = 'segmented';
  @Input() ariaLabel = 'Tabs';
  @Output() valueChange = new EventEmitter<any>();

  selectTab(val: any): void {
    if (val !== this.value) {
      this.value = val;
      this.valueChange.emit(val);
    }
  }
}
