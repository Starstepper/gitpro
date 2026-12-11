import fs from 'fs';
import os from 'os';
import * as pty from 'node-pty';
import type { TerminalExitEvent } from '../shared/ipc';

export interface PtyCallbacks {
  onData(data: string): void;
  onExit(event: TerminalExitEvent): void;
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
  private ptyProcess: pty.IPty | null = null;
  private dataDisposable: pty.IDisposable | null = null;
  private exitDisposable: pty.IDisposable | null = null;

  start(
    shellPath: string,
    cols: number,
    rows: number,
    callbacks: PtyCallbacks,
    cwd?: string,
  ): void {
    this.dispose();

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

    this.ptyProcess = spawned;
    this.dataDisposable = spawned.onData((data) => {
      callbacks.onData(data);
    });
    this.exitDisposable = spawned.onExit(({ exitCode, signal }) => {
      if (this.ptyProcess === spawned) {
        this.cleanupReferences();
      }
      callbacks.onExit({ exitCode, signal });
    });
  }

  write(data: string): void {
    this.ptyProcess?.write(data);
  }

  resize(cols: number, rows: number): void {
    if (!this.ptyProcess) {
      return;
    }
    const safeCols = Math.max(1, Math.floor(cols));
    const safeRows = Math.max(1, Math.floor(rows));
    this.ptyProcess.resize(safeCols, safeRows);
  }

  dispose(): void {
    const active = this.ptyProcess;
    this.cleanupReferences();
    if (active) {
      try {
        active.kill();
      } catch {
        // Ignore errors if the PTY has already exited.
      }
    }
  }

  private cleanupReferences(): void {
    this.dataDisposable?.dispose();
    this.exitDisposable?.dispose();
    this.dataDisposable = null;
    this.exitDisposable = null;
    this.ptyProcess = null;
  }
}
