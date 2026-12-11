export function parseWorkingDirectoryUri(payload: string): string | null {
  try {
    const uri = new URL(payload);
    if (uri.protocol !== 'file:' || uri.hostname) {
      return null;
    }

    const uriPath = decodeURIComponent(uri.pathname);
    const windowsPath = uriPath.match(/^\/[a-z]:\//i) ? uriPath.slice(1) : uriPath;
    return windowsPath.replace(/\//g, '\\');
  } catch {
    return null;
  }
}
