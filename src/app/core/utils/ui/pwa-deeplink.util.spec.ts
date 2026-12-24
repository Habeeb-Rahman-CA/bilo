import { describe, it, expect } from 'vitest';
import {
  parseIncomingDeepLink,
  buildTaskDeepLink,
  urlBase64ToUint8Array
} from './pwa-deeplink.util';

describe('PWA Deep Link, Share Target & VAPID Utility', () => {
  it('parses Web Share Target query params into task title and description', () => {
    const parsed = parseIncomingDeepLink('?share_title=Fix+API&share_text=Found+a+bug&share_url=https://github.com/org/repo/issues/42');
    expect(parsed).toEqual({
      type: 'share_target',
      title: 'Fix API',
      description: 'Found a bug\n\nhttps://github.com/org/repo/issues/42'
    });
  });

  it('parses task deep links for both open and mark_done actions and hash routes', () => {
    expect(parseIncomingDeepLink('?task=abc-123&action=done')).toEqual({
      type: 'task',
      taskId: 'abc-123',
      action: 'done'
    });

    expect(parseIncomingDeepLink('?task=abc-123&action=open')).toEqual({
      type: 'task',
      taskId: 'abc-123',
      action: 'open'
    });

    expect(parseIncomingDeepLink('', '#/task/task-99')).toEqual({
      type: 'task',
      taskId: 'task-99',
      action: 'open'
    });
  });

  it('parses PWA workspace and new_task shortcuts', () => {
    expect(parseIncomingDeepLink('?workspace=board')).toEqual({
      type: 'workspace',
      workspace: '04 TASKS'
    });
    expect(parseIncomingDeepLink('?action=new_task')).toEqual({
      type: 'new_task'
    });
  });

  it('builds valid task deep links and decodes URL-safe base64 VAPID keys', () => {
    expect(buildTaskDeepLink('t-1', 'done', 'https://bilo.app')).toBe('https://bilo.app/?task=t-1&action=done');
    const bytes = urlBase64ToUint8Array('SGVsbG8');
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(5);
  });
});
