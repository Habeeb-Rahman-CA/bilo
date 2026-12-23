import { GitProvider, TaskType } from '../../models/project.model';

export interface ParsedRepository {
  provider: GitProvider;
  owner: string;
  repo: string;
  baseUrl: string;
  displayName: string;
}

export function parseRepositoryUrl(repoUrl?: string | null): ParsedRepository | null {
  if (!repoUrl || !repoUrl.trim()) return null;
  const cleaned = repoUrl.trim().replace(/\.git$/i, '').replace(/\/+$/, '');

  const match = cleaned.match(/^https?:\/\/([^/]+)\/([^/]+)\/(.+)$/i);
  if (!match) return null;

  const host = match[1].toLowerCase();
  const owner = match[2];
  const repo = match[3];

  let provider: GitProvider = 'other';
  if (host.includes('github')) provider = 'github';
  else if (host.includes('gitlab')) provider = 'gitlab';

  return {
    provider,
    owner,
    repo,
    baseUrl: `https://${host}/${owner}/${repo}`,
    displayName: `${owner}/${repo}`
  };
}

export function suggestBranchName(taskKey: string, taskType: TaskType, title: string): string {
  const prefix = taskType === 'bug' ? 'fix' : taskType === 'epic' ? 'epic' : 'feat';
  const slug = (title || 'task')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const key = (taskKey || 'TASK').replace(/[^A-Za-z0-9-]/g, '');
  return `${prefix}/${key}-${slug || 'work'}`;
}

export function buildBranchUrl(repo: ParsedRepository | null, branch?: string): string | null {
  if (!repo || !branch?.trim()) return null;
  const b = encodeURIComponent(branch.trim()).replace(/%2F/g, '/');
  if (repo.provider === 'gitlab') return `${repo.baseUrl}/-/tree/${b}`;
  return `${repo.baseUrl}/tree/${b}`;
}

export function buildPrUrl(repo: ParsedRepository | null, prNumber?: string): string | null {
  if (!repo || !prNumber?.trim()) return null;
  const num = prNumber.trim().replace(/^#/, '');
  if (!num) return null;
  if (repo.provider === 'gitlab') return `${repo.baseUrl}/-/merge_requests/${num}`;
  return `${repo.baseUrl}/pull/${num}`;
}

export function buildCommitUrl(repo: ParsedRepository | null, sha?: string): string | null {
  if (!repo || !sha?.trim()) return null;
  const cleanSha = sha.trim();
  if (repo.provider === 'gitlab') return `${repo.baseUrl}/-/commit/${cleanSha}`;
  return `${repo.baseUrl}/commit/${cleanSha}`;
}

const TASK_KEY_REGEX = /\b([A-Z]{2,10}-\d+)\b/gi;

export function extractTaskKeysFromGitRef(text?: string | null): string[] {
  if (!text) return [];
  const matches = new Set<string>();
  TASK_KEY_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TASK_KEY_REGEX.exec(text)) !== null) {
    if (m[1]) matches.add(m[1].toUpperCase());
  }
  return Array.from(matches);
}

export interface GitWorkflowEvent {
  type: 'branch_created' | 'pr_opened' | 'pr_approved' | 'pr_merged' | 'commit_pushed';
  branch?: string;
  prNumber?: string;
  prTitle?: string;
  commitSha?: string;
  commitMessage?: string;
  autoMoveToDone?: boolean;
}
