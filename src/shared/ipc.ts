export const IPC_CHANNELS = {
  TERMINAL_START: 'terminal:start',
  TERMINAL_STOP: 'terminal:stop',
  TERMINAL_INPUT: 'terminal:input',
  TERMINAL_RESIZE: 'terminal:resize',
  TERMINAL_DATA: 'terminal:data',
  TERMINAL_EXIT: 'terminal:exit',
  TERMINAL_SET_SHELL_PATH: 'terminal:set-shell-path',
  REPO_PICK: 'repo:pick',
  REPO_GET_STATE: 'repo:get-state',
  REPO_GET_RECENT: 'repo:get-recent',
  REPO_OPEN_RECENT: 'repo:open-recent',
  REPO_SET_TERMINAL_CWD: 'repo:set-terminal-cwd',
  REPO_CHANGED: 'repo:changed',
  GIT_LOG: 'git:log',
  GIT_COMMIT_DETAILS: 'git:commit-details',
  GIT_BRANCHES: 'git:branches',
  GIT_DELETE_BRANCH: 'git:delete-branch',
  GIT_REMOTE_BRANCHES: 'git:remote-branches',
  APP_SHOW_ABOUT: 'app:show-about',
  APP_SPLIT_TERMINAL: 'app:split-terminal',
  APP_TOGGLE_GRAPH: 'app:toggle-graph',
  APP_GRAPH_VISIBILITY_CHANGED: 'app:graph-visibility-changed',
} as const;

export type TerminalSplitDirection = 'vertical' | 'horizontal';

export interface TerminalStartOptions {
  sessionId: string;
  cols: number;
  rows: number;
  cwd?: string;
}

export type TerminalStartResult =
  | { ok: true; shellPath: string }
  | {
      ok: false;
      error: string;
      configuredPath?: string;
      searchedPaths: string[];
    };

export interface TerminalSetShellPathResult {
  ok: boolean;
  error?: string;
}

export interface TerminalExitEvent {
  sessionId: string;
  exitCode: number;
  signal?: number;
}

export interface TerminalDataEvent {
  sessionId: string;
  data: string;
}

export interface RepoState {
  repoPath: string;
  repoName: string;
  branch: string | null;
  isDetachedHead: boolean;
  isEmptyRepo: boolean;
}

export type RepoPickResult =
  | { ok: true; canceled: true }
  | { ok: true; canceled: false; repo: RepoState }
  | { ok: false; error: string };

export type RepoGetStateResult =
  | { ok: true; repo: RepoState | null }
  | { ok: false; error: string };

export type RepoRecentResult =
  | { ok: true; repositories: RepoState[] }
  | { ok: false; error: string };

export interface GitRef {
  name: string;
  kind: 'head' | 'branch' | 'remote' | 'tag';
  isHeadTarget?: boolean;
}

export interface GraphBranch {
  name: string;
  kind: 'branch' | 'remote';
  hash: string;
  upstream?: {
    name: string;
    ahead: number;
    behind: number;
    gone: boolean;
  };
}

export interface Commit {
  hash: string;
  shortHash: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  authorDate: string;
  refs: GitRef[];
  subject: string;
}

export interface GitLogRequest {
  repoPath: string;
  limit?: number;
  skip?: number;
}

export interface GitCommitDetailsRequest {
  repoPath: string;
  hash: string;
}

export type GitCommitDetailsResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

export type GitLogResult =
  | {
      ok: true;
      commits: Commit[];
      /** All branch tips, including those outside the first page. */
      branches?: GraphBranch[];
      hasMore: boolean;
      isEmptyRepo: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export type GitRemoteBranchesResult =
  | { ok: true; branches: string[] }
  | { ok: false; error: string };

export interface GitBranches {
  local: string[];
  remote: string[];
}

export type GitBranchesResult =
  | { ok: true; branches: GitBranches }
  | { ok: false; error: string };

export type GitDeleteBranchResult =
  | { ok: true }
  | { ok: false; error: string };

export interface ElectronAPI {
  app: {
    onShowAbout(listener: () => void): () => void;
    onSplitTerminal(listener: (direction: TerminalSplitDirection) => void): () => void;
    onToggleGraph(listener: () => void): () => void;
    reportGraphVisibility(visible: boolean): void;
  };
  terminal: {
    start(options: TerminalStartOptions): Promise<TerminalStartResult>;
    stop(sessionId: string): void;
    setShellPath(shellPath: string | null): Promise<TerminalSetShellPathResult>;
    sendInput(sessionId: string, data: string): void;
    resize(sessionId: string, cols: number, rows: number): void;
    onData(listener: (event: TerminalDataEvent) => void): () => void;
    onExit(listener: (event: TerminalExitEvent) => void): () => void;
  };
  repo: {
    pick(): Promise<RepoPickResult>;
    getState(): Promise<RepoGetStateResult>;
    getRecent(): Promise<RepoRecentResult>;
    openRecent(repoPath: string): Promise<RepoPickResult>;
    setTerminalCwd(cwd: string): Promise<RepoGetStateResult>;
    onChanged(listener: () => void): () => void;
  };
  git: {
    getLog(request: GitLogRequest): Promise<GitLogResult>;
    getCommitDetails(request: GitCommitDetailsRequest): Promise<GitCommitDetailsResult>;
    getBranches(repoPath: string): Promise<GitBranchesResult>;
    deleteBranch(repoPath: string, branch: string): Promise<GitDeleteBranchResult>;
    getRemoteBranches(repoPath: string): Promise<GitRemoteBranchesResult>;
  };
}
