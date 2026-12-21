import type { Commit, GitRef } from '../../shared/ipc';

const refNames = { branch: 'Local', remote: 'Remote', head: 'Detached', tag: 'Tag' };

function refPriority(ref: GitRef): number {
  if (ref.isHeadTarget) return 0;
  if (ref.kind === 'branch') return 1;
  return ref.kind === 'remote' ? 2 : 3;
}

function refIcon(kind: GitRef['kind']): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', kind === 'remote'
    ? 'M4 13a3 3 0 0 1-.7-5.9A4.5 4.5 0 0 1 12 6a3.5 3.5 0 0 1 0 7Z'
    : 'M4 2v9m0 0a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm0-1c0-4 8 0 8-5m0-4a2 2 0 1 0 0 4 2 2 0 1 0 0-4Z');
  svg.append(path);
  return svg;
}

function createRefLabels(decorations: GitRef[]): HTMLSpanElement {
  const refs = document.createElement('span');
  refs.className = 'commit-row__refs';
  const ordered = [...decorations].sort((a, b) => refPriority(a) - refPriority(b));
  const labels = ordered.map(ref =>
    `${refNames[ref.kind]} · ${ref.name}${ref.isHeadTarget ? ' (HEAD)' : ''}`);
  refs.title = labels.join('\n');
  // Keep both a local and a remote label visible when several tips coincide.
  const visible = ordered.slice(0, 2);
  if (visible[1]?.kind === 'branch') {
    visible[1] = ordered.find(ref => ref.kind === 'remote') ?? visible[1];
  }
  for (const ref of visible) {
    const chip = document.createElement('span');
    chip.className = `commit-row__ref commit-row__ref--${ref.kind}`;
    if (ref.isHeadTarget) {
      chip.classList.add('commit-row__ref--head');
    }
    if (ref.kind === 'branch' || ref.kind === 'remote') {
      chip.append(refIcon(ref.kind));
    }
    const name = document.createElement('span');
    name.textContent = ref.name;
    chip.append(name);
    refs.appendChild(chip);
  }
  if (ordered.length > 2) {
    const extra = document.createElement('span');
    extra.className = 'commit-row__more-refs';
    extra.textContent = `+${ordered.length - 2}`;
    refs.append(extra);
  }
  return refs;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function formatCommitDate(isoDate: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? isoDate : dateFormatter.format(date);
}

export function createCommitRow(
  commit: Commit,
  activateCommitRow: (commit: Commit) => void,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'commit-row';
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  row.setAttribute(
    'aria-label',
    `Copy hash for ${commit.subject || 'commit'}`,
  );
  const isHead = commit.refs.some((ref) => ref.isHeadTarget);
  if (isHead) {
    row.classList.add('commit-row--head');
    row.setAttribute('aria-current', 'true');
  }

  const subjectWrap = document.createElement('div');
  subjectWrap.className = 'commit-row__subject-wrap';

  const subject = document.createElement('span');
  subject.className = 'commit-row__subject';
  subject.textContent = commit.subject || '(no commit message)';
  subject.title = commit.subject;

  if (commit.refs.length) {
    const refs = createRefLabels(commit.refs);
    row.setAttribute('aria-label', `${refs.title.replaceAll('\n', ', ')}. Copy hash for ${commit.subject || 'commit'}`);
    subjectWrap.append(refs);
  }
  subjectWrap.append(subject);

  const author = document.createElement('span');
  author.className = 'commit-row__author';
  author.textContent = commit.authorName;
  author.title = commit.authorEmail
    ? `${commit.authorName} <${commit.authorEmail}>`
    : commit.authorName;

  const date = document.createElement('span');
  date.className = 'commit-row__date';
  date.textContent = formatCommitDate(commit.authorDate);
  date.title = commit.authorDate;

  const hash = document.createElement('span');
  hash.className = 'commit-row__hash';
  hash.textContent = commit.shortHash;
  hash.title = commit.hash;

  row.append(subjectWrap, author, date, hash);
  row.addEventListener('click', () => activateCommitRow(commit));
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activateCommitRow(commit);
    }
  });
  return row;
}
