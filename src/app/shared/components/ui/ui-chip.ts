import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiChipVariant = 'default' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'purple';

@Component({
  selector: 'app-ui-chip',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span
      class="ui-chip font-mono"
      [ngClass]="['ui-chip-' + variant, selected ? 'selected' : '', clickable ? 'clickable' : '']"
      [attr.role]="clickable ? 'button' : null"
      [attr.tabindex]="clickable ? 0 : null"
      (click)="clickable && clicked.emit()"
      (keydown.enter)="clickable && clicked.emit()"
    >
      @if (icon) {
        <i [class]="icon"></i>
      }
      <ng-content></ng-content>
      @if (removable) {
        <button
          type="button"
          class="ui-chip-remove"
          aria-label="Remove item"
          (click)="$event.stopPropagation(); removed.emit()"
        >
          ×
        </button>
      }
    </span>
  `,
  styles: [`
    .ui-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.16rem 0.5rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface-subtle);
      color: var(--text-main);
      font-size: 0.68rem;
      font-weight: 600;
      line-height: 1.3;
    }
    .ui-chip.clickable { cursor: pointer; }
    .ui-chip.selected {
      border-color: var(--accent-cyan);
      background: rgba(6, 182, 212, 0.14);
    }
    .ui-chip-cyan { border-color: rgba(6, 182, 212, 0.35); color: var(--accent-cyan); }
    .ui-chip-emerald { border-color: rgba(34, 197, 94, 0.35); color: var(--accent-emerald); }
    .ui-chip-amber { border-color: rgba(245, 158, 11, 0.35); color: var(--accent-amber); }
    .ui-chip-rose { border-color: rgba(244, 63, 94, 0.35); color: var(--accent-rose); }
    .ui-chip-purple { border-color: rgba(168, 85, 247, 0.35); color: var(--accent-purple); }
    .ui-chip-remove {
      background: none;
      border: none;
      color: inherit;
      cursor: pointer;
      padding: 0 0.1rem;
      font-size: 0.85rem;
      line-height: 1;
    }
  `]
})
export class UiChipComponent {
  @Input() variant: UiChipVariant = 'default';
  @Input() icon = '';
  @Input() selected = false;
  @Input() clickable = false;
  @Input() removable = false;
  @Output() clicked = new EventEmitter<void>();
  @Output() removed = new EventEmitter<void>();
}
