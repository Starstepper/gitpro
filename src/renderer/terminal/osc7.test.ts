import { describe, expect, it } from 'vitest';
import { parseWorkingDirectoryUri } from './osc7';

describe('parseWorkingDirectoryUri', () => {
  it('decodes Windows file URLs into Windows paths', () => {
    expect(parseWorkingDirectoryUri('file:///C:/work%20repo/100%25complete')).toBe(
      'C:\\work repo\\100%complete',
    );
  });

  it('rejects non-file and remote URLs', () => {
    expect(parseWorkingDirectoryUri('https://example.com/repo')).toBeNull();
    expect(parseWorkingDirectoryUri('file://remote-host/C:/repo')).toBeNull();
  });

  it('rejects malformed file URLs', () => {
    expect(parseWorkingDirectoryUri('file:///C:/bad%2')).toBeNull();
  });
});
