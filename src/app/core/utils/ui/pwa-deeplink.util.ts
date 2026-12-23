export type ParsedPwaDeepLink =
  | { type: 'share_target'; title: string; description: string }
  | { type: 'task'; taskId: string; action: 'open' | 'done' }
  | { type: 'workspace'; workspace: string }
  | { type: 'new_task' }
  | null;

const WORKSPACE_SHORTCUT_MAP: Record<string, string> = {
  today: '01 TODAY',
  backlog: '02 BACKLOG',
  board: '03 TASKS',
  tasks: '03 TASKS',
  calendar: '04 CALENDAR',
  archive: '05 ARCHIVE',
  settings: '06 SETTINGS',
  planning: '07 PLANNING'
};

export function parseIncomingDeepLink(search: string, hash: string = ''): ParsedPwaDeepLink {
  const params = new URLSearchParams(search || '');

  // 1. Web Share Target (?share_title=...&share_text=...&share_url=...)
  const shareTitle = (params.get('share_title') || '').trim();
  const shareText = (params.get('share_text') || '').trim();
  const shareUrl = (params.get('share_url') || '').trim();
  if (shareTitle || shareText || shareUrl) {
    const descParts = [shareText, shareUrl].filter(Boolean);
    return {
      type: 'share_target',
      title: shareTitle || (shareUrl ? `Shared Link: ${shareUrl}` : shareText.slice(0, 80)),
      description: descParts.join('\n\n')
    };
  }

  // 2. Task Deep Link (?task=<id>&action=open|done) or (#/task/<id>)
  const queryTaskId = (params.get('task') || '').trim();
  if (queryTaskId) {
    const rawAction = (params.get('action') || 'open').toLowerCase();
    return {
      type: 'task',
      taskId: queryTaskId,
      action: rawAction === 'done' || rawAction === 'mark_done' ? 'done' : 'open'
    };
  }

  const hashMatch = (hash || '').match(/^#\/task\/([^/?#]+)/i);
  if (hashMatch && hashMatch[1]) {
    return {
      type: 'task',
      taskId: decodeURIComponent(hashMatch[1]),
      action: 'open'
    };
  }

  // 3. New Task Shortcut (?action=new_task)
  if ((params.get('action') || '').toLowerCase() === 'new_task') {
    return { type: 'new_task' };
  }

  // 4. Workspace Shortcut (?workspace=board|today|...)
  const wsParam = (params.get('workspace') || '').trim().toLowerCase();
  if (wsParam && WORKSPACE_SHORTCUT_MAP[wsParam]) {
    return {
      type: 'workspace',
      workspace: WORKSPACE_SHORTCUT_MAP[wsParam]
    };
  }

  return null;
}

export function buildTaskDeepLink(
  taskId: string,
  action: 'open' | 'done' = 'open',
  origin?: string
): string {
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const query = `?task=${encodeURIComponent(taskId)}&action=${action}`;
  return `${base}/${query}`;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = globalThis.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
