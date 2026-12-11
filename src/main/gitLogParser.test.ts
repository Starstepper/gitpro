import { describe, expect, it } from 'vitest';
import { parseGitLogOutput, parseRefDecorations } from './gitLogParser';

const F = '\x1f';
const Z = '\0';

describe('parseRefDecorations', () => {
  it('returns empty array for empty string', () => {
    expect(parseRefDecorations('')).toEqual([]);
    expect(parseRefDecorations('   ')).toEqual([]);
  });

  it('parses HEAD target, local branches, remotes, and tags', () => {
    expect(
      parseRefDecorations('HEAD -> main, origin/main, origin/HEAD, tag: v1.2.0, feature/x'),
    ).toEqual([
      { name: 'main', kind: 'branch', isHeadTarget: true },
      { name: 'origin/main', kind: 'remote' },
      { name: 'origin/HEAD', kind: 'remote' },
      { name: 'v1.2.0', kind: 'tag' },
      { name: 'feature/x', kind: 'remote' },
    ]);
  });

  it('parses detached HEAD', () => {
    expect(parseRefDecorations('HEAD, tag: release-1')).toEqual([
      { name: 'HEAD', kind: 'head', isHeadTarget: true },
      { name: 'release-1', kind: 'tag' },
    ]);
  });
});

describe('parseGitLogOutput', () => {
  it('returns empty array for empty output', () => {
    expect(parseGitLogOutput('')).toEqual([]);
  });

  it('parses linear, merge, and root commits from -z output', () => {
    const mergeCommit = [
      'aaaa111122223333444455556666777788889999',
      'bbbb111122223333444455556666777788889999 cccc111122223333444455556666777788889999',
      'Alice Example',
      'alice@example.com',
      '2026-12-11T20:00:00+01:00',
      'HEAD -> master, origin/master',
      'Merge branch feature',
    ].join(F);

    const rootCommit = [
      'dddd111122223333444455556666777788889999',
      '',
      'Bob Example',
      'bob@example.com',
      '2026-12-10T10:00:00+01:00',
      '',
      'Initial commit: UTF-8 Göm feltexten',
    ].join(F);

    const raw = `${mergeCommit}${Z}${rootCommit}${Z}`;
    const commits = parseGitLogOutput(raw);

    expect(commits).toHaveLength(2);
    expect(commits[0]).toEqual({
      hash: 'aaaa111122223333444455556666777788889999',
      shortHash: 'aaaa111',
      parents: [
        'bbbb111122223333444455556666777788889999',
        'cccc111122223333444455556666777788889999',
      ],
      authorName: 'Alice Example',
      authorEmail: 'alice@example.com',
      authorDate: '2026-12-11T20:00:00+01:00',
      refs: [
        { name: 'master', kind: 'branch', isHeadTarget: true },
        { name: 'origin/master', kind: 'remote' },
      ],
      subject: 'Merge branch feature',
    });

    expect(commits[1]).toEqual({
      hash: 'dddd111122223333444455556666777788889999',
      shortHash: 'dddd111',
      parents: [],
      authorName: 'Bob Example',
      authorEmail: 'bob@example.com',
      authorDate: '2026-12-10T10:00:00+01:00',
      refs: [],
      subject: 'Initial commit: UTF-8 Göm feltexten',
    });
  });
});
