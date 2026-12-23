import { Component, signal, Input, Output, EventEmitter, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService, OAuthProvider } from '../../core/services/auth/auth.service';
import { WorkspaceService } from '../../core/services/ui/workspace.service';
import { ThemeService } from '../../core/services/ui/theme.service';
import { BiloLogoComponent } from '../../shared/components/ui/bilo-logo';
import { formatAuthError } from '../../core/utils/security/auth-error.util';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [CommonModule, FormsModule, BiloLogoComponent],
  template: `
    <div class="auth-page-container">
      <!-- Theme Switcher Top Header Bar -->
      <header class="auth-page-header">
        <app-bilo-logo size="md" [showText]="true"></app-bilo-logo>
        <div class="auth-header-actions">
          <button
            type="button"
            class="btn btn-ghost btn-sm font-mono"
            (click)="backToLanding.emit()"
            title="Back to Landing Page"
          >
            <i class="fi fi-rr-arrow-left"></i> Home
          </button>

          <button
            class="btn btn-ghost btn-sm theme-toggle-btn"
            (click)="themeService.toggleTheme()"
            [title]="themeService.isDarkMode() ? 'Switch to Light Theme' : 'Switch to Dark Theme'"
          >
            <i [class]="themeService.isDarkMode() ? 'fi fi-rr-sun' : 'fi fi-rr-moon-stars'"></i>
            <span class="font-mono text-xs">{{ themeService.isDarkMode() ? 'Light Mode' : 'Dark Mode' }}</span>
          </button>
        </div>
      </header>

      <!-- Main Split Auth Box -->
      <main class="auth-card-wrapper">
        <div class="auth-card paper-panel">
          <!-- Left Feature Showcase Banner (Desktop) -->
          <div class="auth-hero-banner font-mono">
            <div class="hero-content">
              <span class="hero-badge"><i class="fi fi-rr-shield-check"></i> CLOUD SECURE WORKSPACE</span>
              <h1 class="hero-title">Developer Project & Kanban Hub</h1>
              <p class="hero-desc">
                Minimalist developer workspace with Kanban, sprints, roadmaps, real-time cloud collaboration, and server-side RBAC security.
              </p>

              <div class="hero-features font-mono">
                <div class="feature-item">
                  <i class="fi fi-rr-check-circle text-emerald"></i>
                  <span>User-based data isolation & project ownership</span>
                </div>
                <div class="feature-item">
                  <i class="fi fi-rr-check-circle text-cyan"></i>
                  <span>Today focus metrics & interactive Kanban board</span>
                </div>
                <div class="feature-item">
                  <i class="fi fi-rr-check-circle text-amber"></i>
                  <span>Secure Multi-Tenant Auth & Isolated Workspace Data</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Interactive Form Box -->
          <div class="auth-form-box">
            <!-- Mode Switcher Tabs -->
            <div class="auth-mode-tabs font-mono">
              <button
                class="mode-tab-btn"
                [class.active]="mode() === 'login'"
                (click)="setMode('login')"
              >
                <i class="fi fi-rr-sign-in-alt"></i> Sign In
              </button>
              <button
                class="mode-tab-btn"
                [class.active]="mode() === 'signup'"
                (click)="setMode('signup')"
              >
                <i class="fi fi-rr-user-add"></i> Create Account
              </button>
            </div>

            <!-- Header Info -->
            <div class="form-header">
              <h2>
                @switch (mode()) {
                  @case ('signup') { Get Started with bilo }
                  @case ('reset') { Reset Your Password }
                  @default { Welcome Back }
                }
              </h2>
              <p class="form-subtext font-mono">
                @switch (mode()) {
                  @case ('signup') { Create an account to start managing projects with security }
                  @case ('reset') { Enter your email address to receive a password reset link }
                  @default { Sign in to access your projects and Today dashboard }
                }
              </p>
            </div>

            <!-- OAuth Provider Buttons (GitHub, Google, Microsoft) -->
            @if (mode() !== 'reset') {
              <div class="oauth-section font-mono">
                <button
                  type="button"
                  class="btn btn-oauth btn-oauth-github"
                  [disabled]="submitting() || !authService.isSupabaseConfigured"
                  (click)="onOAuthSignIn('github')"
                >
                  <i class="fi fi-brands-github"></i>
                  <span>Continue with GitHub</span>
                </button>
                <div class="oauth-row-split">
                  <button
                    type="button"
                    class="btn btn-oauth"
                    [disabled]="submitting() || !authService.isSupabaseConfigured"
                    (click)="onOAuthSignIn('google')"
                  >
                    <i class="fi fi-brands-google"></i>
                    <span>Google</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-oauth"
                    [disabled]="submitting() || !authService.isSupabaseConfigured"
                    (click)="onOAuthSignIn('azure')"
                  >
                    <i class="fi fi-brands-microsoft"></i>
                    <span>Microsoft</span>
                  </button>
                </div>
                <div class="oauth-divider"><span>OR WITH EMAIL</span></div>
              </div>
            }

            <!-- Error / Success Alerts -->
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

            <!-- Form -->
            <form (ngSubmit)="onSubmit()" class="auth-main-form font-mono">
              <div class="form-group">
                <label class="form-label">EMAIL ADDRESS</label>
                <div class="input-field-wrapper">
                  <i class="fi fi-rr-envelope field-icon"></i>
                  <input
                    type="email"
                    class="form-input"
                    placeholder="developer@example.com"
                    [(ngModel)]="email"
                    name="email"
                    required
                    autocomplete="email"
                    [disabled]="submitting()"
                  />
                </div>
              </div>

              @if (mode() !== 'reset') {
              <div class="form-group">
                <div class="label-row">
                  <label class="form-label">PASSWORD</label>
                  @if (mode() === 'login') {
                    <button type="button" class="link-btn font-mono" (click)="setMode('reset')">
                      Forgot password?
                    </button>
                  }
                </div>
                <div class="input-field-wrapper">
                  <i class="fi fi-rr-lock field-icon"></i>
                  <input
                    [type]="showPassword() ? 'text' : 'password'"
                    class="form-input"
                    placeholder="••••••••••••"
                    [(ngModel)]="password"
                    name="password"
                    required
                    autocomplete="current-password"
                    [disabled]="submitting()"
                  />
                  <button
                    type="button"
                    class="pwd-toggle-btn btn btn-ghost btn-xs"
                    (click)="togglePasswordVisibility()"
                    title="Toggle password visibility"
                    aria-label="Toggle password visibility"
                    [attr.aria-pressed]="showPassword()"
                    [disabled]="submitting()"
                  >
                    <i [class]="showPassword() ? 'fi fi-rr-eye-crossed' : 'fi fi-rr-eye'"></i>
                  </button>
                </div>
                @if (mode() === 'signup') {
                  <div class="password-requirements font-mono">
                    <div class="req-item" [class.valid]="password.length >= 6">
                      <i [class]="password.length >= 6 ? 'fi fi-rr-check-circle text-emerald' : 'fi fi-rr-info text-amber'"></i>
                      <span>Password requirement: At least 6 characters</span>
                    </div>
                    @if (password.length > 0) {
                      <div class="strength-meter">
                        <div class="meter-bar">
                          <div class="meter-fill" [style.width]="passwordStrengthWidth()" [class]="passwordStrengthClass()"></div>
                        </div>
                        <span class="strength-text" [class]="passwordStrengthClass()">
                          {{ passwordStrengthLabel() }}
                        </span>
                      </div>
                    }
                  </div>
                }
              </div>
              }

              @if (mode() === 'signup') {
                <div class="form-group">
                  <label class="form-label">CONFIRM PASSWORD</label>
                  <div class="input-field-wrapper">
                    <i class="fi fi-rr-shield-check field-icon"></i>
                    <input
                      [type]="showPassword() ? 'text' : 'password'"
                      class="form-input"
                      placeholder="••••••••••••"
                      [(ngModel)]="confirmPassword"
                      name="confirmPassword"
                      required
                      autocomplete="new-password"
                      [disabled]="submitting()"
                    />
                  </div>
                </div>
              }

              <button
                type="submit"
                class="btn btn-primary btn-submit font-mono"
                [disabled]="submitting() || !email || (mode() !== 'reset' && !password) || (mode() === 'signup' && (!confirmPassword || password !== confirmPassword || password.length < 6))"
              >
                @if (submitting()) {
                  <i class="fi fi-rr-spinner spinner-icon"></i> Processing...
                } @else if (mode() === 'reset') {
                  <i class="fi fi-rr-envelope"></i> Send Password Reset Link
                } @else {
                  <i [class]="mode() === 'login' ? 'fi fi-rr-sign-in-alt' : 'fi fi-rr-user-add'"></i>
                  {{ mode() === 'login' ? 'Sign In & Enter Workspace' : 'Create Account & Enter' }}
                }
              </button>
            </form>

            <!-- Bottom Toggle Switch -->
            <div class="auth-switch-footer font-mono">
              @if (mode() === 'login') {
                <span>Don't have an account? <a (click)="setMode('signup')">Create one now</a></span>
              } @else if (mode() === 'reset') {
                <span>Remembered your password? <a (click)="setMode('login')">Back to Sign In</a></span>
              } @else {
                <span>Already have an account? <a (click)="setMode('login')">Sign in instead</a></span>
              }
            </div>
          </div>
        </div>
      </main>

      <footer class="auth-page-footer font-mono">
        <span>bilo Developer Workspace • High Performance Local & Cloud Sync</span>
      </footer>
    </div>
  `,
  styles: [`
    .auth-page-container {
      min-height: 100vh;
      width: 100%;
      display: flex;
      flex-direction: column;
      background-color: var(--bg-canvas);
      color: var(--text-main);
    }

    .oauth-section {
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
      margin-bottom: 1rem;
    }

    .oauth-row-split {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.55rem;
    }

    .btn-oauth {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      padding: 0.55rem 0.85rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      background: var(--bg-surface-subtle);
      color: var(--text-main);
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      transition: var(--transition-fast);
    }

    .btn-oauth:hover:not(:disabled) {
      border-color: var(--accent-cyan, #06b6d4);
      background: var(--bg-surface);
    }

    .btn-oauth-github {
      background: rgba(6, 182, 212, 0.1);
      border-color: rgba(6, 182, 212, 0.35);
    }

    .oauth-divider {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin: 0.35rem 0 0.1rem;
      font-size: 0.65rem;
      color: var(--text-muted);
    }

    .oauth-divider::before,
    .oauth-divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--border-subtle);
    }

    .label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .link-btn {
      background: none;
      border: none;
      padding: 0;
      font-size: 0.7rem;
      color: var(--accent-cyan, #06b6d4);
      cursor: pointer;
      text-decoration: underline;
    }

    .auth-page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem 1.5rem;
      border-bottom: 1px solid var(--border-subtle);
      background: var(--bg-surface);
    }
    .auth-header-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .auth-card-wrapper {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2rem 1rem;
    }

    .auth-card {
      width: 100%;
      max-width: 920px;
      display: flex;
      border-radius: var(--radius-sm);
      overflow: hidden;
      box-shadow: var(--shadow-modal);
      background: var(--bg-surface);
      border: 1px solid var(--border-medium);
    }

    /* Left Hero Showcase Banner */
    .auth-hero-banner {
      flex: 1;
      background: var(--bg-surface-subtle);
      border-right: 1px solid var(--border-subtle);
      padding: 2.5rem 2rem;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }

    .hero-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.65rem;
      font-weight: 700;
      padding: 0.2rem 0.55rem;
      background: rgba(6, 182, 212, 0.12);
      border: 1px solid rgba(6, 182, 212, 0.3);
      color: var(--accent-cyan);
      border-radius: var(--radius-xs);
      letter-spacing: 0.05em;
      margin-bottom: 1rem;
      align-self: flex-start;
    }

    .hero-title {
      font-size: 1.6rem;
      font-weight: 800;
      margin: 0 0 0.75rem 0;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: var(--text-main);
    }

    .hero-desc {
      font-size: 0.8rem;
      color: var(--text-muted);
      line-height: 1.5;
      margin: 0 0 1.75rem 0;
    }

    .hero-features {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }

    .feature-item {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.775rem;
      color: var(--text-main);
    }

    /* Right Form Box */
    .auth-form-box {
      flex: 1.1;
      padding: 2.5rem 2.25rem;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }

    .auth-mode-tabs {
      display: flex;
      gap: 0.35rem;
      background: var(--bg-surface-subtle);
      padding: 0.3rem;
      border-radius: var(--radius-xs);
      border: 1px solid var(--border-subtle);
      margin-bottom: 1.5rem;
    }

    .mode-tab-btn {
      flex: 1;
      padding: 0.5rem;
      background: transparent;
      border: none;
      color: var(--text-muted);
      font-size: 0.775rem;
      font-weight: 600;
      border-radius: var(--radius-xs);
      cursor: pointer;
      transition: var(--transition-fast);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
    }

    .mode-tab-btn.active {
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
    }

    .form-header h2 {
      margin: 0 0 0.35rem 0;
      font-size: 1.25rem;
      font-weight: 700;

    }

    .form-subtext {
      margin: 0 0 1.25rem 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }

    .auth-alert {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.65rem 0.85rem;
      border-radius: var(--radius-xs);
      font-size: 0.775rem;
      margin-bottom: 1.15rem;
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

    .auth-main-form {
      display: flex;
      flex-direction: column;
      gap: 1.1rem;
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

    .input-field-wrapper {
      position: relative;
      display: flex;
      align-items: center;
    }

    .field-icon {
      position: absolute;
      left: 0.75rem;
      color: var(--text-subtle);
      font-size: 0.9rem;
    }

    .form-input {
      padding-left: 2.35rem;
      padding-right: 2.35rem;
      height: 38px;
    }

    .pwd-toggle-btn {
      position: absolute;
      right: 0.4rem;
      color: var(--text-subtle);
    }

    .password-requirements {
      margin-top: 0.35rem;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      font-size: 0.7rem;
    }
    .req-item {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      color: var(--text-muted);
    }
    .req-item.valid {
      color: var(--text-main);
    }
    .strength-meter {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.15rem;
    }
    .meter-bar {
      flex: 1;
      height: 4px;
      background: var(--bg-surface-subtle);
      border-radius: 2px;
      overflow: hidden;
      border: 1px solid var(--border-subtle);
    }
    .meter-fill {
      height: 100%;
      transition: width 0.25s ease;
    }
    .meter-fill.text-rose {
      background: #fb7185;
    }
    .meter-fill.text-cyan {
      background: var(--accent-cyan);
    }
    .meter-fill.text-emerald {
      background: #4ade80;
    }
    .strength-text {
      font-size: 0.675rem;
      font-weight: 600;
    }

    .btn-submit {
      width: 100%;
      height: 40px;
      font-size: 0.85rem;
      margin-top: 0.4rem;
    }

    .auth-switch-footer {
      margin-top: 1.25rem;
      text-align: center;
      font-size: 0.75rem;
      color: var(--text-muted);
    }

    .auth-switch-footer a {
      color: var(--accent-cyan);
      cursor: pointer;
      text-decoration: underline;
      font-weight: 600;
    }

    .auth-page-footer {
      padding: 0.85rem;
      text-align: center;
      border-top: 1px solid var(--border-subtle);
      font-size: 0.7rem;
      color: var(--text-subtle);
      background: var(--bg-surface);
    }

    .spinner-icon {
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @media (max-width: 768px) {
      .auth-hero-banner {
        display: none;
      }
      .auth-card {
        max-width: 440px;
      }
    }
  `]
})
export class AuthPageComponent implements OnDestroy {
  @Input() initialMode: 'login' | 'signup' = 'login';
  @Output() authenticated = new EventEmitter<void>();
  @Output() backToLanding = new EventEmitter<void>();

  mode = signal<'login' | 'signup' | 'reset'>(this.initialMode);
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = signal<boolean>(false);
  submitting = signal<boolean>(false);
  errorMessage = signal<string>('');
  successMessage = signal<string>('');
  private pwdVisibilityTimer: any = null;

  constructor(
    public authService: AuthService,
    public workspaceService: WorkspaceService,
    public themeService: ThemeService
  ) {}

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
    if (this.pwdVisibilityTimer) {
      clearTimeout(this.pwdVisibilityTimer);
      this.pwdVisibilityTimer = null;
    }
  }

  passwordStrengthWidth(): string {
    if (!this.password) return '0%';
    if (this.password.length < 6) return '33%';
    if (this.password.length >= 10 && /[A-Z]/.test(this.password) && /[0-9!@#$%^&*]/.test(this.password)) return '100%';
    return '66%';
  }

  passwordStrengthClass(): string {
    if (!this.password || this.password.length < 6) return 'text-rose';
    if (this.password.length >= 10 && /[A-Z]/.test(this.password) && /[0-9!@#$%^&*]/.test(this.password)) return 'text-emerald';
    return 'text-cyan';
  }

  passwordStrengthLabel(): string {
    if (!this.password || this.password.length < 6) return 'Too short (min 6 chars)';
    if (this.password.length >= 10 && /[A-Z]/.test(this.password) && /[0-9!@#$%^&*]/.test(this.password)) return 'Strong';
    return 'Good';
  }

  setMode(m: 'login' | 'signup' | 'reset') {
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
        const label = provider === 'azure' ? 'Microsoft' : provider === 'github' ? 'GitHub' : 'Google';
        this.successMessage.set(`Redirecting to ${label} sign-in...`);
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

  async onSubmit() {
    if (this.submitting()) return;
    if (!this.email) return;

    if (this.mode() === 'reset') {
      this.submitting.set(true);
      this.errorMessage.set('');
      this.successMessage.set('');
      try {
        const { error } = await this.authService.requestPasswordReset(this.email);
        if (error) {
          this.errorMessage.set(formatAuthError(error));
        } else {
          this.successMessage.set('Password reset email sent! Check your inbox for the recovery link.');
        }
      } catch (e: any) {
        this.errorMessage.set(formatAuthError(e));
      } finally {
        this.submitting.set(false);
      }
      return;
    }

    if (!this.password) return;

    if (this.mode() === 'signup') {
      if (this.password.length < 6) {
        this.errorMessage.set('Password must be at least 6 characters long.');
        return;
      }
      if (this.password !== this.confirmPassword) {
        this.errorMessage.set('Passwords do not match. Please re-enter.');
        return;
      }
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
          this.successMessage.set('Authenticated! Redirecting to Today Dashboard...');
          this.workspaceService.setWorkspace('01 TODAY');
          this.authenticated.emit();
        }
      } else {
        const { data, error } = await this.authService.signUpWithEmailPassword(this.email, this.password);
        if (error) {
          this.errorMessage.set(formatAuthError(error));
        } else if (data?.user && !data?.session) {
          this.successMessage.set('Account created! Please check your email to confirm registration.');
        } else {
          this.successMessage.set('Account created successfully! Redirecting to Today Dashboard...');
          this.workspaceService.setWorkspace('01 TODAY');
          this.authenticated.emit();
        }
      }
    } catch (e: any) {
      this.errorMessage.set(formatAuthError(e));
    } finally {
      this.submitting.set(false);
    }
  }
}
