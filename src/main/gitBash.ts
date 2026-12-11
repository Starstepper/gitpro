import fs from 'fs';
import path from 'path';

export interface AppConfig {
  gitBashPath?: string;
}

export type GitBashResolution =
  | { ok: true; shellPath: string }
  | {
      ok: false;
      error: string;
      configuredPath?: string;
      searchedPaths: string[];
    };

export function getDefaultGitBashCandidates(env: NodeJS.ProcessEnv): string[] {
  const candidates: string[] = [];
  const programFiles = env['ProgramFiles'] || path.join('C:', 'Program Files');
  const programFilesX86 = env['ProgramFiles(x86)'] || path.join('C:', 'Program Files (x86)');
  const localAppData = env['LOCALAPPDATA'];

  candidates.push(path.join(programFiles, 'Git', 'bin', 'bash.exe'));
  candidates.push(path.join(programFilesX86, 'Git', 'bin', 'bash.exe'));

  if (localAppData) {
    candidates.push(path.join(localAppData, 'Programs', 'Git', 'bin', 'bash.exe'));
  }

  return candidates;
}

export function getPathGitBashCandidates(env: NodeJS.ProcessEnv): string[] {
  const rawPath = env['PATH'] || env['Path'] || '';
  if (!rawPath) {
    return [];
  }

  const systemRoot = (env['SystemRoot'] || path.join('C:', 'Windows')).toLowerCase();
  const system32Dir = path.join(systemRoot, 'system32');

  const candidates: string[] = [];
  for (const entry of rawPath.split(path.delimiter)) {
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }

    const normalized = path.normalize(trimmed);
    const lower = normalized.toLowerCase();

    // Skip Windows System32\bash.exe (legacy WSL launcher, not Git Bash).
    if (lower === system32Dir) {
      continue;
    }

    if (path.basename(lower) === 'cmd') {
      candidates.push(path.join(path.dirname(normalized), 'bin', 'bash.exe'));
    }

    candidates.push(path.join(normalized, 'bash.exe'));
  }

  return candidates;
}

export function deduplicateWindowsPaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of paths) {
    const normalized = path.normalize(candidate);
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }
  return result;
}

function isExistingFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

export function readAppConfig(configFilePath: string): AppConfig {
  try {
    const raw = fs.readFileSync(configFilePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      if (typeof record['gitBashPath'] === 'string' && record['gitBashPath'].trim().length > 0) {
        return { gitBashPath: record['gitBashPath'].trim() };
      }
    }
    return {};
  } catch {
    return {};
  }
}

export function writeGitBashConfig(configFilePath: string, gitBashPath: string | null): void {
  const existing = readAppConfig(configFilePath);
  const next: AppConfig = { ...existing };

  if (gitBashPath && gitBashPath.trim().length > 0) {
    next.gitBashPath = path.normalize(gitBashPath.trim());
  } else {
    delete next.gitBashPath;
  }

  fs.mkdirSync(path.dirname(configFilePath), { recursive: true });
  fs.writeFileSync(configFilePath, JSON.stringify(next, null, 2), 'utf8');
}

export function resolveGitBashPath(
  configFilePath: string,
  env: NodeJS.ProcessEnv = process.env,
): GitBashResolution {
  const config = readAppConfig(configFilePath);
  const envOverride = env['GIT_BASH_PATH']?.trim();
  const configuredPath = config.gitBashPath || (envOverride && envOverride.length > 0 ? envOverride : undefined);

  if (configuredPath) {
    const normalizedConfigured = path.normalize(configuredPath);
    if (isExistingFile(normalizedConfigured)) {
      return { ok: true, shellPath: normalizedConfigured };
    }
    return {
      ok: false,
      error: `Configured Git Bash executable was not found at "${normalizedConfigured}".`,
      configuredPath: normalizedConfigured,
      searchedPaths: [normalizedConfigured],
    };
  }

  const searchedPaths = deduplicateWindowsPaths([
    ...getDefaultGitBashCandidates(env),
    ...getPathGitBashCandidates(env),
  ]);

  for (const candidate of searchedPaths) {
    if (isExistingFile(candidate)) {
      return { ok: true, shellPath: candidate };
    }
  }

  return {
    ok: false,
    error: 'Git Bash (bash.exe) was not found in the default Git for Windows install paths or PATH.',
    searchedPaths,
  };
}
