export function insertSuggestion(
  text: string,
  sendInput: (data: string) => void,
  focus: () => void,
): void {
  // Only typed input may send Enter or shell editing shortcuts to the PTY.
  if (!text || /\p{Cc}/u.test(text)) {
    return;
  }
  sendInput(text);
  focus();
}
