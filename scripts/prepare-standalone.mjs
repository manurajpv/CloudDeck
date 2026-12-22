import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standaloneDir = path.join(root, '.next', 'standalone');
const staticDir = path.join(root, '.next', 'static');
const publicDir = path.join(root, 'public');

if (!existsSync(standaloneDir) || !existsSync(staticDir)) {
  process.exit(0);
}

if (existsSync(publicDir)) {
  cpSync(publicDir, path.join(standaloneDir, 'public'), { recursive: true });
}

mkdirSync(path.join(standaloneDir, '.next'), { recursive: true });
cpSync(staticDir, path.join(standaloneDir, '.next', 'static'), {
  recursive: true,
});
