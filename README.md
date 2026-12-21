# Git Pro

Git Pro is a Windows desktop app for exploring Git history alongside an
interactive Git Bash terminal. It displays a commit graph, follows the
terminal's current repository, remembers the 10 most recently opened
repositories, and offers command suggestions. The graph distinguishes local
branches such as `feature/ui` from remote-tracking branches such as
`origin/feature/ui`. The terminal supports normal keyboard input, copy, and
middle-click paste. **Help → About** shows the app version, build date, and
build target.

On startup, Git Pro opens the first available repository while the rest
of the recent list loads. Refreshing the same history preserves your
scroll position, including when a branch or tag moves between commits.

## Branch graph

The graph shows all local and remote-tracking branches together, including
branches from different remotes. The thick blue line follows the first
parent of each commit from HEAD. A ring marks HEAD itself. Local branches
have a branch icon and remote branches have a purple cloud. Hover over the
labels to see every name on the same commit.

Click the **local / remote** counts to jump to a branch tip without changing
your checkout. The menu includes tips outside the first 500 commits. For
branches tracking a remote, ↑ counts commits ahead and ↓ counts commits
behind that upstream. The current branch's comparison stays above the graph.

The graph reads local Git data. Run `git fetch --all` in the terminal to
update remote-tracking branches from your configured remotes.

## Command suggestions

Suggestions insert text into the active terminal and return focus to it.
They preserve existing input and leave Enter to you, including **Status**
and **Fetch**. Review the entire line before pressing Enter.

When you switch terminals or change directories, suggestions are disabled
while Git Pro checks the active directory. Outside a Git repository, the
graph clears and suggestions stay disabled. You can keep using Git Bash.

- **Branches → Create new branch** inserts `git branch feature/`. Complete
  the name to create a branch and stay on the current one.
- Selecting a branch inserts `git checkout <branch>`. Remote branches use
  their local name. The cleanup option inserts a command for branches
  merged into `main`. The separate **Delete** action deletes a local branch
  after confirmation.
- **Rebase → Rebase onto remote** lists locally known remote-tracking
  branches. To refresh the list, click **Fetch**, review and run `git fetch`,
  then reopen the rebase menu. Choosing a branch inserts the rebase command.
- **Force push** suggests a forced update to the current branch on
  `origin`. Running it can overwrite remote history. It is disabled for
  detached HEAD and repositories without commits.

## Requirements

- Windows
- Node.js and npm
- Git for Windows, including Git Bash

## Getting started

```powershell
npm ci
npm run dev
```

Use the repository picker to open a project. The most recently opened
repository is restored the next time the app starts.

## Other commands

```powershell
npm test       # Run tests
npm run lint   # Type-check the project
npm run build  # Build the app
npm run dist   # Package a Windows installer
```
