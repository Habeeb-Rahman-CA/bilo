import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export type UiButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type UiButtonSize = 'xs' | 'sm' | 'md';

@Component({
  selector: 'app-ui-button',
  standalone: true,
  imports: [CommonModule],
  template: `
    <button
      [type]="type"
      class="btn font-mono"
      [ngClass]="['btn-' + variant, 'btn-' + size, fullWidth ? 'btn-block' : '']"
      [disabled]="disabled || loading"
      [attr.aria-label]="ariaLabel || null"
      [attr.title]="title || null"
      (click)="onClick($event)"
    >
      @if (loading) {
        <i class="fi fi-rr-spinner spinner-icon"></i>
      } @else if (icon) {
        <i [class]="icon"></i>
      }
      <ng-content></ng-content>
    </button>
  `,
  styles: [`
    :host {
      display: inline-flex;
    }
    .btn-block {
      width: 100%;
      justify-content: center;
    }
  `]
})
export class UiButtonComponent {
  @Input() variant: UiButtonVariant = 'secondary';
  @Input() size: UiButtonSize = 'sm';
  @Input() type: 'button' | 'submit' | 'reset' = 'button';
  @Input() icon = '';
  @Input() disabled = false;
  @Input() loading = false;
  @Input() fullWidth = false;
  @Input() ariaLabel = '';
  @Input() title = '';
  @Output() clicked = new EventEmitter<MouseEvent>();

  onClick(event: MouseEvent): void {
    if (!this.disabled && !this.loading) {
      this.clicked.emit(event);
    }
  }
}
