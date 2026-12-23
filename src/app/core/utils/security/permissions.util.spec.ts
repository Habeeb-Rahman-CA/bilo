import { describe, it, expect } from 'vitest';
import {
  PERMISSION_MATRIX,
  PERMISSION_DEFINITIONS,
  PROJECT_ROLES,
  ProjectPermission,
  hasPermission,
  getPermissionsForRole,
  assertPermission,
  isValidProjectRole
} from './permissions.util';

describe('Permissions Matrix Utility', () => {
  it('defines all 4 roles and all 7 actions', () => {
    expect(PROJECT_ROLES).toEqual(['owner', 'admin', 'member', 'viewer']);
    expect(PERMISSION_DEFINITIONS.map(p => p.key)).toEqual([
      'view_project',
      'create_task',
      'delete_task',
      'manage_workflow',
      'manage_members',
      'delete_project',
      'transfer_ownership'
    ]);
  });

  it('grants Owner all 7 permissions', () => {
    const perms: ProjectPermission[] = [
      'view_project',
      'create_task',
      'delete_task',
      'manage_workflow',
      'manage_members',
      'delete_project',
      'transfer_ownership'
    ];
    for (const p of perms) {
      expect(hasPermission('owner', p)).toBe(true);
    }
    expect(getPermissionsForRole('owner')).toHaveLength(7);
  });

  it('grants Admin 5 permissions and denies delete_project & transfer_ownership', () => {
    expect(hasPermission('admin', 'view_project')).toBe(true);
    expect(hasPermission('admin', 'create_task')).toBe(true);
    expect(hasPermission('admin', 'delete_task')).toBe(true);
    expect(hasPermission('admin', 'manage_workflow')).toBe(true);
    expect(hasPermission('admin', 'manage_members')).toBe(true);
    expect(hasPermission('admin', 'delete_project')).toBe(false);
    expect(hasPermission('admin', 'transfer_ownership')).toBe(false);
    expect(getPermissionsForRole('admin')).toHaveLength(5);
  });

  it('grants Member only view_project and create_task', () => {
    expect(hasPermission('member', 'view_project')).toBe(true);
    expect(hasPermission('member', 'create_task')).toBe(true);
    expect(hasPermission('member', 'delete_task')).toBe(false);
    expect(hasPermission('member', 'manage_workflow')).toBe(false);
    expect(hasPermission('member', 'manage_members')).toBe(false);
    expect(hasPermission('member', 'delete_project')).toBe(false);
    expect(hasPermission('member', 'transfer_ownership')).toBe(false);
    expect(getPermissionsForRole('member')).toEqual(['view_project', 'create_task']);
  });

  it('grants Viewer only view_project', () => {
    expect(hasPermission('viewer', 'view_project')).toBe(true);
    expect(hasPermission('viewer', 'create_task')).toBe(false);
    expect(hasPermission('viewer', 'delete_task')).toBe(false);
    expect(hasPermission('viewer', 'manage_workflow')).toBe(false);
    expect(hasPermission('viewer', 'manage_members')).toBe(false);
    expect(hasPermission('viewer', 'delete_project')).toBe(false);
    expect(hasPermission('viewer', 'transfer_ownership')).toBe(false);
    expect(getPermissionsForRole('viewer')).toEqual(['view_project']);
  });

  it('denies null, undefined, and invalid roles safely', () => {
    expect(isValidProjectRole('owner')).toBe(true);
    expect(isValidProjectRole('superadmin')).toBe(false);
    expect(hasPermission(null, 'view_project')).toBe(false);
    expect(hasPermission(undefined, 'create_task')).toBe(false);
    expect(hasPermission('invalid' as any, 'view_project')).toBe(false);
    expect(getPermissionsForRole(null)).toEqual([]);
  });

  it('returns descriptive denial reasons from assertPermission', () => {
    const allowed = assertPermission('owner', 'delete_project');
    expect(allowed.allowed).toBe(true);
    expect(allowed.reason).toBeUndefined();

    const denied = assertPermission('member', 'delete_task');
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toContain('MEMBER');
    expect(denied.reason).toContain('delete task');

    const deniedTransfer = assertPermission('admin', 'transfer_ownership');
    expect(deniedTransfer.allowed).toBe(false);
    expect(deniedTransfer.reason).toContain('ADMIN');
    expect(deniedTransfer.reason).toContain('transfer ownership');
  });

  it('keeps PERMISSION_MATRIX consistent with hasPermission for every cell', () => {
    for (const role of PROJECT_ROLES) {
      for (const def of PERMISSION_DEFINITIONS) {
        expect(hasPermission(role, def.key)).toBe(PERMISSION_MATRIX[role][def.key]);
      }
    }
  });
});
