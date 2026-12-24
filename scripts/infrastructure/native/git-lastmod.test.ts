import { describe, expect, it } from 'vitest';
import { parseGitLastModifiedOutput } from './git-lastmod';

describe('git lastmod parser', () => {
  it('returns latest commit date only for files modified after their initial commit', () => {
    const logOutput = [
      '__COMMIT__2026-12-24T02:00:00Z',
      'content/stocks/us-stock-mu.md',
      '',
      '__COMMIT__2026-12-20T03:35:00Z',
      'content/stocks/us-stock-mu.md',
      'content/earnings/old-article.md',
    ].join('\n');

    const map = parseGitLastModifiedOutput(logOutput);
    expect(map.get('content/stocks/us-stock-mu.md')?.toISOString()).toBe('2026-12-24T02:00:00.000Z');
    expect(map.has('content/earnings/old-article.md')).toBe(false);
  });
});
