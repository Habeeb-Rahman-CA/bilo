import { Task, Project, ProjectGoal, ProjectMilestone, ProjectSprint, ProjectRelease, TaskPriority, TaskType } from '../../models/project.model';
import { getTaskKey } from '../task/task-key.util';

export type ImportSource = 'auto' | 'csv' | 'excel' | 'json' | 'jira' | 'linear' | 'trello' | 'github';

function escapeCsvCell(val: any): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTasksToCsv(tasks: Task[], projects: Project[] = []): string {
  const headers = [
    'Key',
    'Title',
    'Description',
    'Type',
    'Status',
    'Priority',
    'Assignee',
    'Labels',
    'Story Points',
    'Estimated Hours',
    'Logged Hours',
    'Start Date',
    'Due Date',
    'Completed',
    'Created At'
  ];

  const rows = tasks.map(t => [
    getTaskKey(t, projects, tasks),
    t.title,
    t.description || '',
    t.type,
    t.status,
    t.priority,
    t.assignee || '',
    (t.labels || []).join(', '),
    t.story_points ?? '',
    t.estimated_hours ?? '',
    t.logged_hours ?? 0,
    t.start_date || '',
    t.due_date || '',
    t.completed ? 'true' : 'false',
    t.created_at || ''
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map(r => r.map(escapeCsvCell).join(','))].join('\n');
}

export function exportWorkspaceToJson(payload: {
  project?: Project | null;
  tasks: Task[];
  goals?: ProjectGoal[];
  milestones?: ProjectMilestone[];
  sprints?: ProjectSprint[];
  releases?: ProjectRelease[];
}): string {
  return JSON.stringify(
    {
      format: 'bilo-workspace-export',
      version: '2.0',
      exported_at: new Date().toISOString(),
      project: payload.project || null,
      tasks: payload.tasks,
      goals: payload.goals || [],
      milestones: payload.milestones || [],
      sprints: payload.sprints || [],
      releases: payload.releases || []
    },
    null,
    2
  );
}

export function buildPdfReportHtml(
  project: Project | null,
  tasks: Task[],
  milestones: ProjectMilestone[] = [],
  sprints: ProjectSprint[] = []
): string {
  const doneCount = tasks.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;
  const esc = (s: string) =>
    (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const taskRows = tasks
    .map(
      t => `
      <tr>
        <td>${esc(t.type.toUpperCase())}</td>
        <td><strong>${esc(t.title)}</strong></td>
        <td>${esc(t.status)}</td>
        <td>${esc(t.priority.toUpperCase())}</td>
        <td>${esc(t.assignee || 'Unassigned')}</td>
        <td>${esc(t.due_date || '—')}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bilo Report — ${esc(project?.name || 'Workspace')}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; padding: 32px; max-width: 960px; margin: 0 auto; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 11px; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px; text-align: left; }
    th { background: #f8fafc; font-weight: 700; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>${esc(project?.name || 'Bilo Workspace')} — Project Report</h1>
  <div class="meta">Generated on ${new Date().toLocaleDateString()} &bull; ${tasks.length} tasks &bull; ${milestones.length} milestones &bull; ${sprints.length} sprints</div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Total Tasks</div><div class="kpi-val">${tasks.length}</div></div>
    <div class="kpi"><div class="kpi-label">Completed</div><div class="kpi-val">${doneCount}</div></div>
    <div class="kpi"><div class="kpi-label">Completion</div><div class="kpi-val">${pct}%</div></div>
    <div class="kpi"><div class="kpi-label">Milestones</div><div class="kpi-val">${milestones.length}</div></div>
  </div>
  <table>
    <thead><tr><th>Type</th><th>Title</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due Date</th></tr></thead>
    <tbody>${taskRows}</tbody>
  </table>
</body>
</html>`;
}

export function parseCsvText(csvText: string): Record<string, string>[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.replace(/^\uFEFF/, '').trim());
  const records: Record<string, string>[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every(c => !c)) continue;
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = row[idx] ?? '';
    });
    records.push(rec);
  }
  return records;
}

function normalizePriority(raw?: string): TaskPriority {
  const v = (raw || '').toLowerCase().trim();
  if (v.includes('urgent') || v.includes('highest') || v.includes('blocker') || v === '1' || v === 'p0') return 'urgent';
  if (v.includes('high') || v === '2' || v === 'p1') return 'high';
  if (v.includes('low') || v.includes('lowest') || v === '4' || v === 'p3') return 'low';
  return 'medium';
}

function normalizeType(raw?: string): TaskType {
  const v = (raw || '').toLowerCase().trim();
  if (v.includes('bug') || v.includes('defect')) return 'bug';
  if (v.includes('epic')) return 'epic';
  if (v.includes('story') || v.includes('feature')) return 'story';
  return 'task';
}

function normalizeStatus(raw?: string): string {
  const v = (raw || '').toLowerCase().trim();
  if (!v) return 'Backlog';
  if (v === 'closed' || v === 'done' || v === 'completed' || v === 'resolved') return 'Done';
  if (v.includes('review') || v.includes('qa')) return 'In Review';
  if (v.includes('progress') || v.includes('doing') || v.includes('started')) return 'In Progress';
  if (v.includes('todo') || v === 'to do' || v === 'open') return 'To Do';
  return 'Backlog';
}

function pickField(row: Record<string, any>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const c of candidates) {
    const lowerC = c.toLowerCase();
    const found = entries.find(([k]) => k.toLowerCase() === lowerC);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
      return String(found[1]).trim();
    }
  }
  return '';
}

export function importTasksFromRows(
  rows: Record<string, any>[],
  _source: ImportSource,
  projectId: string
): Partial<Task>[] {
  const tasks: Partial<Task>[] = [];
  for (const row of rows) {
    const title = pickField(row, ['Summary', 'Title', 'Name', 'Issue', 'Card Name', 'Task']);
    if (!title) continue;

    const description = pickField(row, ['Description', 'Body', 'Notes', 'Details']);
    const type = normalizeType(pickField(row, ['Issue Type', 'Type', 'Kind']));
    const status = normalizeStatus(pickField(row, ['Status', 'State', 'List', 'Column']));
    const priority = normalizePriority(pickField(row, ['Priority', 'Urgency']));
    const assignee = pickField(row, ['Assignee', 'Assignees', 'Owner', 'Member']) || 'Unassigned';
    const dueDate = pickField(row, ['Due Date', 'Due', 'Target Date', 'due_date']).slice(0, 10);
    const startDate = pickField(row, ['Start Date', 'start_date']).slice(0, 10);
    const labelsRaw = pickField(row, ['Labels', 'Tags', 'Components']);
    const labels = labelsRaw ? labelsRaw.split(/[;,]/).map(s => s.trim()).filter(Boolean) : [];
    const spRaw = pickField(row, ['Story Points', 'Estimate', 'Points', 'story_points']);
    const estRaw = pickField(row, ['Estimated Hours', 'Original Estimate', 'estimated_hours']);

    tasks.push({
      project_id: projectId,
      title,
      description,
      type,
      status,
      priority,
      assignee,
      labels,
      start_date: /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : undefined,
      due_date: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : undefined,
      story_points: spRaw && !isNaN(Number(spRaw)) ? Number(spRaw) : undefined,
      estimated_hours: estRaw && !isNaN(Number(estRaw)) ? Number(estRaw) : undefined,
      completed: status === 'Done'
    });
  }
  return tasks;
}

export function importTasksFromJson(
  jsonData: any,
  _source: ImportSource,
  projectId: string
): { tasks: Partial<Task>[]; detectedSource: string } {
  if (!jsonData) return { tasks: [], detectedSource: 'unknown' };

  // 1. Trello Board JSON (has cards[] and lists[])
  if (Array.isArray(jsonData.cards)) {
    const listMap = new Map<string, string>();
    if (Array.isArray(jsonData.lists)) {
      jsonData.lists.forEach((l: any) => listMap.set(l.id, l.name));
    }
    const tasks: Partial<Task>[] = jsonData.cards
      .filter((c: any) => c && c.name && !c.closed)
      .map((c: any) => ({
        project_id: projectId,
        title: c.name,
        description: c.desc || '',
        type: 'task' as TaskType,
        status: normalizeStatus(listMap.get(c.idList) || 'Backlog'),
        priority: 'medium' as TaskPriority,
        labels: Array.isArray(c.labels) ? c.labels.map((l: any) => l.name).filter(Boolean) : [],
        due_date: c.due ? String(c.due).slice(0, 10) : undefined
      }));
    return { tasks, detectedSource: 'Trello' };
  }

  // 2. Jira JSON (issues[].fields.summary)
  if (Array.isArray(jsonData.issues) && jsonData.issues[0]?.fields) {
    const tasks: Partial<Task>[] = jsonData.issues.map((issue: any) => {
      const f = issue.fields || {};
      return {
        project_id: projectId,
        title: f.summary || issue.key || 'Imported Jira Issue',
        description: typeof f.description === 'string' ? f.description : '',
        type: normalizeType(f.issuetype?.name),
        status: normalizeStatus(f.status?.name),
        priority: normalizePriority(f.priority?.name),
        assignee: f.assignee?.displayName || f.assignee?.name || 'Unassigned',
        labels: Array.isArray(f.labels) ? f.labels : [],
        due_date: f.duedate ? String(f.duedate).slice(0, 10) : undefined
      };
    });
    return { tasks, detectedSource: 'Jira' };
  }

  // 3. Linear JSON (nodes[] or issues[] with state.name)
  const linearList = Array.isArray(jsonData.nodes)
    ? jsonData.nodes
    : Array.isArray(jsonData.data?.issues?.nodes)
      ? jsonData.data.issues.nodes
      : null;
  if (linearList) {
    const tasks: Partial<Task>[] = linearList
      .filter((n: any) => n && n.title)
      .map((n: any) => ({
        project_id: projectId,
        title: n.title,
        description: n.description || '',
        type: 'task' as TaskType,
        status: normalizeStatus(n.state?.name || n.state),
        priority: normalizePriority(String(n.priorityLabel || n.priority || 'medium')),
        assignee: n.assignee?.name || 'Unassigned',
        labels: Array.isArray(n.labels?.nodes) ? n.labels.nodes.map((l: any) => l.name).filter(Boolean) : [],
        due_date: n.dueDate ? String(n.dueDate).slice(0, 10) : undefined
      }));
    return { tasks, detectedSource: 'Linear' };
  }

  // 4. Bilo JSON export ({ format: 'bilo-workspace-export', tasks: [...] })
  if (Array.isArray(jsonData.tasks)) {
    const tasks: Partial<Task>[] = jsonData.tasks
      .filter((t: any) => t && t.title)
      .map((t: any) => ({
        ...t,
        id: undefined,
        project_id: projectId
      }));
    return { tasks, detectedSource: 'Bilo JSON' };
  }

  // 5. GitHub Issues JSON (array of issues with title + state + labels)
  if (Array.isArray(jsonData)) {
    const isGitHub = jsonData.some((item: any) => item && ('html_url' in item || 'number' in item || 'body' in item));
    const tasks: Partial<Task>[] = jsonData
      .filter((item: any) => item && (item.title || item.name || item.Summary))
      .map((item: any) => ({
        project_id: projectId,
        title: item.title || item.name || item.Summary,
        description: item.body || item.description || '',
        type: normalizeType(
          Array.isArray(item.labels) && item.labels.some((l: any) => String(l?.name || l).toLowerCase().includes('bug'))
            ? 'bug'
            : item.type
        ),
        status: normalizeStatus(item.state || item.status),
        priority: normalizePriority(item.priority),
        assignee: item.assignee?.login || item.assignees?.[0]?.login || item.assignee || 'Unassigned',
        labels: Array.isArray(item.labels)
          ? item.labels.map((l: any) => (typeof l === 'string' ? l : l?.name)).filter(Boolean)
          : []
      }));
    return { tasks, detectedSource: isGitHub ? 'GitHub Issues' : 'JSON' };
  }

  return { tasks: [], detectedSource: 'unknown' };
}
