export type TaskType = 'story' | 'bug' | 'task' | 'epic';
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';
export type RecurrenceUnit = 'days' | 'weeks' | 'months';
export type TaskRelationType = 'blocks' | 'blocked_by' | 'depends_on' | 'related_to' | 'duplicate_of';

export interface AcceptanceCriterion {
  id: string;
  text: string;
  completed: boolean;
}

export interface TaskDependency {
  id: string;
  project_id: string;
  source_task_id: string;
  target_task_id: string;
  relation_type: TaskRelationType;
  user_id?: string;
  created_at: string;
}
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskSeverity = 'critical' | 'major' | 'minor' | 'trivial';
export type TaskReproducibility = 'always' | 'often' | 'sometimes' | 'rarely' | 'unable';

export type TaskAttachmentType = 'url' | 'base64' | 'unknown';
export interface ParsedTaskAttachment {
  type: TaskAttachmentType;
  value: string;
  mimeType?: string;
}

export type ProjectRole = 'owner' | 'admin' | 'member' | 'viewer';
export type CustomFieldType = 'text' | 'number' | 'boolean' | 'select' | 'multi_select' | 'date' | 'user' | 'url';
export type SavedViewGroupBy = 'none' | 'status' | 'priority' | 'type' | 'assignee';

export interface SavedViewFilters {
  searchQuery?: string;
  type?: string;
  priority?: string;
  status?: string;
  severity?: string;
  reproducibility?: string;
  label?: string;
  dueDate?: string;
  assignee?: string;
  sprintId?: string;
}

export interface SavedView {
  id: string;
  project_id?: string;
  user_id?: string;
  name: string;
  isBuiltIn?: boolean;
  filters: SavedViewFilters;
  sort_by: string;
  sort_order: 'asc' | 'desc';
  group_by: SavedViewGroupBy;
  visible_columns?: string[];
  created_at: string;
  updated_at: string;
}

export interface CustomFieldDefinition {
  id: string;
  name: string;
  type: CustomFieldType;
  options?: string[];
  required?: boolean;
}
export type GoalStatus = 'planned' | 'in_progress' | 'achieved' | 'at_risk' | 'cancelled';
export type MilestoneStatus = 'planned' | 'active' | 'completed' | 'delayed';
export type SprintStatus = 'planned' | 'active' | 'completed';

export interface ProjectSprint {
  id: string;
  project_id: string;
  user_id?: string;
  name: string;
  goal?: string;
  status: SprintStatus;
  start_date?: string;
  end_date?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectGoal {
  id: string;
  project_id: string;
  user_id?: string;
  title: string;
  description?: string;
  status: GoalStatus;
  color: string;
  target_date?: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectMilestone {
  id: string;
  project_id: string;
  goal_id?: string;
  user_id?: string;
  title: string;
  description?: string;
  status: MilestoneStatus;
  color: string;
  owner?: string;
  start_date?: string;
  target_date?: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name?: string;
  avatar_url?: string;
  created_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  role: ProjectRole;
  user_email?: string;
  user_name?: string;
  created_at: string;
}

export interface Workflow {
  id: string;
  project_id: string;
  user_id?: string;
  name: string;
  color: string;
  position: number;
  allow_all_transitions?: boolean;
  allowed_transitions?: string[]; // IDs of workflows allowed to transition INTO this workflow
  created_at: string;
}

export interface Project {
  id: string;
  user_id?: string;
  name: string;
  slug: string;
  description?: string;
  repository_url?: string;
  status: 'active' | 'archived' | 'completed';
  labels: string[];
  color: string;
  image_url?: string;
  icon?: string;
  custom_fields?: CustomFieldDefinition[];
  created_at: string;
  updated_at: string;
}

export interface ProjectActivity {
  id: string;
  project_id: string;
  user_id?: string;
  action: string;
  description: string;
  timestamp: string;
}

export interface Task {
  id: string;
  project_id: string;
  workflow_id?: string;
  user_id?: string;
  title: string;
  description?: string;
  type: TaskType;
  status: string; // Workflow column name or workflow_id
  priority: TaskPriority;
  severity?: TaskSeverity;
  reproducibility?: TaskReproducibility;
  reporter?: string;
  is_app_report?: boolean;
  report_category?: string;
  labels?: string[];
  assignee?: string;
  start_date?: string;
  due_date?: string;
  attachments?: string[];
  position: number;
  is_next: boolean;
  completed: boolean;
  story_points?: number;
  estimated_hours?: number;
  remaining_hours?: number;
  logged_hours?: number;
  parent_id?: string;
  milestone_id?: string;
  sprint_id?: string;
  recurrence_rule?: RecurrenceRule;
  recurrence_interval?: number;
  recurrence_unit?: RecurrenceUnit;
  recurrence_end_date?: string;
  custom_field_values?: Record<string, any>;
  acceptance_criteria?: AcceptanceCriterion[];
  created_at: string;
  updated_at: string;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id?: string;
  author_name: string;
  content: string;
  attachments?: string[];
  created_at: string;
  updated_at?: string;
}

export interface PaginatedCommentsResult {
  comments: TaskComment[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface TaskStatusHistory {
  id: string;
  task_id: string;
  user_id?: string;
  from_status?: string;
  to_status: string;
  action_type?: string;
  details?: string;
  changed_by?: string;
  created_at: string;
}
