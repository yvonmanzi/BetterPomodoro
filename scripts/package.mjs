import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const releaseDir = resolve(rootDir, 'release');

if (!existsSync(resolve(distDir, 'manifest.json'))) {
  console.error('dist/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(resolve(distDir, 'manifest.json'), 'utf8'));
const version = manifest.version || '1.0.0';

mkdirSync(releaseDir, { recursive: true });
const zipPath = resolve(releaseDir, `betterpomo-v${version}.zip`);

if (existsSync(zipPath)) {
  rmSync(zipPath);
}

// Zip contents of dist/ at archive root (required by Chrome Web Store)
execFileSync('zip', ['-r', '-q', zipPath, '.', '-x', '*.DS_Store', '*.map'], {
  cwd: distDir,
  stdio: 'inherit',
});

console.log(`Packaged Chrome Web Store zip: ${zipPath}`);
