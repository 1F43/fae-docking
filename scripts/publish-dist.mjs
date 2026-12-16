/** Prepares the Docking distribution for publication. */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

function files(directory, relative = '') {
  return readdirSync(path.join(directory, relative), { withFileTypes: true }).flatMap(entry => {
    const name = path.join(relative, entry.name);
    return entry.isDirectory() ? files(directory, name) : [name];
  });
}

export function publishDist(stage, output) {
  mkdirSync(output, { recursive: true });
  const previous = files(output);
  const next = new Set(files(stage));
  // Make shared chunks and styles available before switching their public entry points.
  const isEntry = name => name.endsWith('.js') && !name.startsWith('chunk-');
  for (const name of [...next].sort((a, b) => Number(isEntry(a)) - Number(isEntry(b)))) {
    const source = path.join(stage, name);
    const target = path.join(output, name);
    if (existsSync(target) && readFileSync(source).equals(readFileSync(target))) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    renameSync(source, target);
  }
  for (const name of previous) {
    if (next.has(name)) continue;
    const target = path.join(output, name);
    unlinkSync(target);
    let parent = path.dirname(target);
    while (parent !== path.resolve(output) && readdirSync(parent).length === 0) {
      rmdirSync(parent);
      parent = path.dirname(parent);
    }
  }
}
