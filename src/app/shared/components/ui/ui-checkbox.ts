import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-ui-checkbox',
  standalone: true,
  imports: [CommonModule],
  template: `
    <label class="ui-checkbox font-mono" [class.disabled]="disabled">
      <input
        type="checkbox"
        class="ui-checkbox-input"
        [checked]="checked"
        [indeterminate]="indeterminate"
        [disabled]="disabled"
        [attr.aria-label]="ariaLabel || label || null"
        (change)="onToggle($event)"
      />
      @if (label) {
        <span class="ui-checkbox-label">{{ label }}</span>
      }
      <ng-content></ng-content>
    </label>
  `,
  styles: [`
    .ui-checkbox {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      cursor: pointer;
      font-size: 0.76rem;
      color: var(--text-main);
      user-select: none;
    }
    .ui-checkbox.disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .ui-checkbox-input {
      width: 15px;
      height: 15px;
      accent-color: var(--accent-cyan);
      cursor: inherit;
    }
  `]
})
export class UiCheckboxComponent {
  @Input() checked = false;
  @Input() indeterminate = false;
  @Input() disabled = false;
  @Input() label = '';
  @Input() ariaLabel = '';
  @Output() checkedChange = new EventEmitter<boolean>();

  onToggle(event: Event): void {
    const next = (event.target as HTMLInputElement).checked;
    this.checked = next;
    this.checkedChange.emit(next);
  }
}
