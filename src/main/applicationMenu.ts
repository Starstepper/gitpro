import { Menu, ipcMain, type BrowserWindow } from 'electron';
import { IPC_CHANNELS, type TerminalSplitDirection } from '../shared/ipc';

export function configureApplicationMenu(getWindow: () => BrowserWindow | null): void {
  let graphVisible = true;

  const splitTerminal = (direction: TerminalSplitDirection): void => {
    const mainWindow = getWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_SPLIT_TERMINAL, direction);
    }
  };
  const toggleGraph = (): void => {
    graphVisible = !graphVisible;
    updateApplicationMenu();
    const mainWindow = getWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_TOGGLE_GRAPH);
    }
  };

  function updateApplicationMenu(): void {
    const menu = Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [{ role: 'close' }, { type: 'separator' }, { role: 'quit' }],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Window',
        submenu: [
          {
            label: graphVisible ? 'Hide graph' : 'Show graph',
            click: toggleGraph,
          },
          { type: 'separator' },
          {
            label: 'Split Vertically',
            click: () => splitTerminal('vertical'),
          },
          {
            label: 'Split Horizontally',
            click: () => splitTerminal('horizontal'),
          },
        ],
      },
      {
        label: 'Help',
        submenu: [
          {
            label: 'About Git Pro',
            click: () => {
              const mainWindow = getWindow();
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.APP_SHOW_ABOUT);
              }
            },
          },
        ],
      },
    ]);
    Menu.setApplicationMenu(menu);
  }

  ipcMain.on(IPC_CHANNELS.APP_GRAPH_VISIBILITY_CHANGED, (event, visible: unknown) => {
    if (event.sender !== getWindow()?.webContents || typeof visible !== 'boolean') {
      return;
    }
    graphVisible = visible;
    updateApplicationMenu();
  });
  updateApplicationMenu();
}
