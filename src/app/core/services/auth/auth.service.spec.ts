import { describe, it, expect, vi } from 'vitest';
import { AuthService } from './auth.service';
import { ProjectService } from '../project/project.service';
import { TaskService } from '../project/task.service';
import { WorkflowService } from '../project/workflow.service';

describe('AuthService initAuth resilience', () => {
  it('should set authLoading to false even if getSession throws an error', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockRejectedValue(new Error('Network request failed')),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };

    const mockInjector: any = {
      get: vi.fn().mockReturnValue(null)
    };

    const authService = new AuthService(mockSupabaseService, mockInjector);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(authService.authLoading()).toBe(false);
  });

  it('should set authLoading to false via 10-second timeout guard if initAuth hangs', async () => {
    vi.useFakeTimers();
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockImplementation(() => new Promise(() => {})),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };

    const mockInjector: any = {
      get: vi.fn().mockReturnValue(null)
    };

    const authService = new AuthService(mockSupabaseService, mockInjector);
    expect(authService.authLoading()).toBe(true);

    vi.advanceTimersByTime(10000);
    expect(authService.authLoading()).toBe(false);
    vi.useRealTimers();
  });

  it('should unsubscribe onAuthStateChange subscription on ngOnDestroy', async () => {
    const unsubscribeSpy = vi.fn();
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: unsubscribeSpy } } })
        }
      }
    };

    const mockInjector: any = {
      get: vi.fn().mockReturnValue(null)
    };

    const authService = new AuthService(mockSupabaseService, mockInjector);
    await new Promise(resolve => setTimeout(resolve, 50));

    authService.ngOnDestroy();
    expect(unsubscribeSpy).toHaveBeenCalled();
  });
});

describe('AuthService signUpWithEmailPassword validation', () => {
  it('should reject invalid email address format without calling Supabase', async () => {
    const signUpSpy = vi.fn();
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signUp: signUpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signUpWithEmailPassword('not-an-email', 'securePassword123');

    expect(signUpSpy).not.toHaveBeenCalled();
    expect(res.error).toBeDefined();
    expect(res.error?.message).toContain('Invalid email address format');
  });

  it('should reject passwords shorter than 6 characters without calling Supabase', async () => {
    const signUpSpy = vi.fn();
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signUp: signUpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signUpWithEmailPassword('user@example.com', '12345');

    expect(signUpSpy).not.toHaveBeenCalled();
    expect(res.error).toBeDefined();
    expect(res.error?.message).toContain('Password must be at least 6 characters long');
  });

  it('should proceed to Supabase signUp when email format and password length are valid', async () => {
    const signUpSpy = vi.fn().mockResolvedValue({ data: { user: { id: '123' }, session: null }, error: null });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signUp: signUpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signUpWithEmailPassword(' user@example.com ', 'validPassword123');

    expect(signUpSpy).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'validPassword123'
    });
    expect(res.error).toBeNull();
    expect(res.data.user).toEqual({ id: '123' });
  });

  it('should block signInWithEmailPassword after 5 failed login attempts', async () => {
    const signInSpy = vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: { message: 'Invalid credentials' } });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signInWithPassword: signInSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const email = 'ratelimit@example.com';
    for (let i = 0; i < 5; i++) {
      await authService.signInWithEmailPassword(email, 'wrongpass');
    }

    // 6th attempt should be blocked on client side
    signInSpy.mockClear();
    const res = await authService.signInWithEmailPassword(email, 'wrongpass');

    expect(signInSpy).not.toHaveBeenCalled();
    expect(res.error?.message).toContain('Too many failed login attempts');
  });
});

describe('AuthService signInWithMagicLink validation and error handling', () => {
  it('should reject invalid email format without calling signInWithOtp', async () => {
    const signInWithOtpSpy = vi.fn();
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signInWithOtp: signInWithOtpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signInWithMagicLink('invalid-email');

    expect(signInWithOtpSpy).not.toHaveBeenCalled();
    expect(res.error).toBeDefined();
    expect(res.error?.message).toContain('Invalid email address format');
  });

  it('should return error if Supabase signInWithOtp fails', async () => {
    const signInWithOtpSpy = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Email rate limit exceeded' }
    });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signInWithOtp: signInWithOtpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signInWithMagicLink('user@example.com');

    expect(signInWithOtpSpy).toHaveBeenCalledWith({ email: 'user@example.com' });
    expect(res.error).toBeDefined();
    expect(res.error?.message).toBe('Email rate limit exceeded');
  });

  it('should catch thrown exceptions and return structured error response', async () => {
    const signInWithOtpSpy = vi.fn().mockRejectedValue(new Error('Network error sending magic link'));
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signInWithOtp: signInWithOtpSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);

    const res = await authService.signInWithMagicLink('user@example.com');

    expect(res.error).toBeDefined();
    expect(res.error?.message).toBe('Network error sending magic link');
  });
});

describe('AuthService updateProfile display_name validation', () => {
  it('should throw an error if display_name is empty or whitespace only', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    await expect(authService.updateProfile({ display_name: '   ' })).rejects.toThrow('Display name cannot be empty');
  });

  it('should throw an error if display_name is less than 2 characters', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    await expect(authService.updateProfile({ display_name: 'a' })).rejects.toThrow('Display name must be at least 2 characters long');
  });

  it('should throw an error if display_name exceeds 20 characters', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    const longName = 'a'.repeat(21);
    await expect(authService.updateProfile({ display_name: longName })).rejects.toThrow('Display name must not exceed 20 characters');
  });

  it('should successfully update profile when display_name is valid (2-20 chars)', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const updateUserSpy = vi.fn().mockResolvedValue({ error: null });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        from: vi.fn().mockReturnValue({ upsert: upsertSpy }),
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          updateUser: updateUserSpy
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    await authService.updateProfile({ display_name: ' Valid User Name ' });

    expect(authService.userProfile()?.display_name).toBe('Valid User Name');
    expect(upsertSpy).toHaveBeenCalledWith(expect.objectContaining({ display_name: 'Valid User Name' }));
  });

  it('should process rapid concurrent updateProfile calls sequentially without losing partial updates', async () => {
    const upsertSpy = vi.fn().mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ error: null }), 20)));
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        from: vi.fn().mockReturnValue({ upsert: upsertSpy }),
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          updateUser: vi.fn().mockResolvedValue({ error: null })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    // Rapid concurrent calls: Call 1 sets avatar, Call 2 sets display_name
    const p1 = authService.updateProfile({ avatar_url: 'https://example.com/avatar.jpg' });
    const p2 = authService.updateProfile({ display_name: 'Concurrent User' });

    await Promise.all([p1, p2]);

    const finalProfile = authService.userProfile();
    expect(finalProfile?.avatar_url).toBe('https://example.com/avatar.jpg');
    expect(finalProfile?.display_name).toBe('Concurrent User');
  });
});

describe('AuthService updateProfile avatar_url validation', () => {
  it('should throw an error if avatar_url starts with javascript:', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    await expect(authService.updateProfile({ avatar_url: 'javascript:alert(1)' })).rejects.toThrow('Invalid avatar URL');
  });

  it('should throw an error if avatar_url is data:text/html', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    await expect(authService.updateProfile({ avatar_url: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' })).rejects.toThrow('Invalid avatar URL');
  });

  it('should accept valid http, https, blob, or image data URI for avatar_url', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        from: vi.fn().mockReturnValue({ upsert: upsertSpy }),
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          updateUser: vi.fn().mockResolvedValue({ error: null })
        }
      }
    };
    const mockInjector: any = { get: vi.fn().mockReturnValue(null) };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-1', email: 'test@example.com' } as any);

    const validDataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await authService.updateProfile({ avatar_url: validDataUri });

    expect(authService.userProfile()?.avatar_url).toBe(validDataUri);
  });
});

describe('AuthService claimUnassignedData RPC and fallback migration', () => {
  it('should use RPC migration when server-side RPC function is present', async () => {
    const rpcSpy = vi.fn().mockResolvedValue({ data: true, error: null });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        rpc: rpcSpy,
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = {
      get: vi.fn().mockReturnValue({
        loadFromSupabase: vi.fn().mockResolvedValue(true),
        loadTasksFromSupabase: vi.fn().mockResolvedValue(true),
        loadAllWorkflows: vi.fn().mockResolvedValue(true)
      })
    };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-777', email: 'owner@example.com' } as any);

    const res = await authService.claimUnassignedData();

    expect(rpcSpy).toHaveBeenCalledWith('migrate_unassigned_data_to_user', { target_user_id: 'user-777' });
    expect(res.success).toBe(true);
    expect(res.method).toBe('rpc');
  });

  it('should execute client-side fallback migration when RPC function is missing or fails', async () => {
    const rpcSpy = vi.fn().mockResolvedValue({ data: null, error: { message: 'function migrate_unassigned_data_to_user() does not exist' } });
    const updateSpy = vi.fn().mockReturnValue({ is: vi.fn().mockResolvedValue({ error: null }) });
    const fromSpy = vi.fn().mockReturnValue({ update: updateSpy });

    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        rpc: rpcSpy,
        from: fromSpy,
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };
    const mockInjector: any = {
      get: vi.fn().mockReturnValue({
        loadFromSupabase: vi.fn().mockResolvedValue(true),
        loadTasksFromSupabase: vi.fn().mockResolvedValue(true),
        loadAllWorkflows: vi.fn().mockResolvedValue(true)
      })
    };
    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-888', email: 'fallback@example.com' } as any);

    const res = await authService.claimUnassignedData();

    expect(rpcSpy).toHaveBeenCalled();
    expect(fromSpy).toHaveBeenCalledWith('projects');
    expect(fromSpy).toHaveBeenCalledWith('tasks');
    expect(res.success).toBe(true);
    expect(res.method).toBe('fallback');
  });
});

describe('AuthService cross-tab sign-out and state isolation', () => {
  it('should reset user, session, profile, and all service states when handleCrossTabSignOut is called', async () => {
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signOut: vi.fn().mockResolvedValue({ error: null })
        }
      }
    };
    const resetProjectSpy = vi.fn();
    const resetTaskSpy = vi.fn();
    const resetWorkflowSpy = vi.fn();

    const mockInjector: any = {
      get: vi.fn((token: any) => {
        if (token === ProjectService) return { resetState: resetProjectSpy };
        if (token === TaskService) return { resetState: resetTaskSpy };
        if (token === WorkflowService) return { resetState: resetWorkflowSpy };
        return null;
      })
    };

    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-tab-1', email: 'tab@example.com' } as any);
    authService.session.set({ access_token: 'abc' } as any);
    authService.userProfile.set({ id: 'user-tab-1', display_name: 'Tab User', avatar_url: null, email: 'tab@example.com' });

    authService.handleCrossTabSignOut();

    expect(authService.user()).toBeNull();
    expect(authService.session()).toBeNull();
    expect(authService.userProfile()).toBeNull();
    expect(resetProjectSpy).toHaveBeenCalled();
    expect(resetTaskSpy).toHaveBeenCalled();
    expect(resetWorkflowSpy).toHaveBeenCalled();
  });

  it('should purge remote Supabase data and local storage when purgeAllUserDataFromRemoteAndLocal is invoked', async () => {
    const deleteEqMock = vi.fn().mockResolvedValue({ error: null });
    const fromMock = vi.fn().mockReturnValue({ delete: () => ({ eq: deleteEqMock }) });

    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        from: fromMock,
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } })
        }
      }
    };

    const mockInjector: any = {
      get: vi.fn(() => ({ resetState: vi.fn() }))
    };

    const authService = new AuthService(mockSupabaseService, mockInjector);
    authService.user.set({ id: 'user-purge-999', email: 'purge@example.com' } as any);
    localStorage.setItem('bilo_projects_data_user-purge-999', '{"projects":[]}');

    await authService.purgeAllUserDataFromRemoteAndLocal();

    expect(fromMock).toHaveBeenCalledWith('tasks');
    expect(fromMock).toHaveBeenCalledWith('projects');
    expect(fromMock).toHaveBeenCalledWith('workflows');
    expect(deleteEqMock).toHaveBeenCalledWith('user_id', 'user-purge-999');
    expect(localStorage.getItem('bilo_projects_data_user-purge-999')).toBeNull();
    expect(authService.user()).toBeNull();
  });
});

describe('AuthService OAuth, Password Reset, Email Verification, MFA, Sessions & Account Deletion', () => {
  it('supports GitHub, Google, and Microsoft (azure) OAuth sign-in', async () => {
    const signInWithOAuth = vi.fn().mockResolvedValue({ data: { url: 'https://auth.example' }, error: null });
    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signInWithOAuth
        }
      }
    };
    const authService = new AuthService(mockSupabaseService, { get: vi.fn() } as any);

    await authService.signInWithOAuth('github');
    expect(signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({ provider: 'github' }));

    await authService.signInWithOAuth('google');
    expect(signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({ provider: 'google' }));

    await authService.signInWithOAuth('azure');
    expect(signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'azure',
      options: expect.objectContaining({ scopes: 'email profile openid' })
    }));
  });

  it('validates and sends password reset, password updates, and verification resend', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ data: {}, error: null });
    const updateUser = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    const resend = vi.fn().mockResolvedValue({ data: {}, error: null });

    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          resetPasswordForEmail,
          updateUser,
          resend
        }
      }
    };
    const authService = new AuthService(mockSupabaseService, { get: vi.fn() } as any);
    authService.user.set({ id: 'u1', email: 'dev@bilo.app' } as any);

    const invalidReset = await authService.requestPasswordReset('not-an-email');
    expect(invalidReset.error).toBeTruthy();

    await authService.requestPasswordReset('dev@bilo.app');
    expect(resetPasswordForEmail).toHaveBeenCalledWith('dev@bilo.app', expect.any(Object));

    const shortPwd = await authService.updatePassword('123');
    expect(shortPwd.error).toBeTruthy();

    await authService.updatePassword('NewStrongPass123!');
    expect(updateUser).toHaveBeenCalledWith({ password: 'NewStrongPass123!' });

    await authService.resendVerificationEmail();
    expect(resend).toHaveBeenCalledWith({ type: 'signup', email: 'dev@bilo.app' });
  });

  it('supports TOTP MFA enrollment, verification, listing, and unenrollment', async () => {
    const mfa = {
      enroll: vi.fn().mockResolvedValue({
        data: { id: 'fac-1', totp: { qr_code: 'data:image/svg+xml;...', secret: 'BASE32SECRET', uri: 'otpauth://...' } },
        error: null
      }),
      challenge: vi.fn().mockResolvedValue({ data: { id: 'chal-1' }, error: null }),
      verify: vi.fn().mockResolvedValue({ data: {}, error: null }),
      listFactors: vi.fn().mockResolvedValue({
        data: { totp: [{ id: 'fac-1', friendly_name: 'Bilo Authenticator', factor_type: 'totp', status: 'verified' }] },
        error: null
      }),
      unenroll: vi.fn().mockResolvedValue({ data: {}, error: null })
    };

    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          mfa
        }
      }
    };
    const authService = new AuthService(mockSupabaseService, { get: vi.fn() } as any);

    const enrolled = await authService.enrollTotpMfa();
    expect(enrolled.factorId).toBe('fac-1');
    expect(enrolled.secret).toBe('BASE32SECRET');

    const badCode = await authService.verifyTotpMfa('fac-1', '12');
    expect(badCode.success).toBe(false);

    const verified = await authService.verifyTotpMfa('fac-1', '123456');
    expect(verified.success).toBe(true);
    expect(mfa.challenge).toHaveBeenCalledWith({ factorId: 'fac-1' });
    expect(mfa.verify).toHaveBeenCalledWith({ factorId: 'fac-1', challengeId: 'chal-1', code: '123456' });

    const listed = await authService.listMfaFactors();
    expect(listed.factors).toHaveLength(1);
    expect(listed.factors[0].status).toBe('verified');

    const unenrolled = await authService.unenrollMfaFactor('fac-1');
    expect(unenrolled.success).toBe(true);
  });

  it('revokes other/all sessions and deletes account via server RPC', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });

    const mockSupabaseService: any = {
      isConfigured: true,
      supabase: {
        rpc,
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } }),
          signOut
        }
      }
    };
    const authService = new AuthService(mockSupabaseService, { get: vi.fn(() => ({ resetState: vi.fn() })) } as any);
    authService.user.set({ id: 'user-del-1', email: 'del@bilo.app', email_confirmed_at: '2026-01-01T00:00:00Z' } as any);

    expect(authService.isEmailVerified()).toBe(true);

    const othersRes = await authService.revokeOtherSessions();
    expect(othersRes.success).toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: 'others' });

    const delRes = await authService.deleteAccount();
    expect(delRes.success).toBe(true);
    expect(rpc).toHaveBeenCalledWith('delete_current_user_account');
    expect(signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(authService.user()).toBeNull();
  });
});







