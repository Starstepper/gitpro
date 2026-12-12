import path from 'path';

export const MAX_RECENT_REPOSITORIES = 10;

export function addRecentRepository(
  repositories: string[],
  repoPath: string,
): string[] {
  const normalizedPath = path.resolve(repoPath);
  const normalizedKey = normalizedPath.toLowerCase();
  const remaining = repositories.filter(
    (candidate) => path.resolve(candidate).toLowerCase() !== normalizedKey,
  );
  return [normalizedPath, ...remaining].slice(0, MAX_RECENT_REPOSITORIES);
}
