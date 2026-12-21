import { describe, expect, it } from 'vitest';
import { parseGitLogOutput, parseGraphBranches, parseRefDecorations } from './gitLogParser';

it('distinguishes synced, missing and unconfigured upstreams and skips symbolic aliases', () => {
  expect(parseGraphBranches([
    'a\trefs/heads/feature/ui\t\trefs/remotes/team/feature/ui\t',
    'a\trefs/remotes/team/HEAD\trefs/remotes/team/feature/ui\t\t',
    'a\trefs/remotes/team/feature/ui\t\t\t',
    'b\trefs/heads/old\t\trefs/remotes/team/old\tgone',
    'c\trefs/heads/local\t\t\t',
  ].join('\r\n'))).toEqual([
    { hash: 'a', name: 'feature/ui', kind: 'branch',
      upstream: { name: 'team/feature/ui', ahead: 0, behind: 0, gone: false } },
    { hash: 'a', name: 'team/feature/ui', kind: 'remote' },
    { hash: 'b', name: 'old', kind: 'branch',
      upstream: { name: 'team/old', ahead: 0, behind: 0, gone: true } },
    { hash: 'c', name: 'local', kind: 'branch' },
  ]);
});

const F = '\x1f';
const Z = '\0';

describe('parseRefDecorations', () => {
  it('returns empty array for empty string', () => {
    expect(parseRefDecorations('')).toEqual([]);
    expect(parseRefDecorations('   ')).toEqual([]);
  });

  it('parses HEAD target, local branches, remotes, and tags', () => {
    expect(
      parseRefDecorations(
        'HEAD -> refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/HEAD, ' +
        'tag: refs/tags/v1.2.0, refs/heads/feature/x, refs/remotes/origin/feature/x',
      ),
    ).toEqual([
      { name: 'main', kind: 'branch', isHeadTarget: true },
      { name: 'origin/main', kind: 'remote' },
      { name: 'origin/HEAD', kind: 'remote' },
      { name: 'v1.2.0', kind: 'tag' },
      { name: 'feature/x', kind: 'branch' },
      { name: 'origin/feature/x', kind: 'remote' },
    ]);
  });

  it('parses detached HEAD', () => {
    expect(parseRefDecorations('HEAD, tag: refs/tags/release-1')).toEqual([
      { name: 'HEAD', kind: 'head', isHeadTarget: true },
      { name: 'release-1', kind: 'tag' },
    ]);
  });

  it('keeps commas inside ref names', () => {
    expect(parseRefDecorations('refs/heads/feature/a,b, refs/tags/release/1')).toEqual([
      { name: 'feature/a,b', kind: 'branch' },
      { name: 'release/1', kind: 'tag' },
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
      'HEAD -> refs/heads/master, refs/remotes/origin/master',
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
