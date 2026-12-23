import { describe, it, expect } from 'vitest';
import {
  parseRepositoryUrl,
  suggestBranchName,
  buildBranchUrl,
  buildPrUrl,
  buildCommitUrl,
  extractTaskKeysFromGitRef
} from './git-integration.util';

describe('git-integration.util', () => {
  it('should parse GitHub and GitLab repository URLs', () => {
    const gh = parseRepositoryUrl('https://github.com/Habeeb-Rahman-CA/bilo.git');
    expect(gh?.provider).toBe('github');
    expect(gh?.displayName).toBe('Habeeb-Rahman-CA/bilo');
    expect(buildPrUrl(gh, '#231')).toBe('https://github.com/Habeeb-Rahman-CA/bilo/pull/231');
    expect(buildCommitUrl(gh, 'a83f92d')).toBe('https://github.com/Habeeb-Rahman-CA/bilo/commit/a83f92d');

    const gl = parseRepositoryUrl('https://gitlab.com/acme/backend');
    expect(gl?.provider).toBe('gitlab');
    expect(buildPrUrl(gl, '42')).toBe('https://gitlab.com/acme/backend/-/merge_requests/42');
    expect(buildBranchUrl(gl, 'fix/BIL-104-auth')).toBe('https://gitlab.com/acme/backend/-/tree/fix/BIL-104-auth');
  });

  it('should suggest developer branch names based on task key and type', () => {
    expect(suggestBranchName('BIL-104', 'bug', 'Fix authentication bug')).toBe('fix/BIL-104-fix-authentication-bug');
    expect(suggestBranchName('BIL-120', 'story', 'Implement OAuth')).toBe('feat/BIL-120-implement-oauth');
  });

  it('should automatically extract task keys from branch names, PR titles, and commit messages', () => {
    expect(extractTaskKeysFromGitRef('fix/BIL-104-authentication')).toEqual(['BIL-104']);
    expect(extractTaskKeysFromGitRef('[BIL-104] Fix auth (closes BILO-12)')).toEqual(['BIL-104', 'BILO-12']);
    expect(extractTaskKeysFromGitRef('chore/update-deps')).toEqual([]);
  });
});
