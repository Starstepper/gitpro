import type { Commit, GitRef, GraphBranch } from '../shared/ipc';

const FIELD_SEPARATOR = '\x1f';
const RECORD_SEPARATOR = '\0';

export function parseGraphBranches(output: string): GraphBranch[] {
  const branches: GraphBranch[] = [];
  for (const line of output.split(/\r?\n/)) {
    const [hash, ref, symbolic, upstream, status = ''] = line.split('\t');
    // A remote's symbolic HEAD points to an existing tip, not a second branch.
    if (!hash || symbolic || !ref?.match(/^refs\/(heads|remotes)\//)) {
      continue;
    }
    const branch: GraphBranch = {
      hash,
      kind: ref.startsWith('refs/heads/') ? 'branch' : 'remote',
      name: ref.replace(/^refs\/(heads|remotes)\//, ''),
    };
    if (upstream?.startsWith('refs/remotes/')) {
      branch.upstream = {
        name: upstream.slice('refs/remotes/'.length),
        ahead: Number(/ahead (\d+)/.exec(status)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(status)?.[1] ?? 0),
        gone: status === 'gone',
      };
    }
    branches.push(branch);
  }
  return branches;
}

export function parseRefDecorations(rawDecorations: string): GitRef[] {
  const trimmed = rawDecorations.trim();
  if (!trimmed) {
    return [];
  }

  const refs: GitRef[] = [];
  // Git separates decorations with ", ". A comma alone is valid in a ref name.
  for (const part of trimmed.split(', ')) {
    const token = part.trim();
    if (!token) {
      continue;
    }

    if (token === 'HEAD') {
      refs.push({ name: 'HEAD', kind: 'head', isHeadTarget: true });
      continue;
    }

    const isHeadTarget = token.startsWith('HEAD -> ');
    const ref = token.replace(/^(HEAD -> |tag: )/, '');
    if (ref.startsWith('refs/heads/')) {
      const name = ref.slice('refs/heads/'.length);
      refs.push(isHeadTarget
        ? { name, kind: 'branch', isHeadTarget: true }
        : { name, kind: 'branch' });
    } else if (ref.startsWith('refs/remotes/')) {
      refs.push({ name: ref.slice('refs/remotes/'.length), kind: 'remote' });
    } else if (ref.startsWith('refs/tags/')) {
      refs.push({ name: ref.slice('refs/tags/'.length), kind: 'tag' });
    }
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
