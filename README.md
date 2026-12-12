# Git Pro

Git Pro is a Windows desktop app for exploring Git history alongside an
interactive Git Bash terminal. It displays a commit graph, follows the
terminal's current repository, remembers the 10 most recently opened
repositories, and offers command suggestions. Status runs immediately. The
terminal supports normal keyboard input, copy, and middle-click paste. The
Branches dropdown lists local and remote branches and offers
to insert `git branch -m feature/` to start creating a branch. Selecting a
branch inserts a `git checkout <branch>` command for review; remote refs use
their local branch name. Local branches can be deleted after confirmation, and
the menu can insert a command to delete branches merged into `main`.
Remote rebase runs `git fetch` before prompting for a branch; the selected
rebase command is inserted for review. Other suggestions are inserted for
review before you run them. **Help → About** shows the app version, build date,
and build target.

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
