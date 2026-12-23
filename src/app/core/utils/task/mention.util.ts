export interface MentionSegment {
  text: string;
  isMention: boolean;
}

const MENTION_REGEX = /(^|[\s(])@([A-Za-z0-9][A-Za-z0-9._-]{0,39})/g;

export function extractMentions(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  MENTION_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MENTION_REGEX.exec(text)) !== null) {
    if (match[2]) {
      found.add(match[2]);
    }
  }
  return Array.from(found);
}

export function splitCommentWithMentions(text: string): MentionSegment[] {
  if (!text) return [];
  const segments: MentionSegment[] = [];
  MENTION_REGEX.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MENTION_REGEX.exec(text)) !== null) {
    const prefix = match[1] || '';
    const mentionStart = match.index + prefix.length;
    const mentionText = `@${match[2]}`;

    if (mentionStart > lastIndex) {
      segments.push({ text: text.slice(lastIndex, mentionStart), isMention: false });
    }
    segments.push({ text: mentionText, isMention: true });
    lastIndex = mentionStart + mentionText.length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isMention: false });
  }

  return segments;
}

export function getActiveMentionQuery(text: string): string | null {
  if (!text) return null;
  const match = text.match(/(?:^|\s)@([A-Za-z0-9._-]*)$/);
  return match ? match[1] : null;
}

export function applyMentionCompletion(text: string, userName: string): string {
  const handle = userName.trim().replace(/\s+/g, '');
  return text.replace(/(^|\s)@[A-Za-z0-9._-]*$/, `$1@${handle} `);
}
