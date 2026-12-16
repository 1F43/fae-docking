/** Verifies the packed Docking exports and framework adapters without installing UI. */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { checkFrameworks } from './frameworks.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cache = path.join(root, 'node_modules', '.cache');
mkdirSync(cache, { recursive: true });
const directory = mkdtempSync(path.join(cache, 'dock-consumer-'));
const npm = (cwd, ...args) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: path.join(cache, 'npm') },
  });
try {
  const packed = JSON.parse(npm(root, 'pack', '--ignore-scripts', '--json', '--pack-destination', directory));
  const dock = Array.isArray(packed) ? packed[0] : packed['@fae-suite/docking'];
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const neutral = await build({
    absWorkingDir: root,
    entryPoints: ['src/index.ts'],
    bundle: true,
    packages: 'external',
    write: false,
    metafile: true,
  });
  for (const file of Object.keys(neutral.metafile.inputs)) {
    assert.doesNotMatch(file, /^src\/(?:react\/|vue\/|angular\/|workspace\/element\.ts$)/, file);
  }
  const entries = Object.values(manifest.exports).flatMap((value) => (value.import ? [value.import] : []));
  const bundle = await build({
    absWorkingDir: root,
    entryPoints: entries,
    outdir: 'out',
    bundle: true,
    format: 'esm',
    packages: 'external',
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  const inputs = new Set(Object.keys(bundle.metafile.inputs));
  assert.deepEqual(bundle.warnings, []);
  for (const output of Object.values(bundle.metafile.outputs)) {
    for (const entry of output.imports) assert.doesNotMatch(entry.path, /^@fae-suite\/ui(?:\/|$)/);
  }
  for (const file of dock.files) {
    assert.match(file.path, /^(?:dist\/|package\.json$|README\.md$|LICENSE$|NOTICE$|logo\.svg$)/);
    assert.doesNotMatch(file.path, /(?:^|\/)(?:\.local-drafts|examples|demo|playground|__tests__)(?:\/|$)/i);
    if (/^dist\/chunk-.*\.js(?:\.map)?$/.test(file.path))
      assert.ok(inputs.has(file.path.replace(/\.map$/, '')), file.path);
  }
  writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: {
        '@fae-suite/docking': 'file:./' + dock.filename,
      },
    }),
  );
  npm(directory, 'install', '--ignore-scripts', '--no-audit', '--no-fund');
  assert.equal(existsSync(path.join(directory, 'node_modules/@fae-suite/ui')), false);
  writeFileSync(
    path.join(directory, 'main.mts'),
    "import { createDock } from '@fae-suite/docking'; export { createDock };",
  );
  writeFileSync(
    path.join(directory, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        target: 'ES2022',
        types: [],
        strict: true,
        noEmit: true,
      },
      files: ['main.mts'],
    }),
  );
  execFileSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc')], {
    cwd: directory,
    stdio: 'inherit',
  });
  assert.ok(dock.files.some(file => file.path === 'README.md'));
  await checkFrameworks(directory, dock.filename, npm);
} finally {
  if (path.dirname(directory) !== cache) throw new Error('Unexpected fixture directory');
  rmSync(directory, { recursive: true, force: true });
}
