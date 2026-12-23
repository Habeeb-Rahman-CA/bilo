import { Component, Input, Output, EventEmitter, HostListener, ElementRef, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface UiDropdownItem {
  id: string;
  label: string;
  icon?: string;
  danger?: boolean;
  disabled?: boolean;
}

@Component({
  selector: 'app-ui-dropdown',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="ui-dropdown-wrap">
      <button
        type="button"
        class="btn btn-secondary btn-xs font-mono ui-dropdown-trigger"
        [attr.aria-expanded]="open()"
        aria-haspopup="menu"
        (click)="toggle($event)"
      >
        @if (triggerIcon) {
          <i [class]="triggerIcon"></i>
        }
        <span>{{ triggerLabel }}</span>
        <i class="fi fi-rr-angle-small-down"></i>
      </button>

      @if (open()) {
        <div
          class="ui-dropdown-menu paper-panel font-mono"
          role="menu"
          [class.align-right]="align === 'right'"
          [style.margin-top.px]="offsetPx"
        >
          @for (item of items; track item.id) {
            <button
              type="button"
              role="menuitem"
              class="ui-dropdown-item"
              [class.danger]="item.danger"
              [disabled]="item.disabled"
              (click)="selectItem(item)"
            >
              @if (item.icon) {
                <i [class]="item.icon"></i>
              }
              <span>{{ item.label }}</span>
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .ui-dropdown-wrap {
      position: relative;
      display: inline-block;
    }
    .ui-dropdown-menu {
      position: absolute;
      top: 100%;
      left: 0;
      min-width: 170px;
      z-index: 1500;
      padding: 0.3rem;
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      box-shadow: var(--shadow-modal);
    }
    .ui-dropdown-menu.align-right {
      left: auto;
      right: 0;
    }
    .ui-dropdown-item {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      width: 100%;
      text-align: left;
      padding: 0.4rem 0.6rem;
      background: transparent;
      border: none;
      border-radius: var(--radius-xs);
      color: var(--text-main);
      font-size: 0.74rem;
      font-family: var(--font-mono);
      cursor: pointer;
    }
    .ui-dropdown-item:hover:not(:disabled) {
      background: var(--bg-surface-hover);
    }
    .ui-dropdown-item.danger {
      color: var(--accent-rose);
    }
    .ui-dropdown-item:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `]
})
export class UiDropdownComponent {
  @Input() triggerLabel = 'Actions';
  @Input() triggerIcon = '';
  @Input() items: UiDropdownItem[] = [];
  @Input() align: 'left' | 'right' = 'left';
  @Input() offsetPx = 6;
  @Output() itemSelected = new EventEmitter<UiDropdownItem>();

  open = signal<boolean>(false);

  constructor(private elRef: ElementRef<HTMLElement>) {}

  toggle(event: Event): void {
    event.stopPropagation();
    this.open.update(v => !v);
  }

  selectItem(item: UiDropdownItem): void {
    if (item.disabled) return;
    this.open.set(false);
    this.itemSelected.emit(item);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.elRef.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) {
      this.open.set(false);
    }
  }
}
