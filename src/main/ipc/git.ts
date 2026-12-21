import { ipcMain } from 'electron';
import {
  IPC_CHANNELS,
  type GitCommitDetailsRequest,
  type GitLogRequest,
  type GitLogResult,
} from '../../shared/ipc';
import {
  deleteGitBranch,
  readGitBranches,
  readGitCommitDetails,
  readGitLog,
  readRemoteBranches,
} from '../gitRunner';

export function registerGitIpc(): void {
  ipcMain.handle(
    IPC_CHANNELS.GIT_LOG,
    async (_event, request: GitLogRequest): Promise<GitLogResult> => {
      if (!request || typeof request.repoPath !== 'string' || !request.repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readGitLog(request.repoPath, request.limit, request.skip);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_COMMIT_DETAILS,
    async (_event, request: GitCommitDetailsRequest) => {
      if (
        !request ||
        typeof request.repoPath !== 'string' ||
        !request.repoPath.trim() ||
        typeof request.hash !== 'string'
      ) {
        return { ok: false, error: 'Invalid commit details request.' };
      }
      return readGitCommitDetails(request.repoPath, request.hash);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_REMOTE_BRANCHES,
    async (_event, repoPath: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readRemoteBranches(repoPath);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_BRANCHES,
    async (_event, repoPath: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readGitBranches(repoPath);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_DELETE_BRANCH,
    async (_event, repoPath: unknown, branch: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      if (typeof branch !== 'string' || !branch.trim()) {
        return { ok: false, error: 'No local branch name provided.' };
      }
      return deleteGitBranch(repoPath, branch);
    },
  );
}
