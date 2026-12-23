import { ProjectRole } from '../../models/project.model';

export type ProjectPermission =
  | 'view_project'
  | 'create_task'
  | 'delete_task'
  | 'manage_workflow'
  | 'manage_members'
  | 'delete_project'
  | 'transfer_ownership';

export interface PermissionDefinition {
  key: ProjectPermission;
  label: string;
  description: string;
}

export const PROJECT_ROLES: ProjectRole[] = ['owner', 'admin', 'member', 'viewer'];

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'view_project',
    label: 'View project',
    description: 'View project workspace, boards, backlog, roadmap, and tasks.'
  },
  {
    key: 'create_task',
    label: 'Create task',
    description: 'Create and update tasks, stories, bugs, subtasks, and comments.'
  },
  {
    key: 'delete_task',
    label: 'Delete task',
    description: 'Move tasks to trash or permanently delete tasks.'
  },
  {
    key: 'manage_workflow',
    label: 'Manage workflow',
    description: 'Create, reorder, edit, or delete status columns and transition rules.'
  },
  {
    key: 'manage_members',
    label: 'Manage members',
    description: 'Invite, add, update roles for, or remove project members.'
  },
  {
    key: 'delete_project',
    label: 'Delete project',
    description: 'Permanently delete the project workspace and all associated data.'
  },
  {
    key: 'transfer_ownership',
    label: 'Transfer ownership',
    description: 'Transfer primary project ownership to another team member.'
  }
];

export const PERMISSION_MATRIX: Record<ProjectRole, Record<ProjectPermission, boolean>> = {
  owner: {
    view_project: true,
    create_task: true,
    delete_task: true,
    manage_workflow: true,
    manage_members: true,
    delete_project: true,
    transfer_ownership: true
  },
  admin: {
    view_project: true,
    create_task: true,
    delete_task: true,
    manage_workflow: true,
    manage_members: true,
    delete_project: false,
    transfer_ownership: false
  },
  member: {
    view_project: true,
    create_task: true,
    delete_task: false,
    manage_workflow: false,
    manage_members: false,
    delete_project: false,
    transfer_ownership: false
  },
  viewer: {
    view_project: true,
    create_task: false,
    delete_task: false,
    manage_workflow: false,
    manage_members: false,
    delete_project: false,
    transfer_ownership: false
  }
};

export function isValidProjectRole(role: unknown): role is ProjectRole {
  return typeof role === 'string' && (PROJECT_ROLES as string[]).includes(role);
}

export function hasPermission(
  role: ProjectRole | null | undefined,
  permission: ProjectPermission
): boolean {
  if (!role || !isValidProjectRole(role)) return false;
  return !!PERMISSION_MATRIX[role][permission];
}

export function getPermissionsForRole(role: ProjectRole | null | undefined): ProjectPermission[] {
  if (!role || !isValidProjectRole(role)) return [];
  const row = PERMISSION_MATRIX[role];
  return (Object.keys(row) as ProjectPermission[]).filter(k => row[k]);
}

export function assertPermission(
  role: ProjectRole | null | undefined,
  permission: ProjectPermission
): { allowed: boolean; reason?: string } {
  if (hasPermission(role, permission)) {
    return { allowed: true };
  }
  const def = PERMISSION_DEFINITIONS.find(d => d.key === permission);
  const actionLabel = def ? def.label.toLowerCase() : permission.replace(/_/g, ' ');
  const roleLabel = role ? role.toUpperCase() : 'UNKNOWN';
  return {
    allowed: false,
    reason: `Permission denied: ${roleLabel} role cannot ${actionLabel}.`
  };
}
