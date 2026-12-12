import { describe, expect, it } from 'vitest';
import { addRecentRepository, MAX_RECENT_REPOSITORIES } from './recentRepositories';

describe('addRecentRepository', () => {
  it('moves a repository to the front without case-insensitive duplicates', () => {
    const result = addRecentRepository(
      ['C:\\Repos\\First', 'C:\\Repos\\Second'],
      'c:\\repos\\first',
    );

    expect(result).toEqual(['c:\\repos\\first', 'C:\\Repos\\Second']);
  });

  it('keeps only the ten most recently opened repositories', () => {
    const repositories = Array.from(
      { length: MAX_RECENT_REPOSITORIES },
      (_, index) => `C:\\Repos\\${index}`,
    );

    const result = addRecentRepository(repositories, 'C:\\Repos\\New');

    expect(result).toHaveLength(MAX_RECENT_REPOSITORIES);
    expect(result[0]).toBe('C:\\Repos\\New');
    expect(result).not.toContain('C:\\Repos\\9');
  });
});
