import { contextBridge } from 'electron';
import type { ElectronAPI } from '../shared/ipc';

const api: ElectronAPI = {};

contextBridge.exposeInMainWorld('electronAPI', api);
