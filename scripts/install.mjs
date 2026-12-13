import { cpSync, existsSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { desktopLauncherPath, desktopRuntimeDir, readRegularText, writeAtomic, writeJson } from './runtime-paths.mjs';

const source = fileURLToPath(new URL('..', import.meta.url));
const destination = join(homedir(), '.gemini', 'config', 'plugins', 'gemini-chan');
const packageFiles = [
  'plugin.json', 'hooks.json', 'package.json', 'LICENSE', 'README.md', 'README.vi.md',
  'scripts', 'sidecars', 'desktop', 'assets', 'tests',
  'docs/images/gemini-chan-preview.gif', 'docs/images/states-showcase.png'
];
const excluded = new Set(['.git', '.DS_Store', '.runtime', 'node_modules']);

try {
  for (const entry of packageFiles) statSync(join(source, entry));

  const copy = !existsSync(destination) || realpathSync(source) !== realpathSync(destination);
  if (copy) {
    mkdirSync(destination, { recursive: true });
    for (const entry of packageFiles) {
      if (entry === 'hooks.json') continue;
      cpSync(join(source, entry), join(destination, entry), {
        recursive: true,
        filter: path => !excluded.has(basename(path))
      });
    }
  }

  const runtime = dirname(desktopRuntimeDir);
  writeAtomic(join(runtime, 'node-path'), process.execPath + '\n');
  if (copy || process.platform === 'win32') {
    const path = join(destination, 'hooks.json');
    const original = readRegularText(copy ? join(source, 'hooks.json') : path);
    const hooks = process.platform === 'win32'
      ? original.replaceAll('./scripts/run-hook.sh', 'node ./scripts/hook-bridge.mjs') : original;
    if (copy || hooks !== original) writeAtomic(path, hooks);
  }

  const desktopDir = join(source, 'desktop');
  if (copy && existsSync(join(desktopDir, 'package.json'))) {
    writeJson(desktopLauncherPath, { desktopDir, updatedAt: Date.now() });
  }

  console.log('Gemini-chan installed at %s', destination);
  console.log('Restart Antigravity and open Gemini-chan in the side panel.');
} catch (error) {
  console.error('Gemini-chan installation failed: %s', error.message);
  process.exitCode = 1;
}
