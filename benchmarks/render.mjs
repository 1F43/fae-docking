/** Provides bundle for benchmarks render. */

import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { createWorkspacePage, withBrowser } from '../test/browser/browser.mjs';

const bundle = await build({ entryPoints: ['benchmarks/render-fixture.jsx'], jsx: 'automatic', bundle: true,
  write: false, minify: true, loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } });
const renderCounts = [];
await withBrowser(async browser => {
  const page = await createWorkspacePage(browser);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const cases = [10, 50, 100].flatMap(groups => [{ groups }, { groups, constrained: true }]);
  for (const scenario of [...cases, { groups: 50, lazyMount: true }, { groups: 1, tabs: 100, lazyMount: true }]) {
    const result = await page.evaluate(options => window.inspectRenders(options), scenario);
    assert.ok(result.counters.mounts > 0);
    assert.equal(result.counters.releases, result.counters.mounts);
    renderCounts.push(result);
  }
});
const transfer = {};
for (const [label, entry] of [['workspace', 'dist/index.js'], ['react', 'dist/react/index.js'], ['css', 'dist/browser.css']]) {
  const output = await build({ entryPoints: [entry], bundle: true, minify: true, write: false,
    loader: label === 'css' ? {} : { '.css': 'empty' },
    format: 'esm', platform: 'browser', external: ['react', 'react-dom', 'react-dom/*', 'react/jsx-runtime'] });
  const bytes = output.outputFiles[0].contents;
  transfer[label] = { minifiedBytes: bytes.length, gzipBytes: gzipSync(bytes).length };
}
console.log(JSON.stringify({ methodology: 'Production React DockWorkspace render and lifetime counts in Chromium', renderCounts, transfer }, null, 2));
