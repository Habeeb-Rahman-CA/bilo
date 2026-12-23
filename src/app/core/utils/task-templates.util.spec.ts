import { describe, it, expect } from 'vitest';
import { BUILTIN_TASK_TEMPLATES, getTaskTemplateById } from './task-templates.util';

describe('task-templates.util', () => {
  it('should include Bug Report template with all required sections', () => {
    const bug = getTaskTemplateById('bug-report');
    expect(bug).toBeDefined();
    expect(bug?.taskType).toBe('bug');
    expect(bug?.markdownBody).toContain('Environment');
    expect(bug?.markdownBody).toContain('Steps to Reproduce');
    expect(bug?.markdownBody).toContain('Expected Behavior');
    expect(bug?.markdownBody).toContain('Actual Behavior');
    expect(bug?.markdownBody).toContain('Browser / OS');
    expect(bug?.markdownBody).toContain('Severity');
    expect(bug?.markdownBody).toContain('Screenshots');
  });

  it('should include Feature template with all required sections', () => {
    const feat = getTaskTemplateById('feature-request');
    expect(feat).toBeDefined();
    expect(feat?.taskType).toBe('story');
    expect(feat?.markdownBody).toContain('Problem');
    expect(feat?.markdownBody).toContain('Requirements');
    expect(feat?.markdownBody).toContain('Acceptance Criteria');
    expect(feat?.markdownBody).toContain('Technical Notes');
    expect(feat?.markdownBody).toContain('Dependencies');
  });

  it('should expose at least 4 built-in developer templates', () => {
    expect(BUILTIN_TASK_TEMPLATES.length).toBeGreaterThanOrEqual(4);
  });
});
