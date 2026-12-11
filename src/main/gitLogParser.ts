import type { Commit, GitRef } from '../shared/ipc';

const FIELD_SEPARATOR = '\x1f';
const RECORD_SEPARATOR = '\0';

export function parseRefDecorations(rawDecorations: string): GitRef[] {
  const trimmed = rawDecorations.trim();
  if (!trimmed) {
    return [];
  }

  const refs: GitRef[] = [];
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) {
      continue;
    }

    if (token === 'HEAD') {
      refs.push({ name: 'HEAD', kind: 'head', isHeadTarget: true });
      continue;
    }

    if (token.startsWith('HEAD -> ')) {
      const target = token.slice('HEAD -> '.length).trim();
      if (target) {
        refs.push({ name: target, kind: 'branch', isHeadTarget: true });
      }
      continue;
    }

    if (token.startsWith('tag: ')) {
      const tagName = token.slice('tag: '.length).trim();
      if (tagName) {
        refs.push({ name: tagName, kind: 'tag' });
      }
      continue;
    }

    if (token.includes('/')) {
      refs.push({ name: token, kind: 'remote' });
      continue;
    }

    refs.push({ name: token, kind: 'branch' });
  }

  return refs;
}

export function parseGitLogOutput(rawOutput: string): Commit[] {
  if (!rawOutput) {
    return [];
  }

  const records = rawOutput.split(RECORD_SEPARATOR);
  const commits: Commit[] = [];

  for (const record of records) {
    const cleaned = record.replace(/^\r?\n+/, '');
    if (!cleaned) {
      continue;
    }

    const fields = cleaned.split(FIELD_SEPARATOR);
    if (fields.length < 7) {
      continue;
    }

    const [
      hash,
      rawParents,
      authorName,
      authorEmail,
      authorDate,
      rawDecorations,
      ...subjectParts
    ] = fields;

    if (!hash) {
      continue;
    }

    const parents = rawParents ? rawParents.split(' ').filter(Boolean) : [];
    const subject = subjectParts.join(FIELD_SEPARATOR);

    commits.push({
      hash,
      shortHash: hash.slice(0, 7),
      parents,
      authorName,
      authorEmail,
      authorDate,
      refs: parseRefDecorations(rawDecorations),
      subject,
    });
  }

  return commits;
}
