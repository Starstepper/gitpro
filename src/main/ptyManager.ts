import fs from 'fs';
import os from 'os';
import * as pty from 'node-pty';
import type { TerminalExitEvent } from '../shared/ipc';

export interface PtyCallbacks {
  onData(data: string): void;
  onExit(event: TerminalExitEvent): void;
}

interface PtySession {
  process: pty.IPty;
  dataDisposable: pty.IDisposable;
  exitDisposable: pty.IDisposable;
}

function addWorkingDirectoryPromptHook(env: Record<string, string>): void {
  const reportWorkingDirectory = [
    '__gtt_report_cwd() {',
    'local path',
    'path="$(cygpath -am "$PWD")" || return',
    'path="${path//%/%25}"',
    'path="${path// /%20}"',
    'path="${path//#/%23}"',
    'path="${path//\\?/%3F}"',
    `printf '\\033]7;file:///%s\\007' "$path"`,
    '}',
    '__gtt_report_cwd',
  ].join('\n');
  const existingPromptCommand = env['PROMPT_COMMAND'];
  env['PROMPT_COMMAND'] = existingPromptCommand
    ? `${reportWorkingDirectory}; ${existingPromptCommand}`
    : reportWorkingDirectory;
}

function resolveInitialCwd(cwd?: string): string {
  if (cwd) {
    try {
      if (fs.statSync(cwd).isDirectory()) {
        return cwd;
      }
    } catch {
      // Fall back to home directory if the provided directory is inaccessible.
    }
  }
  return os.homedir();
}

export class PtyManager {
  private readonly sessions = new Map<string, PtySession>();

  start(
    sessionId: string,
    shellPath: string,
    cols: number,
    rows: number,
    callbacks: PtyCallbacks,
    cwd?: string,
  ): void {
    this.stop(sessionId);

    const safeCols = Math.max(1, Math.floor(cols));
    const safeRows = Math.max(1, Math.floor(rows));

    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (typeof value === 'string') {
        env[key] = value;
      }
    }
    env['TERM'] = 'xterm-256color';
    env['COLORTERM'] = 'truecolor';
    addWorkingDirectoryPromptHook(env);

    const spawned = pty.spawn(shellPath, ['--login', '-i'], {
      name: 'xterm-256color',
      cols: safeCols,
      rows: safeRows,
      cwd: resolveInitialCwd(cwd),
      env,
      useConpty: true,
    });

    const session: PtySession = {
      process: spawned,
      dataDisposable: spawned.onData((data) => {
        callbacks.onData(data);
      }),
      exitDisposable: spawned.onExit(({ exitCode, signal }) => {
        if (this.sessions.get(sessionId) === session) {
          this.cleanupSession(sessionId, session);
        }
        callbacks.onExit({ sessionId, exitCode, signal });
      }),
    };
    this.sessions.set(sessionId, session);
  }

  write(sessionId: string, data: string): void {
    this.sessions.get(sessionId)?.process.write(data);
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }
    const safeCols = Math.max(1, Math.floor(cols));
    const safeRows = Math.max(1, Math.floor(rows));
    session.process.resize(safeCols, safeRows);
  }

  stop(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }
    this.cleanupSession(sessionId, session);
    try {
      session.process.kill();
    } catch {
      // Ignore errors if the PTY has already exited.
    }
  }

  dispose(): void {
    for (const sessionId of this.sessions.keys()) {
      this.stop(sessionId);
    }
  }

  private cleanupSession(sessionId: string, session: PtySession): void {
    if (this.sessions.get(sessionId) === session) {
      this.sessions.delete(sessionId);
    }
    session.dataDisposable.dispose();
    session.exitDisposable.dispose();
  }
}
