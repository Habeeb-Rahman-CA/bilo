import { Component, signal, Output, EventEmitter, OnInit, OnDestroy, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService, OAuthProvider } from '../../../core/services/auth/auth.service';
import { formatAuthError } from '../../../core/utils/security/auth-error.util';
import { registerModal, unregisterModal, isTopModal, getModalZIndex } from '../../../core/utils/ui/modal-stack.util';

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="Authentication Dialog" [style.z-index]="modalZIndex" (click)="closeModal()">
      <div class="modal-card auth-modal-card paper-panel" (click)="$event.stopPropagation()">
        <!-- Header Strip -->
        <div class="modal-header">
          <div class="header-title-box">
            <i class="fi fi-rr-shield-check text-cyan"></i>
            <h3>{{ mode() === 'login' ? 'Sign In to bilo' : 'Create bilo Account' }}</h3>
          </div>
          <button class="btn btn-ghost btn-xs" (click)="closeModal()">
            <i class="fi fi-rr-cross"></i>
          </button>
        </div>

        <!-- Mode Toggle Tabs -->
        <div class="auth-tabs font-mono">
          <button class="tab-btn" [class.active]="mode() === 'login'" (click)="setMode('login')">
            Sign In
          </button>
          <button class="tab-btn" [class.active]="mode() === 'signup'" (click)="setMode('signup')">
            Create Account
          </button>
        </div>

        <!-- Error / Info Alert Banner -->
        @if (!authService.isSupabaseConfigured) {
          <div class="auth-alert error-alert font-mono">
            <i class="fi fi-rr-exclamation text-rose"></i>
            <span>Cloud database unconfigured. Running in local storage mode; cloud sync is disabled.</span>
          </div>
        }

        @if (errorMessage()) {
          <div class="auth-alert error-alert font-mono">
            <i class="fi fi-rr-exclamation text-rose"></i>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        @if (successMessage()) {
          <div class="auth-alert success-alert font-mono">
            <i class="fi fi-rr-check-circle text-emerald"></i>
            <span>{{ successMessage() }}</span>
          </div>
        }

        <!-- OAuth Providers (GitHub, Google, Microsoft) -->
        <div class="oauth-grid font-mono">
          <button
            type="button"
            class="btn btn-secondary btn-xs oauth-btn-gh"
            [disabled]="submitting() || !authService.isSupabaseConfigured"
            (click)="onOAuthSignIn('github')"
          >
            <i class="fi fi-brands-github"></i> GitHub
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-xs"
            [disabled]="submitting() || !authService.isSupabaseConfigured"
            (click)="onOAuthSignIn('google')"
          >
            <i class="fi fi-brands-google"></i> Google
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-xs"
            [disabled]="submitting() || !authService.isSupabaseConfigured"
            (click)="onOAuthSignIn('azure')"
          >
            <i class="fi fi-brands-microsoft"></i> Microsoft
          </button>
        </div>

        <!-- Auth Form -->
        <form (ngSubmit)="onSubmit()" class="auth-form">
          <div class="form-group">
            <label class="form-label font-mono">EMAIL ADDRESS <span class="text-rose">*</span></label>
            <div class="input-with-icon">
              <i class="fi fi-rr-envelope input-icon"></i>
              <input
                type="email"
                class="form-input font-mono"
                placeholder="developer@example.com"
                [(ngModel)]="email"
                name="email"
                required
                autocomplete="email"
                [disabled]="submitting()"
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label font-mono">PASSWORD <span class="text-rose">*</span></label>
            <div class="input-with-icon">
              <i class="fi fi-rr-lock input-icon"></i>
              <input
                [type]="showPassword() ? 'text' : 'password'"
                class="form-input font-mono"
                placeholder="••••••••••••"
                [(ngModel)]="password"
                name="password"
                required
                minlength="6"
                autocomplete="current-password"
                [disabled]="submitting()"
              />
              <button
                type="button"
                class="toggle-pwd-btn btn btn-ghost btn-xs"
                (click)="togglePasswordVisibility()"
                title="Toggle password visibility"
                [disabled]="submitting()"
              >
                <i [class]="showPassword() ? 'fi fi-rr-eye-crossed' : 'fi fi-rr-eye'"></i>
              </button>
            </div>
            @if (mode() === 'signup' && password.length > 0 && password.length < 6) {
              <span class="field-error-text font-mono text-rose" style="font-size: 0.7rem; margin-top: 0.25rem;">
                <i class="fi fi-rr-exclamation"></i> Password must be at least 6 characters long
              </span>
            }
          </div>

          <div class="form-actions">
            <button
              type="submit"
              class="btn btn-primary btn-block font-mono"
              [disabled]="submitting() || !email || !password"
            >
              @if (submitting()) {
                <i class="fi fi-rr-spinner spinner-icon"></i> Processing...
              } @else {
                <i [class]="mode() === 'login' ? 'fi fi-rr-sign-in-alt' : 'fi fi-rr-user-add'"></i>
                {{ mode() === 'login' ? 'Sign In' : 'Create Account' }}
              }
            </button>
            @if (mode() === 'login') {
              <button
                type="button"
                class="btn btn-ghost btn-xs font-mono"
                style="margin-top: 0.35rem; width: 100%;"
                [disabled]="submitting()"
                (click)="onRequestPasswordReset()"
              >
                Forgot password? Send reset link
              </button>
            }
          </div>
        </form>

        <!-- Footer / Data Claim Note -->
        <div class="auth-footer font-mono">
          <p class="auth-note">
            <i class="fi fi-rr-lock text-amber"></i>
            Isolated workspace security policies ensure only authenticated project members can access workspace data.
          </p>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .auth-modal-card {
      max-width: 440px;
    }
    .oauth-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.45rem;
      margin-bottom: 0.9rem;
    }
    .oauth-btn-gh {
      border-color: rgba(6, 182, 212, 0.4);
      background: rgba(6, 182, 212, 0.08);
    }
    .header-title-box {
      display: flex;
      align-items: center;
      gap: 0.55rem;
    }
    .header-title-box h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
    }
    .auth-tabs {
      display: flex;
      gap: 0.25rem;
      background: var(--bg-surface-subtle);
      padding: 0.25rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      margin-bottom: 1.15rem;
    }
    .tab-btn {
      flex: 1;
      padding: 0.45rem 0.5rem;
      background: transparent;
      border: none;
      color: var(--text-muted);
      font-size: 0.775rem;
      font-weight: 600;
      border-radius: var(--radius-xs);
      cursor: pointer;
      transition: var(--transition-fast);
    }
    .tab-btn.active {
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    .auth-alert {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 0.85rem;
      border-radius: var(--radius-xs);
      font-size: 0.775rem;
      margin-bottom: 1rem;
    }
    .error-alert {
      background: rgba(244, 63, 94, 0.12);
      border: 1px solid rgba(244, 63, 94, 0.3);
      color: #fb7185;
    }
    .success-alert {
      background: rgba(34, 197, 94, 0.12);
      border: 1px solid rgba(34, 197, 94, 0.3);
      color: #4ade80;
    }
    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .form-label {
      font-size: 0.675rem;
      font-weight: 700;
      color: var(--text-muted);
      letter-spacing: 0.05em;
    }
    .input-with-icon {
      position: relative;
      display: flex;
      align-items: center;
    }
    .input-icon {
      position: absolute;
      left: 0.65rem;
      color: var(--text-subtle);
      font-size: 0.85rem;
    }
    .form-input {
      padding-left: 2.2rem;
      padding-right: 2.2rem;
    }
    .toggle-pwd-btn {
      position: absolute;
      right: 0.35rem;
      color: var(--text-subtle);
    }
    .btn-block {
      width: 100%;
      padding: 0.6rem 1rem;
      font-size: 0.85rem;
      margin-top: 0.25rem;
    }
    .auth-footer {
      margin-top: 1.25rem;
      padding-top: 0.85rem;
      border-top: 1px solid var(--border-subtle);
      text-align: center;
    }
    .auth-note {
      margin: 0;
      font-size: 0.7rem;
      color: var(--text-subtle);
      line-height: 1.4;
    }
    .spinner-icon {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  `]
})
export class AuthModalComponent implements OnInit, OnDestroy {
  @Output() close = new EventEmitter<void>();

  private readonly modalId = 'auth-modal-' + Math.random().toString(36).substring(2, 9);

  get modalZIndex(): number {
    return getModalZIndex(this.modalId);
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && isTopModal(this.modalId)) {
      e.preventDefault();
      this.closeModal();
      return;
    }

    if (e.key === 'Tab' && isTopModal(this.modalId)) {
      this.trapFocus(e);
    }
  }

  private trapFocus(e: KeyboardEvent) {
    const container = this.elementRef?.nativeElement;
    if (!container) return;

    const focusables = (Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ) as HTMLElement[]).filter(el => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement);

    if (focusables.length === 0) return;

    const firstEl = focusables[0];
    const lastEl = focusables[focusables.length - 1];
    const activeEl = document.activeElement;

    if (e.shiftKey) {
      if (activeEl === firstEl || !container.contains(activeEl)) {
        e.preventDefault();
        lastEl.focus();
      }
    } else {
      if (activeEl === lastEl || !container.contains(activeEl)) {
        e.preventDefault();
        firstEl.focus();
      }
    }
  }

  mode = signal<'login' | 'signup'>('login');
  email = '';
  password = '';
  showPassword = signal<boolean>(false);
  submitting = signal<boolean>(false);
  errorMessage = signal<string>('');
  successMessage = signal<string>('');
  private pwdVisibilityTimer: any = null;

  constructor(
    public authService: AuthService,
    private elementRef: ElementRef
  ) {}

  ngOnInit(): void {
    registerModal(this.modalId);
  }

  togglePasswordVisibility(): void {
    const nextState = !this.showPassword();
    if (this.pwdVisibilityTimer) {
      clearTimeout(this.pwdVisibilityTimer);
      this.pwdVisibilityTimer = null;
    }

    this.showPassword.set(nextState);

    if (nextState) {
      // Auto-hide visible password after 5 seconds to mitigate shoulder-surfing risk
      this.pwdVisibilityTimer = setTimeout(() => {
        this.showPassword.set(false);
        this.pwdVisibilityTimer = null;
      }, 5000);
    }
  }

  ngOnDestroy(): void {
    unregisterModal(this.modalId);
    if (this.pwdVisibilityTimer) {
      clearTimeout(this.pwdVisibilityTimer);
      this.pwdVisibilityTimer = null;
    }
  }

  setMode(m: 'login' | 'signup') {
    this.mode.set(m);
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  async onOAuthSignIn(provider: OAuthProvider) {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      const { error } = await this.authService.signInWithOAuth(provider);
      if (error) {
        this.errorMessage.set(formatAuthError(error));
      } else {
        this.successMessage.set(`Redirecting to ${provider === 'azure' ? 'Microsoft' : provider}...`);
      }
    } catch (e: any) {
      this.errorMessage.set(formatAuthError(e));
    } finally {
      this.submitting.set(false);
    }
  }

  async onRequestPasswordReset() {
    if (this.submitting()) return;
    if (!this.email) {
      this.errorMessage.set('Enter your email address above first to receive a password reset link.');
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      const { error } = await this.authService.requestPasswordReset(this.email);
      if (error) {
        this.errorMessage.set(formatAuthError(error));
      } else {
        this.successMessage.set('Password reset email sent! Check your inbox.');
      }
    } catch (e: any) {
      this.errorMessage.set(formatAuthError(e));
    } finally {
      this.submitting.set(false);
    }
  }

  async onSendMagicLink() {
    if (this.submitting()) return;
    if (!this.email) {
      this.errorMessage.set('Please enter your email address to receive a magic link.');
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const { error } = await this.authService.signInWithMagicLink(this.email);
      if (error) {
        this.errorMessage.set(formatAuthError(error));
      } else {
        this.successMessage.set('Magic link sent successfully! Check your email inbox.');
      }
    } catch (e: any) {
      this.errorMessage.set(formatAuthError(e));
    } finally {
      this.submitting.set(false);
    }
  }

  closeModal() {
    this.authService.closeAuthModal();
    this.close.emit();
  }

  async onSubmit() {
    if (this.submitting()) return;
    if (!this.email || !this.password) return;

    if (this.mode() === 'signup' && this.password.length < 6) {
      this.errorMessage.set('Password must be at least 6 characters long.');
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      if (this.mode() === 'login') {
        const { error } = await this.authService.signInWithEmailPassword(this.email, this.password);
        if (error) {
          this.errorMessage.set(formatAuthError(error));
        } else {
          this.successMessage.set('Signed in successfully!');
          setTimeout(() => this.closeModal(), 600);
        }
      } else {
        const { data, error } = await this.authService.signUpWithEmailPassword(this.email, this.password);
        if (error) {
          this.errorMessage.set(formatAuthError(error));
        } else if (data?.user && !data?.session) {
          this.successMessage.set('Account created! Please check your email to confirm registration.');
        } else {
          this.successMessage.set('Account created and signed in successfully!');
          setTimeout(() => this.closeModal(), 800);
        }
      }
    } catch (e: any) {
      this.errorMessage.set(formatAuthError(e));
    } finally {
      this.submitting.set(false);
    }
  }
}
