import { Component, Input, Output, EventEmitter, HostListener, ElementRef, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { registerModal, unregisterModal, isTopModal } from '../../../core/utils/ui/modal-stack.util';
import { trapFocusInContainer } from '../../../core/utils/ui/a11y.util';

@Component({
  selector: 'app-ui-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (open) {
      <div
        class="modal-overlay ui-dialog-overlay"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="title || ariaLabel"
        [style.z-index]="modalZIndex"
        (click)="onBackdropClick()"
      >
        <div
          class="modal-card paper-panel font-mono ui-dialog-card"
          [style.max-width]="maxWidth"
          (click)="$event.stopPropagation()"
        >
          @if (title || showClose) {
            <div class="modal-header ui-dialog-header">
              <div class="ui-dialog-title-wrap">
                @if (icon) {
                  <i [class]="icon"></i>
                }
                @if (title) {
                  <h3>{{ title }}</h3>
                }
              </div>
              @if (showClose) {
                <button
                  type="button"
                  class="btn btn-ghost btn-xs"
                  aria-label="Close dialog"
                  (click)="close.emit()"
                >
                  <i class="fi fi-rr-cross"></i>
                </button>
              }
            </div>
          }

          <div class="ui-dialog-body">
            <ng-content></ng-content>
          </div>

          <div class="ui-dialog-footer">
            <ng-content select="[dialog-footer]"></ng-content>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .ui-dialog-card {
      width: 100%;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .ui-dialog-title-wrap {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .ui-dialog-title-wrap h3 {
      margin: 0;
      font-size: 0.95rem;
      font-weight: 700;
    }
    .ui-dialog-body {
      padding: 1rem;
      overflow-y: auto;
      flex: 1;
    }
    .ui-dialog-footer:empty {
      display: none;
    }
    .ui-dialog-footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      padding: 0.75rem 1rem;
      border-top: 1px solid var(--border-subtle);
    }
  `]
})
export class UiDialogComponent implements OnInit, OnDestroy {
  @Input() open = true;
  @Input() title = '';
  @Input() ariaLabel = 'Dialog';
  @Input() icon = '';
  @Input() maxWidth = '560px';
  @Input() showClose = true;
  @Input() closeOnBackdrop = true;
  @Output() close = new EventEmitter<void>();

  modalZIndex = 2000;
  private readonly modalId = 'ui-dialog-' + Math.random().toString(36).slice(2, 9);

  constructor(private elRef: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    this.modalZIndex = registerModal(this.modalId);
  }

  ngOnDestroy(): void {
    unregisterModal(this.modalId);
  }

  onBackdropClick(): void {
    if (this.closeOnBackdrop) {
      this.close.emit();
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.open || !isTopModal(this.modalId)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close.emit();
      return;
    }
    const card = this.elRef.nativeElement.querySelector<HTMLElement>('.ui-dialog-card');
    trapFocusInContainer(event, card);
  }
}
