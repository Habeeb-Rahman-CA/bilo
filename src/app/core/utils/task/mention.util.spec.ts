import { describe, it, expect } from 'vitest';
import {
  extractMentions,
  splitCommentWithMentions,
  getActiveMentionQuery,
  applyMentionCompletion
} from './mention.util';

describe('mention.util', () => {
  it('should extract unique @user mentions while ignoring email addresses', () => {
    const mentions = extractMentions('@Habeeb can you check with @Rahul and test@example.com? cc @Habeeb');
    expect(mentions).toEqual(['Habeeb', 'Rahul']);
  });

  it('should split comment text into plain and highlighted mention segments', () => {
    const segs = splitCommentWithMentions('Hey @Rahul please review');
    expect(segs).toEqual([
      { text: 'Hey ', isMention: false },
      { text: '@Rahul', isMention: true },
      { text: ' please review', isMention: false }
    ]);
  });

  it('should detect active mention query and insert completed handle', () => {
    expect(getActiveMentionQuery('Please check @Hab')).toBe('Hab');
    expect(getActiveMentionQuery('Hello world')).toBeNull();
    expect(applyMentionCompletion('Please check @Hab', 'Habeeb')).toBe('Please check @Habeeb ');
  });
});
