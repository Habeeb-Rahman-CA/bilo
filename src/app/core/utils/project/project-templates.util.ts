import { CustomFieldDefinition, TaskPriority, TaskType, Workflow } from '../../models/project.model';

export type ProjectTemplateId =
  | 'blank'
  | 'angular'
  | 'nestjs'
  | 'bug_tracking'
  | 'software_dev'
  | 'agile_scrum';

export interface ProjectTemplateWorkflow {
  name: string;
  color: string;
}

export interface ProjectTemplateStarterTask {
  title: string;
  description: string;
  type: TaskType;
  priority: TaskPriority;
  status: string;
  labels?: string[];
}

export interface ProjectTemplateDefinition {
  id: ProjectTemplateId;
  name: string;
  description: string;
  icon: string;
  color: string;
  defaultLabels: string[];
  workflows: ProjectTemplateWorkflow[];
  customFields?: Omit<CustomFieldDefinition, 'id'>[];
  starterTasks?: ProjectTemplateStarterTask[];
}

export const PROJECT_TEMPLATES: ProjectTemplateDefinition[] = [
  {
    id: 'blank',
    name: 'Blank Project',
    description: 'Start from scratch with a clean workspace and minimal workflow columns.',
    icon: 'fi fi-rr-folder',
    color: '#06b6d4',
    defaultLabels: [],
    workflows: [
      { name: 'To Do', color: '#3b82f6' },
      { name: 'In Progress', color: '#eab308' },
      { name: 'Done', color: '#22c55e' }
    ],
    starterTasks: []
  },
  {
    id: 'software_dev',
    name: 'Software Development',
    description: 'Full engineering lifecycle with Code Review and Testing stages.',
    icon: 'fi fi-rr-code-branch',
    color: '#06b6d4',
    defaultLabels: ['engineering', 'fullstack', 'release'],
    workflows: [
      { name: 'Backlog', color: '#64748b' },
      { name: 'To Do', color: '#3b82f6' },
      { name: 'In Progress', color: '#eab308' },
      { name: 'Code Review', color: '#a855f7' },
      { name: 'Testing', color: '#f97316' },
      { name: 'Done', color: '#22c55e' }
    ],
    customFields: [
      { name: 'Environment', type: 'select', options: ['Development', 'Staging', 'Production'] },
      { name: 'Component', type: 'text' },
      { name: 'Release', type: 'text' }
    ],
    starterTasks: [
      {
        title: 'Define system architecture & technical specification',
        description: 'Document core modules, API contracts, and data models.',
        type: 'story',
        priority: 'high',
        status: 'To Do',
        labels: ['engineering']
      },
      {
        title: 'Set up CI/CD build and automated test pipeline',
        description: 'Configure lint, unit tests, and production build checks.',
        type: 'task',
        priority: 'medium',
        status: 'Backlog',
        labels: ['release']
      }
    ]
  },
  {
    id: 'angular',
    name: 'Angular Project',
    description: 'Frontend SPA/PWA workflow tailored for Angular components, signals, and UI QA.',
    icon: 'fi fi-rr-browser',
    color: '#e11d48',
    defaultLabels: ['angular', 'typescript', 'frontend', 'pwa'],
    workflows: [
      { name: 'Backlog', color: '#64748b' },
      { name: 'To Do', color: '#3b82f6' },
      { name: 'In Progress', color: '#eab308' },
      { name: 'UI Review', color: '#ec4899' },
      { name: 'Testing', color: '#f97316' },
      { name: 'Done', color: '#22c55e' }
    ],
    customFields: [
      { name: 'Component', type: 'text' },
      { name: 'Browser', type: 'select', options: ['Chrome', 'Firefox', 'Safari', 'Edge', 'Mobile'] }
    ],
    starterTasks: [
      {
        title: 'Configure Angular routing, standalone layout & theme tokens',
        description: 'Set up base navigation shell, dark/light themes, and lazy feature routes.',
        type: 'story',
        priority: 'high',
        status: 'To Do',
        labels: ['angular', 'frontend']
      },
      {
        title: 'Implement core state services & API client',
        description: 'Create signal-based services and typed HTTP/Supabase integration.',
        type: 'task',
        priority: 'medium',
        status: 'Backlog',
        labels: ['typescript']
      }
    ]
  },
  {
    id: 'nestjs',
    name: 'NestJS Project',
    description: 'Backend API workflow for NestJS modules, guards, migrations, and integration tests.',
    icon: 'fi fi-rr-server',
    color: '#ef4444',
    defaultLabels: ['nestjs', 'typescript', 'backend', 'api'],
    workflows: [
      { name: 'Backlog', color: '#64748b' },
      { name: 'To Do', color: '#3b82f6' },
      { name: 'In Progress', color: '#eab308' },
      { name: 'API Review', color: '#a855f7' },
      { name: 'Integration QA', color: '#f97316' },
      { name: 'Done', color: '#22c55e' }
    ],
    customFields: [
      { name: 'Module', type: 'text' },
      { name: 'Endpoint', type: 'text' },
      { name: 'Environment', type: 'select', options: ['Local', 'Staging', 'Production'] }
    ],
    starterTasks: [
      {
        title: 'Bootstrap NestJS core modules, DTOs & validation pipes',
        description: 'Configure global ValidationPipe, exception filters, and config module.',
        type: 'story',
        priority: 'high',
        status: 'To Do',
        labels: ['nestjs', 'backend']
      },
      {
        title: 'Set up OpenAPI Swagger documentation & auth guards',
        description: 'Expose Swagger docs and JWT/RBAC guards for protected endpoints.',
        type: 'task',
        priority: 'medium',
        status: 'Backlog',
        labels: ['api']
      }
    ]
  },
  {
    id: 'bug_tracking',
    name: 'Bug Tracking',
    description: 'Dedicated defect triage pipeline from Reported through QA Verification and Closed.',
    icon: 'fi fi-rr-bug',
    color: '#f97316',
    defaultLabels: ['bug', 'triage', 'qa', 'hotfix'],
    workflows: [
      { name: 'Reported', color: '#ef4444' },
      { name: 'Triage', color: '#f59e0b' },
      { name: 'In Progress', color: '#3b82f6' },
      { name: 'QA Verification', color: '#a855f7' },
      { name: 'Closed', color: '#22c55e' }
    ],
    customFields: [
      { name: 'Environment', type: 'select', options: ['Production', 'Staging', 'QA', 'Local'] },
      { name: 'Affected Version', type: 'text' },
      { name: 'Browser / OS', type: 'text' }
    ],
    starterTasks: [
      {
        title: 'Establish severity SLA & bug triage rotation',
        description: 'Define response targets for Critical, Major, and Minor defects.',
        type: 'task',
        priority: 'medium',
        status: 'Triage',
        labels: ['triage', 'qa']
      }
    ]
  },
  {
    id: 'agile_scrum',
    name: 'Agile / Scrum',
    description: 'Iterative Scrum board with Product Backlog, Sprint Backlog, Review, QA, and Done.',
    icon: 'fi fi-rr-refresh',
    color: '#10b981',
    defaultLabels: ['scrum', 'sprint', 'agile'],
    workflows: [
      { name: 'Product Backlog', color: '#64748b' },
      { name: 'Sprint Backlog', color: '#3b82f6' },
      { name: 'In Progress', color: '#eab308' },
      { name: 'In Review', color: '#a855f7' },
      { name: 'QA', color: '#f97316' },
      { name: 'Done', color: '#22c55e' }
    ],
    customFields: [
      { name: 'Team', type: 'select', options: ['Frontend', 'Backend', 'Platform', 'QA'] },
      { name: 'Epic Area', type: 'text' }
    ],
    starterTasks: [
      {
        title: 'Plan Sprint 1 goal & groom initial product backlog',
        description: 'Prioritize top user stories and estimate story points with the team.',
        type: 'epic',
        priority: 'high',
        status: 'Sprint Backlog',
        labels: ['scrum', 'sprint']
      }
    ]
  }
];

export function getProjectTemplateById(id: ProjectTemplateId): ProjectTemplateDefinition {
  return PROJECT_TEMPLATES.find(t => t.id === id) || PROJECT_TEMPLATES[0];
}

export function buildWorkflowsFromTemplate(
  projectId: string,
  template: ProjectTemplateDefinition
): Workflow[] {
  const now = new Date().toISOString();
  return template.workflows.map((wf, index) => ({
    id: crypto.randomUUID(),
    project_id: projectId,
    name: wf.name,
    color: wf.color,
    position: index,
    allow_all_transitions: true,
    created_at: now
  }));
}
