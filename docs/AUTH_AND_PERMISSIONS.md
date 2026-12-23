# Bilo — Authentication & Permissions (RBAC)

## 1. Authentication Capabilities (`AuthService`)

Bilo uses **Supabase Auth** with multi-provider sign-in, security hardening, and full self-service account controls under **06 SETTINGS → Account & Security**:

- **Email & Password** with rate limiting (`globalAuthRateLimiter`) and password strength checks.
- **Magic Link** passwordless email OTP sign-in.
- **OAuth 2.0 Providers**:
  - **GitHub** (`github` — primary developer flow)
  - **Google** (`google`)
  - **Microsoft** (`azure` with `email profile openid` scopes)
- **Password Reset & Recovery**: `requestPasswordReset(email)` + `PASSWORD_RECOVERY` listener + `updatePassword(newPassword)`.
- **Email Verification**: Reactive `isEmailVerified` status badge + `resendVerificationEmail()`.
- **MFA / 2FA (TOTP)**: `enrollTotpMfa()` (QR code & Base32 secret), `verifyTotpMfa(factorId, code)`, `listMfaFactors()`, and `unenrollMfaFactor(factorId)`.
- **Session Management & Revocation**: Active device/provider/expiry summary, `revokeOtherSessions()` (`scope: 'others'`), and `revokeAllSessions()` (`scope: 'global'` with cross-tab `BroadcastChannel` sync).
- **Account Deletion**: `delete_current_user_account()` PostgreSQL `SECURITY DEFINER` RPC erasing owned projects, memberships, profile, and `auth.users` row.

```mermaid
sequenceDiagram
    participant User
    participant UI as Auth Page / Settings
    participant Auth as AuthService
    participant SB as Supabase Auth / DB

    User->>UI: Click "Continue with GitHub" or Email Login
    UI->>Auth: signInWithOAuth('github') / signInWithEmailPassword()
    Auth->>SB: Authenticate & establish JWT session
    SB-->>Auth: Session + User + Role claims
    Auth->>UI: Bootstrap user_profiles & project roles
    opt TOTP MFA Enrollment
        User->>UI: Enable 2FA Authenticator
        UI->>Auth: enrollTotpMfa() -> QR + Secret
        User->>UI: Enter 6-digit TOTP code
        UI->>Auth: verifyTotpMfa(factorId, code)
    end
```

---

## 2. Role-Based Permission Matrix (RBAC)

Defined in [`src/app/core/utils/permissions.util.ts`](../src/app/core/utils/permissions.util.ts) and enforced **server-side** in [`supabase/migrations/20261223000014_rbac_permissions.sql`](../supabase/migrations/20261223000014_rbac_permissions.sql).

| Action | Permission Key | Owner | Admin | Member | Viewer |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **View project** | `view_project` | ✓ | ✓ | ✓ | ✓ |
| **Create task** | `create_task` | ✓ | ✓ | ✓ | — |
| **Delete task** | `delete_task` | ✓ | ✓ | — | — |
| **Manage workflow** | `manage_workflow` | ✓ | ✓ | — | — |
| **Manage members** | `manage_members` | ✓ | ✓ | — | — |
| **Delete project** | `delete_project` | ✓ | — | — | — |
| **Transfer ownership** | `transfer_ownership` | ✓ | — | — | — |

### Server-Side Enforcement Mechanisms
1. **`public.get_project_role(p_id, u_id)`** & **`public.has_project_permission(p_id, u_id, perm)`**: `SECURITY DEFINER` PostgreSQL functions evaluated inside every RLS policy on `projects`, `project_members`, `workflows`, `tasks`, `task_comments`, `project_api_keys`, `project_webhooks`, and `project_automations`.
2. **`trg_enforce_project_owner_transfer`**: `BEFORE UPDATE` trigger on `projects` blocking any non-owner from modifying `projects.user_id`.
3. **`trg_enforce_task_soft_delete_permission`**: `BEFORE UPDATE` trigger on `tasks` blocking Members and Viewers from setting or clearing `deleted_at` (Trash/Restore).
4. **`public.transfer_project_ownership(p_project_id, p_new_owner_id)`**: Atomic RPC that verifies owner status, updates `projects.user_id`, demotes the previous owner to `admin`, and promotes the recipient to `owner`.
