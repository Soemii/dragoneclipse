/** Schreibt eine Inhalts-Version an alle eigenen CSS- und JS-Verweise. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FILES = ['index.html', 'style.css', 'js/app.js', 'js/catalog.js', 'js/icons.js', 'js/library.js', 'js/state.js', 'js/sync.js'];
const REFERENCE = /((?:href|src)="(?:style\.css|js\/[\w-]+\.js)|from '\.\/[\w-]+\.js)(?:\?v=[0-9a-f]+)?(["'])/g;

export const stamp = (contents) => {
  const hash = createHash('sha256');
  for (const file of FILES) hash.update(contents[file].replace(REFERENCE, '$1$2'));
  const version = hash.digest('hex').slice(0, 10);
  return Object.fromEntries(FILES.map((file) => [file, contents[file].replace(REFERENCE, `$1?v=${version}$2`)]));
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const stamped = stamp(Object.fromEntries(FILES.map((file) => [file, readFileSync(file, 'utf8')])));
  for (const file of FILES) writeFileSync(file, stamped[file]);
}
