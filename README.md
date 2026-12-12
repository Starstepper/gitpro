# Git Pro

Git Pro is a Windows desktop app for exploring Git history alongside an
interactive Git Bash terminal. It displays a commit graph, follows the
terminal's current repository, remembers the 10 most recently opened
repositories, and offers command suggestions. Status and Branches run
immediately. Remote rebase runs `git fetch` before prompting for a branch;
the selected rebase command is inserted for review. Other suggestions are
inserted for review before you run them.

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
