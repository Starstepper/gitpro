# Project Plan — Git Pro

## Roadmap & Phase Status

- [x] **Phase 1:** Electron skeleton, split-pane window with draggable divider
- [x] **Phase 2:** Git Bash terminal working in the right pane (`xterm.js` + `node-pty`)
- [x] **Phase 3:** Command suggestion buttons (insert text into the terminal, no auto-Enter)
- [x] **Phase 4:** Read git history for a chosen repo and render a basic commit list
- [x] **Phase 5:** Lane layout algorithm plus SVG graph with merges, tests included
- [x] **Phase 6:** Follow terminal cwd, auto-refresh, branch/tag labels, HEAD highlight, recent repositories, and startup restore
- [x] **Phase 7:** Commit details, themes, performance for large repos, installer

---

## Phase 1 Implementation Plan

### Goal
Scaffold an Electron + TypeScript + Vite project on Windows with a large window split into two panes separated by a draggable divider:
- **Left pane:** placeholder labeled `"Graph"`
- **Right pane:** placeholder labeled `"Terminal"`

### 1. Project Structure
```text
git-pro/
├── .gitignore
├── package.json
├── tsconfig.json               # Base strict TypeScript config
├── tsconfig.main.json          # Main & preload build -> dist-electron/
├── vite.config.ts              # Renderer Vite config (root: src/renderer -> dist/)
└── src/
    ├── shared/
    │   └── ipc.ts              # Shared IPC channel constants
    ├── main/
    │   └── index.ts            # Electron main process & BrowserWindow setup
    ├── preload/
    │   └── index.ts            # Safe contextBridge preload stub
    └── renderer/
        ├── index.html          # App shell HTML
        ├── styles.css          # Full-viewport layout & split-pane styling
        ├── main.ts             # Renderer entry mounting SplitPane with placeholders
        └── layout/
            └── SplitPane.ts    # Two-pane container with draggable divider
```

### 2. Dependencies (`devDependencies`)
- `electron` — Windows desktop shell.
- `typescript` — TypeScript compiler (`strict: true` across main, preload, and renderer).
- `@types/node` — Node types (`path`, `process`) for the main and preload processes.
- `vite` — Dev server and bundler for `src/renderer`.
- `concurrently` — Runs the Vite dev server, `tsc --watch` for main/preload, and Electron in `npm run dev`.
- `wait-on` — Ensures the Vite dev server and compiled main/preload entry files are ready before launching Electron.

### 3. Steps in Order
1. **Initialize project & config files:** Create `.gitignore`, `package.json` (`dev`, `build`, `typecheck` scripts), `tsconfig.json`, `tsconfig.main.json`, and `vite.config.ts`.
2. **Install dependencies:** Install the `devDependencies` listed above.
3. **Create shared & Electron main/preload files:**
   - `src/shared/ipc.ts` — Base IPC channel constants.
   - `src/preload/index.ts` — Minimal safe `contextBridge` API stub.
   - `src/main/index.ts` — Large `BrowserWindow` with `contextIsolation: true`, `nodeIntegration: false`, loading the Vite dev server in dev mode or `dist/index.html` in production using `path` utilities.
4. **Implement the split-pane renderer:**
   - `src/renderer/layout/SplitPane.ts` — Horizontal two-pane layout with a draggable vertical divider, pointer drag handling, and minimum pane width clamping.
   - `src/renderer/index.html`, `src/renderer/styles.css`, `src/renderer/main.ts` — Mount the split pane with left placeholder `"Graph"` and right placeholder `"Terminal"`.
5. **Verify on Windows:** Run TypeScript checks/build and confirm `npm run dev` launches the Electron window cleanly with a working draggable divider.
