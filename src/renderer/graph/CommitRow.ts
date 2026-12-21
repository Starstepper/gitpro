import type { Commit } from '../../shared/ipc';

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

  const refs = document.createElement('span');
  refs.className = 'commit-row__refs';
  for (const ref of commit.refs) {
    const chip = document.createElement('span');
    chip.className = `commit-row__ref commit-row__ref--${ref.kind}`;
    if (ref.isHeadTarget) {
      chip.classList.add('commit-row__ref--head');
    }
    chip.textContent = ref.kind === 'head' ? 'HEAD' : ref.name;
    chip.title = ref.isHeadTarget ? `${ref.name} (HEAD)` : ref.name;
    refs.appendChild(chip);
  }
  subjectWrap.append(subject, refs);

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
