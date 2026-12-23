import { TaskPriority, TaskSeverity, TaskType } from '../../models/project.model';

export interface TaskTemplate {
  id: string;
  name: string;
  icon: string;
  taskType: TaskType;
  defaultPriority?: TaskPriority;
  defaultSeverity?: TaskSeverity;
  defaultLabels?: string[];
  markdownBody: string;
}

export const BUILTIN_TASK_TEMPLATES: TaskTemplate[] = [
  {
    id: 'bug-report',
    name: 'Bug Report',
    icon: 'fi fi-rr-bug text-rose',
    taskType: 'bug',
    defaultPriority: 'high',
    defaultSeverity: 'major',
    defaultLabels: ['bug'],
    markdownBody: [
      '### Environment',
      '- Staging / Production / Local:',
      '- App Version:',
      '',
      '### Steps to Reproduce',
      '1. ',
      '2. ',
      '3. ',
      '',
      '### Expected Behavior',
      '- ',
      '',
      '### Actual Behavior',
      '- ',
      '',
      '### Browser / OS',
      '- Browser (e.g. Chrome 128):',
      '- OS (e.g. macOS / Linux / Windows):',
      '',
      '### Severity',
      '- Critical / Major / Minor / Trivial',
      '',
      '### Screenshots',
      '- Attach screenshots or recordings below.'
    ].join('\n')
  },
  {
    id: 'feature-request',
    name: 'Feature Template',
    icon: 'fi fi-rr-book-alt text-cyan',
    taskType: 'story',
    defaultPriority: 'medium',
    defaultLabels: ['feature'],
    markdownBody: [
      '### Problem',
      'Describe the user or technical problem this feature solves.',
      '',
      '### Requirements',
      '- ',
      '- ',
      '',
      '### Acceptance Criteria',
      '- [ ] ',
      '- [ ] ',
      '',
      '### Technical Notes',
      '- Architecture, API, or database considerations:',
      '',
      '### Dependencies',
      '- Related tasks, APIs, or milestones:'
    ].join('\n')
  },
  {
    id: 'tech-task',
    name: 'Technical Task',
    icon: 'fi fi-rr-checkbox text-cyan',
    taskType: 'task',
    defaultPriority: 'medium',
    defaultLabels: ['engineering'],
    markdownBody: [
      '### Objective',
      '- ',
      '',
      '### Implementation Plan',
      '- [ ] ',
      '- [ ] ',
      '',
      '### Verification / Testing',
      '- [ ] Unit tests',
      '- [ ] Manual verification'
    ].join('\n')
  },
  {
    id: 'epic-spec',
    name: 'Epic Spec',
    icon: 'fi fi-rr-rocket text-amber',
    taskType: 'epic',
    defaultPriority: 'high',
    defaultLabels: ['epic'],
    markdownBody: [
      '### Vision & Goal',
      '- ',
      '',
      '### Scope & Milestones',
      '- ',
      '',
      '### Key Stories / Deliverables',
      '- [ ] ',
      '- [ ] ',
      '',
      '### Dependencies & Risks',
      '- '
    ].join('\n')
  }
];

export function getTaskTemplateById(id: string): TaskTemplate | undefined {
  return BUILTIN_TASK_TEMPLATES.find(t => t.id === id);
}
