import { describe, it, expect } from 'vitest';
import {
  PROJECT_TEMPLATES,
  getProjectTemplateById,
  buildWorkflowsFromTemplate
} from './project-templates.util';

describe('Project Templates Utility', () => {
  it('provides all 6 predefined templates', () => {
    const ids = PROJECT_TEMPLATES.map(t => t.id);
    expect(ids).toEqual([
      'blank',
      'software_dev',
      'angular',
      'nestjs',
      'bug_tracking',
      'agile_scrum'
    ]);
  });

  it('configures Software Development template with Backlog, To Do, In Progress, Code Review, Testing, and Done', () => {
    const sw = getProjectTemplateById('software_dev');
    expect(sw.workflows.map(w => w.name)).toEqual([
      'Backlog',
      'To Do',
      'In Progress',
      'Code Review',
      'Testing',
      'Done'
    ]);
  });

  it('builds ordered Workflow entities bound to the target project ID', () => {
    const angular = getProjectTemplateById('angular');
    const workflows = buildWorkflowsFromTemplate('proj-ng-1', angular);
    expect(workflows).toHaveLength(angular.workflows.length);
    workflows.forEach((wf, idx) => {
      expect(wf.project_id).toBe('proj-ng-1');
      expect(wf.position).toBe(idx);
      expect(wf.name).toBe(angular.workflows[idx].name);
      expect(wf.color).toBe(angular.workflows[idx].color);
    });
  });

  it('falls back to Blank Project for unknown template IDs', () => {
    const fallback = getProjectTemplateById('nonexistent' as any);
    expect(fallback.id).toBe('blank');
  });
});
