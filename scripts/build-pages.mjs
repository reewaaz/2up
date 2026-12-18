import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const env = {
  ...process.env,
  VITE_STATIC_ONLINE: '1',
  PAGES_BASE: process.env.PAGES_BASE || '/2up/',
  PAGES_OUT_DIR: process.env.PAGES_OUT_DIR || '../docs',
};
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const result = spawnSync(process.execPath, [viteBin, 'build', '--config', 'web/vite.config.ts'], {
  stdio: 'inherit',
  env,
  cwd: root,
});
process.exit(result.status ?? 1);
