import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ElectronAPI, RepoGetStateResult, RepoRecentResult, RepoState } from '../shared/ipc';
import { createRepositoryController } from './repositoryController';

function repo(repoPath: string): RepoState {
  return { repoPath, repoName: repoPath, branch: 'main', isDetachedHead: false, isEmptyRepo: false };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function setup() {
  type Api = ElectronAPI['repo'];
  const unsubscribe = vi.fn();
  const api = {
    getState: vi.fn<Api['getState']>().mockResolvedValue({ ok: true, repo: repo('A') }),
    getRecent: vi.fn<Api['getRecent']>().mockResolvedValue({ ok: true, repositories: [] }),
    pick: vi.fn<Api['pick']>(),
    openRecent: vi.fn<Api['openRecent']>().mockImplementation(async (path) =>
      ({ ok: true, canceled: false, repo: repo(path) })),
    setTerminalCwd: vi.fn<Api['setTerminalCwd']>().mockImplementation(async (path) =>
      ({ ok: true, repo: path === 'outside' ? null : repo(path) })),
    onChanged: vi.fn<Api['onChanged']>().mockReturnValue(unsubscribe),
  };
  const graph = { setRepo: vi.fn(), refresh: vi.fn() };
  const commands = { setRepo: vi.fn(), setRepoError: vi.fn(), setRecentRepos: vi.fn() };
  const terminal = {
    setWorkingDirectory: vi.fn(),
    onCommandEntered: vi.fn<(listener: () => void) => () => void>().mockReturnValue(unsubscribe),
  };
  const focusTarget = new EventTarget();
  const controller = createRepositoryController({
    api, commands, graph, terminal, focusTarget, showWelcome: vi.fn(), showWorkspace: vi.fn(),
  });
  const focus = () => focusTarget.dispatchEvent(new Event('focus'));
  const changed = api.onChanged.mock.calls[0][0];
  const enter = terminal.onCommandEntered.mock.calls[0][0];
  return { api, controller, graph, commands, terminal, focus, changed, enter, unsubscribe };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('repository controller', () => {
  it('shows the initial repository while recent repositories are loading', async () => {
    const { api, controller, graph, commands } = setup();
    const recent = deferred<RepoRecentResult>();
    api.getRecent.mockReturnValueOnce(recent.promise);
    await controller.initialize();
    expect(graph.setRepo).toHaveBeenCalledWith(repo('A'));
    expect(commands.setRecentRepos).not.toHaveBeenCalled();
    recent.resolve({ ok: true, repositories: [repo('A'), repo('B')] });
    await vi.waitFor(() => expect(commands.setRecentRepos).toHaveBeenCalledWith([repo('A'), repo('B')]));
  });

  it('shares one status and graph refresh for Enter, focus and a watcher signal', async () => {
    vi.useFakeTimers();
    const { api, controller, enter, focus, changed, graph } = setup();
    await controller.openRecent('A');
    enter();
    focus();
    vi.advanceTimersByTime(200);
    changed();
    await vi.advanceTimersByTimeAsync(500);
    expect(api.getState).toHaveBeenCalledOnce();
    expect(graph.refresh).toHaveBeenCalledOnce();
  });

  it('clears graph and commands when leaving A during a status read', async () => {
    const { api, controller, graph, commands, changed } = setup();
    await controller.initialize();
    const a = deferred<RepoGetStateResult>();
    api.getState.mockReturnValueOnce(a.promise);
    vi.useFakeTimers();
    changed();
    vi.advanceTimersByTime(75);
    expect(api.getState).toHaveBeenCalled();
    await controller.syncTerminal('outside');
    a.resolve({ ok: true, repo: repo('A') });
    await vi.advanceTimersByTimeAsync(0);
    expect(graph.setRepo).toHaveBeenLastCalledWith(null);
    expect(commands.setRepo).toHaveBeenLastCalledWith(null);
    expect(graph.refresh).not.toHaveBeenCalled();
    changed();
    expect(api.getState).toHaveBeenCalledTimes(2);
  });

  it('follows the latest active terminal without restarting it', async () => {
    const { api, controller, graph, commands, terminal } = setup();
    const a = deferred<RepoGetStateResult>();
    api.setTerminalCwd.mockReturnValueOnce(a.promise);
    const pending = controller.syncTerminal('A');
    await controller.syncTerminal('B');
    a.resolve({ ok: true, repo: repo('A') });
    await pending;
    await controller.syncTerminal('B');
    expect(graph.setRepo.mock.calls).toEqual([[repo('B')]]);
    expect(graph.refresh).toHaveBeenCalledOnce();
    expect(commands.setRepo).toHaveBeenLastCalledWith(repo('B'));
    expect(terminal.setWorkingDirectory).not.toHaveBeenCalled();
  });

  it('ignores late status and recent list errors from A after opening B', async () => {
    const { api, controller, commands, changed, terminal } = setup();
    const recent = deferred<RepoRecentResult>();
    const a = deferred<RepoGetStateResult>();
    api.getRecent.mockReturnValueOnce(recent.promise);
    await controller.openRecent('A');
    api.getState.mockReturnValueOnce(a.promise);
    vi.useFakeTimers();
    changed();
    vi.advanceTimersByTime(75);
    expect(api.getState).toHaveBeenCalled();
    await controller.openRecent('B');
    a.resolve({ ok: false, error: 'status A' });
    recent.resolve({ ok: false, error: 'list A' });
    await vi.advanceTimersByTimeAsync(0);
    expect(commands.setRepoError).not.toHaveBeenCalled();
    expect(commands.setRepo).toHaveBeenLastCalledWith(repo('B'));
    expect(terminal.setWorkingDirectory).toHaveBeenLastCalledWith('B');
  });

  it('does not open a picked folder after switching terminals', async () => {
    const { api, controller, graph, terminal } = setup();
    const pick = deferred<Awaited<ReturnType<typeof api.pick>>>();
    api.pick.mockReturnValueOnce(pick.promise);
    const pending = controller.pick();
    await controller.syncTerminal('B');
    pick.resolve({ ok: true, canceled: false, repo: repo('A') });
    await pending;
    expect(terminal.setWorkingDirectory).not.toHaveBeenCalled();
    expect(graph.setRepo.mock.calls).toEqual([[repo('B')]]);
  });

  it('disables stale commands and resumes the terminal switch if the picker is canceled', async () => {
    const { api, controller, graph, commands } = setup();
    await controller.openRecent('A');
    const slow = deferred<RepoGetStateResult>();
    api.setTerminalCwd.mockReturnValueOnce(slow.promise);
    const pending = controller.syncTerminal('B');
    expect(commands.setRepo).toHaveBeenLastCalledWith(null);
    api.pick.mockResolvedValueOnce({ ok: true, canceled: true });
    await controller.pick();
    slow.resolve({ ok: false, error: 'superseded' });
    await pending;
    expect(graph.setRepo).toHaveBeenLastCalledWith(repo('B'));
    expect(commands.setRepo).toHaveBeenLastCalledWith(repo('B'));
    expect(commands.setRepoError).not.toHaveBeenCalled();
  });

  it('ignores a rejected status request from a previous selection', async () => {
    const { api, controller, commands, changed } = setup();
    await controller.openRecent('A');
    let reject!: (error: Error) => void;
    api.getState.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    vi.useFakeTimers();
    changed();
    vi.advanceTimersByTime(75);
    expect(api.getState).toHaveBeenCalled();
    await controller.openRecent('B');
    reject(new Error('IPC error in A'));
    await vi.advanceTimersByTimeAsync(0);
    expect(commands.setRepoError).not.toHaveBeenCalled();
  });

  it('reads again for Git changes during a focus refresh and displays the new branch', async () => {
    vi.useFakeTimers();
    const { api, controller, graph, commands, changed, focus } = setup();
    await controller.openRecent('A');
    const read = deferred<RepoGetStateResult>();
    const next = { ...repo('A'), branch: 'feature' };
    api.getState.mockReturnValueOnce(read.promise).mockResolvedValueOnce({ ok: true, repo: next });
    focus();
    vi.advanceTimersByTime(250);
    changed();
    changed();
    expect(api.getState).toHaveBeenCalledOnce();
    read.resolve({ ok: true, repo: repo('A') });
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getState).toHaveBeenCalledTimes(2);
    expect(graph.refresh).toHaveBeenCalledOnce();
    expect(graph.setRepo).toHaveBeenLastCalledWith(next);
    expect(commands.setRepo).toHaveBeenLastCalledWith(next);
  });

  it('debounces Enter and cancels timers on switch and destroy', async () => {
    vi.useFakeTimers();
    const { api, controller, enter, focus, unsubscribe } = setup();
    await controller.openRecent('A');
    enter();
    vi.advanceTimersByTime(200);
    enter();
    vi.advanceTimersByTime(299);
    expect(api.getState).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.getState).toHaveBeenCalledOnce();
    enter();
    await controller.syncTerminal('B');
    vi.advanceTimersByTime(300);
    enter();
    controller.destroy();
    focus();
    vi.advanceTimersByTime(300);
    expect(api.getState).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
