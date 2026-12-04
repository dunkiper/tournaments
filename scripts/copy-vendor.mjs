import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/brackets-viewer/dist');
const destination = resolve(root, 'public/vendor');

await mkdir(destination, { recursive: true });

for (const file of ['brackets-viewer.min.js', 'brackets-viewer.min.css']) {
  await copyFile(resolve(source, file), resolve(destination, file));
}

console.log('Vendor files copied to public/vendor.');
