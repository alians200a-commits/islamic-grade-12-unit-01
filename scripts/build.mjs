import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const run = file => {
  const result = spawnSync(process.execPath, [file], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
};
run('scripts/generate-questions.mjs');
run('scripts/verify.mjs');
run('scripts/smoke-ui.mjs');

const root = process.cwd();
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets', 'css'), { recursive: true });
fs.mkdirSync(path.join(dist, 'assets', 'js'), { recursive: true });
for (const [from, to] of [
  ['index.html', 'index.html'],
  ['assets/css/style.css', 'assets/css/style.css'],
  ['assets/js/app.js', 'assets/js/app.js'],
  ['assets/js/questions.js', 'assets/js/questions.js']
]) fs.copyFileSync(path.join(root, from), path.join(dist, to));
fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
const shipped = [];
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full); else shipped.push(path.relative(dist, full));
  }
};
walk(dist);
console.log(JSON.stringify({ status: 'PASS', dist, shippedFiles: shipped.length, shipped }));
