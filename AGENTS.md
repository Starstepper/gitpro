# Project: GitGraphTerminal (working name)

## Goal
A Windows desktop app with one large window split into two panes:

- **Left pane:** a graphical commit graph of the currently checked-out branch's
  git history, similar to the graph in GitLab's repository view
  (Repository > Repository graph / commit list with lanes).
- **Right pane:** a real, interactive Git Bash terminal.
- **Command suggestion buttons:** a row of buttons (above the terminal) that put
  common git commands into the terminal so the user can run them with one click.

The graph reflects whatever repository the terminal is working in and updates
automatically when the user runs git commands (commit, checkout, rebase, etc.).

## Tech stack (decided)
- Shell: Electron (Windows target)
- Language: TypeScript everywhere (main process, preload, renderer)
- UI: plain TypeScript + minimal framework (Angular or Svelte are fine; keep it small)
- Terminal: `xterm.js` in the renderer, `node-pty` in the main process (uses Windows ConPTY)
- Git access: spawn the `git` CLI (no heavy git library); `simple-git` is acceptable
- Graph rendering: custom SVG (or Canvas if performance requires) with own lane layout
- Build/packaging: `electron-builder` (NSIS installer), `vite` for the renderer
- Tests: `vitest` for layout logic

If a different stack is proposed, discuss first. Do not switch silently.

## Architecture
```
src/
  main/        Electron main process: window, PTY management, git runner, repo watcher
  preload/     Safe IPC bridge (contextIsolation on, no nodeIntegration in renderer)
  renderer/
    graph/     Graph view: lane layout algorithm + SVG rendering
    terminal/  xterm.js setup, fit addon, resize handling
    commands/  Command suggestion button bar and command definitions
    layout/    Split-pane container with draggable divider
  shared/      Types shared between main and renderer (Commit, GraphNode, IPC messages)
docs/
  PLAN.md      Roadmap and task status (see below)
```

Key rules:
- Renderer never touches Node APIs directly; everything goes through preload IPC.
- Git parsing and graph layout are pure functions with unit tests, no Electron imports.

## Terminal pane
- Launch Git Bash via `node-pty`: `C:\Program Files\Git\bin\bash.exe --login -i`
- Locate Git Bash by checking the default install paths, then `PATH`; show a clear
  error if not found. Make the path configurable.
- Use `xterm.js` with the fit addon; resize the PTY when the pane or window resizes.
- Must support colors, copy/paste, and the user's normal `~/.bashrc`.

## Graph pane
### Data
- Get history with `git log` using a machine-readable format, e.g.
  `--format=%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%D%x1f%s` and `-z` or a custom record separator.
- Scope: commits reachable from the **current branch (HEAD)**. Show branch/tag
  labels from `%D`.
- Load incrementally (e.g. first 500 commits, load more on scroll) so large repos stay fast.

### Layout
- Assign each commit a row (topological/date order) and a lane (column).
- Draw one dot per commit, colored lines per lane, and curved/angled connectors
  for merges and branch-offs.
- Lane algorithm must be deterministic and unit tested, including: linear history,
  simple merge, octopus merge, long-lived parallel branches, and root commits.

### Look and behavior
- Similar to GitLab's graph: graph lanes on the left of each row, then message,
  author, date, short hash.
- Click a commit to select it and show details (full hash, message, author, date).
- Show branch and tag chips on the relevant commits; highlight HEAD.
- Light and dark theme support.

### Refreshing
- Watch `.git/HEAD`, `.git/refs/**`, `.git/index`, and `.git/packed-refs` with a
  debounced file watcher (e.g. `chokidar`, ~200 ms debounce) and re-query.
- Never block the UI thread; run git in the main process and send results over IPC.

## Command suggestion buttons
A button bar above the terminal. Clicking a button **types the command into the
terminal but does NOT press Enter**; the user reviews it and presses Enter
themselves. Write to the PTY without a trailing newline, then focus the terminal.

### v1 buttons
| Button label | Text inserted into terminal | Parameters |
| --- | --- | --- |
| Status | `git status` | none |
| Branches | `git branch` | none |
| Interactive rebase | `git rebase -i HEAD~<N>` | small number input (default 3) next to the button |
| Force push | `git push origin +<branch>` | `<branch>` auto-filled with the current branch |

### Behavior
- Commands are defined as data in one file (`src/renderer/commands/commands.ts`):
  label, template string, parameter definitions, optional `dangerous` flag.
  Adding a button should only require adding an entry.
- Parameters are filled in before inserting, so the terminal never receives
  placeholders like `X` or `<branch_name>`.
    - `N` for the rebase: numeric input, integer >= 1.
    - `<branch>`: the current branch from `git rev-parse --abbrev-ref HEAD`.
      If HEAD is detached, disable the force-push button and show a tooltip why.
- The force push (`+<branch>` is a forced update) is marked `dangerous`: distinct
  warning color, tooltip explaining it overwrites the remote branch. Still never
  auto-executed.
- Buttons are disabled while no terminal session is running or no repo is selected.
- If the user has already typed something on the current terminal line, the inserted
  text is appended after it; do not clear or overwrite the line.
- Tooltips show the exact text that will be inserted.

### Future (not v1)
- User-configurable buttons (JSON config file)
- Buttons that depend on repo state (e.g. "Continue rebase" only during a rebase)

## Open questions (resolve before building the related part)
- How does the graph know which repository to show? Options: a folder picker,
  or follow the terminal's current directory (e.g. via OSC 7 escape sequence set in
  the shell prompt). Default for v1: folder picker plus "open repo from terminal cwd" later.
- Show only the current branch, or allow a toggle for all branches?

## Commands
- Install: `npm ci`
- Dev: `npm run dev`
- Test: `npm test`
- Lint/format: `npm run lint`
- Package (Windows installer): `npm run dist`

## Conventions
- TypeScript `strict` mode on; no `any` without a comment explaining why.
- Small modules, one responsibility each; prefer pure functions for logic.
- IPC channel names are constants defined in `src/shared`.
- Handle git failures (not a repo, git missing, detached HEAD, empty repo) with
  clear UI messages, never a crash.
- Don't add dependencies without a short justification in the PR/commit message.
- Windows paths: use `path` utilities, never hard-code separators.

## Do NOT
- Do not enable `nodeIntegration` in the renderer or disable `contextIsolation`.
- Do not shell out with string-concatenated commands; pass args as arrays.
- Do not modify the user's repository from the graph pane in v1 (read-only view).
- Do not execute command-button commands automatically; they are only inserted
  into the terminal, and the user presses Enter.
- Do not reimplement git; always rely on the installed `git` CLI.

## Project plan
Detailed roadmap and status live in @docs/PLAN.md

### Phases
- [ ] Phase 1: Electron skeleton, split-pane window with draggable divider
- [ ] Phase 2: Git Bash terminal working in the right pane (xterm.js + node-pty)
- [ ] Phase 3: Command suggestion buttons (insert text into the terminal, no auto-Enter)
- [ ] Phase 4: Read git history for a chosen repo and render a basic commit list
- [ ] Phase 5: Lane layout algorithm plus SVG graph with merges, tests included
- [ ] Phase 6: Auto-refresh on repo changes, branch/tag labels, HEAD highlight
- [ ] Phase 7: Commit details, themes, performance for large repos, installer

### Current phase
Phase 1

## Out of scope (v1)
- Git operations from the graph (checkout, rebase, cherry-pick via click)
- Multiple tabs or multiple terminals
- macOS and Linux builds
 
