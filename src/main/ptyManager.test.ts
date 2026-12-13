import * as pty from 'node-pty';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PtyManager } from './ptyManager';

const spawnMock = vi.hoisted(() => vi.fn());

vi.mock('node-pty', () => ({ spawn: spawnMock }));

function createMockPty(): ReturnType<typeof pty.spawn> {
  return {
    onData: vi.fn(() => ({ dispose: vi.fn() })),
    onExit: vi.fn(() => ({ dispose: vi.fn() })),
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
  } as unknown as ReturnType<typeof pty.spawn>;
}

describe('PtyManager', () => {
  beforeEach(() => {
    vi.mocked(pty.spawn).mockReset();
  });

  it('keeps input, resize, and cleanup isolated to each terminal session', () => {
    const first = createMockPty();
    const second = createMockPty();
    vi.mocked(pty.spawn).mockReturnValueOnce(first).mockReturnValueOnce(second);
    const manager = new PtyManager();
    const callbacks = { onData: vi.fn(), onExit: vi.fn() };

    manager.start('first', 'bash.exe', 80, 24, callbacks);
    manager.start('second', 'bash.exe', 80, 24, callbacks);
    manager.write('first', 'echo first');
    manager.resize('second', 100, 30);

    expect(first.write).toHaveBeenCalledWith('echo first');
    expect(second.write).not.toHaveBeenCalled();
    expect(first.resize).not.toHaveBeenCalled();
    expect(second.resize).toHaveBeenCalledWith(100, 30);

    manager.stop('first');
    manager.write('first', 'ignored');
    expect(first.kill).toHaveBeenCalledOnce();
    expect(first.write).toHaveBeenCalledTimes(1);

    manager.dispose();
    expect(second.kill).toHaveBeenCalledOnce();
  });
});
