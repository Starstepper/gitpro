import type { Terminal } from '@xterm/xterm';
import { afterEach, expect, it, vi } from 'vitest';
import { createTerminalSession } from './terminalSession';

afterEach(() => vi.unstubAllGlobals());

it('skips a redundant startup prompt and follows a different Git Bash directory', async () => {
  const registerOscHandler = vi.fn((_code: number, _handler: (uri: string) => boolean) =>
    ({ dispose: vi.fn() }));
  const terminal = { parser: { registerOscHandler } } as unknown as Terminal;
  const api = {
    start: vi.fn().mockResolvedValue({ ok: true, shellPath: 'bash' }),
    stop: vi.fn(),
    onData: vi.fn(() => vi.fn()),
    onExit: vi.fn(() => vi.fn()),
  };
  vi.stubGlobal('window', { electronAPI: { terminal: api } });
  const changed = vi.fn();
  const session = createTerminalSession(terminal, {
    sessionId: 'test',
    onWorkingDirectoryChange: changed,
  });
  const prompt = registerOscHandler.mock.calls[0][1];
  session.setWorkingDirectory('C:\\Repos\\A');
  await session.start(80, 24);
  prompt('file:///c:/repos/A');
  expect(changed).not.toHaveBeenCalled();
  prompt('file:///C:/repos/B');
  prompt('file:///C:/repos/B');
  expect(changed.mock.calls).toEqual([['C:\\repos\\B']]);
  session.setWorkingDirectory('C:\\Repos\\C');
  await session.start(80, 24);
  prompt('file:///C:/repos/B');
  expect(changed).toHaveBeenCalledTimes(2);
  session.destroy();
});
