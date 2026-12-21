import { describe, expect, it, vi } from 'vitest';
import { insertSuggestion } from './commandInput';

describe('terminal command suggestions', () => {
  it.each(['git status', 'git fetch', 'git branch feature/', 'git rebase origin/main'])(
    'appends %s to the current line and returns focus without pressing Enter',
    (text) => {
      let line = 'already typed ';
      const sendInput = vi.fn((input: string) => { line += input; });
      const focus = vi.fn();

      insertSuggestion(text, sendInput, focus);

      expect(line).toBe(`already typed ${text}`);
      expect(sendInput).toHaveBeenCalledExactlyOnceWith(text);
      expect(focus).toHaveBeenCalledOnce();
    },
  );

  it.each(['git status\r', 'git\nfetch', '\x01\x0bgit status', '\x15git fetch'])(
    'rejects the entire suggestion when it contains a control character (%j)',
    (text) => {
      const sendInput = vi.fn();
      insertSuggestion(text, sendInput, vi.fn());
      expect(sendInput).not.toHaveBeenCalled();
    },
  );
});
