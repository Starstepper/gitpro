import { readFileSync } from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const packageMetadata = JSON.parse(
  readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'),
) as { version: string };

export default defineConfig({
  root: path.resolve(__dirname, 'src', 'renderer'),
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(packageMetadata.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __BUILD_TARGET__: JSON.stringify('Windows x64 (NSIS)'),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
  },
});
