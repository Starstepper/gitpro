import type { GraphBranch } from '../../shared/ipc';

function describeUpstream(branch: GraphBranch): string {
  const upstream = branch.upstream;
  if (!upstream) {
    return 'No remote upstream';
  }
  const { ahead, behind, name, gone } = upstream;
  const counts = [ahead ? `↑${ahead}` : '', behind ? `↓${behind}` : ''].filter(Boolean);
  return `${gone ? 'Gone' : counts.join(' ') || 'In sync'} · ${name}`;
}

export function createBranchBar(onJump: (hash: string) => void, onCancel: () => void) {
  const element = document.createElement('div');
  element.className = 'graph-branches';
  element.hidden = true;

  const picker = document.createElement('label');
  picker.className = 'graph-branches__picker';
  picker.title = 'Jump to a branch in the graph without checking it out';
  const local = document.createElement('span');
  local.className = 'graph-branches__local';
  const remote = document.createElement('span');
  remote.className = 'graph-branches__remote';
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Jump to branch in graph');
  picker.append(local, remote, '▾', select);

  const status = document.createElement('span');
  status.className = 'graph-branches__status';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'graph-pane__btn';
  cancel.textContent = 'Cancel jump';
  cancel.hidden = true;
  element.append(picker, status, cancel);

  function jump(): void {
    const hash = select.value;
    select.selectedIndex = 0;
    if (hash) {
      onJump(hash);
    }
  }

  select.addEventListener('change', jump);
  cancel.addEventListener('click', onCancel);

  return {
    element,
    update(branches: readonly GraphBranch[], current: string | null): void {
      element.hidden = !branches.length;
      const placeholder = new Option('Jump to branch', '');
      placeholder.hidden = true;
      select.replaceChildren(placeholder);
      const locals = document.createElement('optgroup');
      locals.label = 'Local';
      const remotes = document.createElement('optgroup');
      remotes.label = 'Remote';
      let currentBranch: GraphBranch | undefined;
      for (const branch of branches) {
        const { hash, name, kind } = branch;
        if (kind === 'remote') {
          remotes.append(new Option(`${name}  ·  ${hash.slice(0, 7)}`, hash));
        } else {
          const option = new Option(`${name}  ·  ${describeUpstream(branch)}`, hash);
          if (current === name) {
            currentBranch = branch;
            option.text = `● ${option.text}`;
            locals.prepend(option);
          } else {
            locals.append(option);
          }
        }
      }
      local.textContent = `${locals.childElementCount} local`;
      remote.textContent = `${remotes.childElementCount} remote`;
      if (locals.childElementCount) select.append(locals);
      if (remotes.childElementCount) select.append(remotes);
      status.textContent = currentBranch ? describeUpstream(currentBranch) : '';
      status.title = currentBranch
        ? `${currentBranch.name} · ${status.textContent}\n↑ commits ahead · ↓ commits behind`
        : '';
    },
    setBusy(loading: boolean, jumping: boolean): void {
      select.disabled = loading || jumping;
      cancel.hidden = !jumping;
      status.hidden = jumping;
    },
    destroy(): void {
      select.removeEventListener('change', jump);
      cancel.removeEventListener('click', onCancel);
      element.remove();
    },
  };
}
