/** Verifies packed docking adapters in isolated framework applications. */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { withBrowser } from '../browser/browser.mjs';

const require = createRequire(import.meta.url);
const version = name => require(name + '/package.json').version;
const angular = version('@angular/core');
const apps = [
  ['react', 'consumer.tsx', { react: '18.3.1', 'react-dom': '18.3.1', '@types/react': '^18', '@types/react-dom': '^18' }],
  ['vue', 'consumer-vue.ts', { vue: version('vue') }],
  ['angular', 'consumer-angular.ts', { '@angular/core': angular, '@angular/common': angular, '@angular/platform-browser': angular, rxjs: version('rxjs') }],
];

async function angularLinker() {
  const { needsLinking } = await import('@angular/compiler-cli/linker');
  const { createEs2015LinkerPlugin } = await import('@angular/compiler-cli/linker/babel');
  const { ConsoleLogger, LogLevel, NodeJSFileSystem } = await import('@angular/compiler-cli');
  const babel = createRequire(require.resolve('@angular/compiler-cli'))('@babel/core');
  const plugin = createEs2015LinkerPlugin({ fileSystem: new NodeJSFileSystem(), logger: new ConsoleLogger(LogLevel.warn) });
  return { name: 'angular-linker', setup(builder) {
    builder.onLoad({ filter: /\.[cm]?js$/ }, async ({ path: file }) => {
      const source = readFileSync(file, 'utf8');
      if (!needsLinking(file, source)) return;
      const result = await babel.transformAsync(source, { filename: file, plugins: [plugin], babelrc: false, configFile: false });
      return { contents: result.code, loader: 'js' };
    });
  } };
}

export async function checkFrameworks(directory, archive, npm) {
  await withBrowser(async browser => {
    for (const [name, file, dependencies] of apps) {
      const app = path.join(directory, name);
      mkdirSync(app);
      writeFileSync(path.join(app, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: {
        '@fae-suite/docking': 'file:../' + archive, ...dependencies,
      } }));
      npm(app, 'install', '--ignore-scripts', '--no-audit', '--no-fund');
      for (const input of [file, 'settings.ts']) copyFileSync(new URL(input, import.meta.url), path.join(app, input));
      const isAngular = name === 'angular';
      writeFileSync(path.join(app, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2022', jsx: 'react-jsx',
          strict: true, types: [], experimentalDecorators: true, noEmit: !isAngular, outDir: 'out' },
        angularCompilerOptions: { strictTemplates: true }, files: [file, 'settings.ts'],
      }));
      const compiler = require.resolve(isAngular ? '@angular/compiler-cli/package.json' : 'typescript/package.json');
      const bin = isAngular ? 'bundles/src/bin/ngc.js' : 'bin/tsc';
      execFileSync(process.execPath, [path.join(path.dirname(compiler), bin), '-p', 'tsconfig.json'], { cwd: app, stdio: 'inherit' });
      const result = await build({
        absWorkingDir: app, entryPoints: [isAngular ? 'out/consumer-angular.js' : file],
        outfile: 'out/browser.js',
        bundle: true, write: false, metafile: true, minify: true, platform: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
        loader: { '.woff2': 'dataurl' },
        plugins: isAngular ? [await angularLinker()] : [],
      });
      for (const input of Object.keys(result.metafile.inputs)) assert.ok(!path.relative(app, path.resolve(app, input)).startsWith('..'), 'Dependency resolved outside the installed app: ' + input);
      const page = await browser.newPage();
      page.on('pageerror', error => console.error(name + ' app:', error.message));
      try {
        await page.goto('about:blank');
        await page.setContent('<main style="height:360px"></main>');
        const script = result.outputFiles.find(file => file.path.endsWith('.js'));
        const stylesheet = result.outputFiles.find(file => file.path.endsWith('.css'));
        assert.ok(script, 'Browser bundle contains JavaScript');
        if (stylesheet) await page.addStyleTag({ content: stylesheet.text });
        await page.addScriptTag({ content: script.text });
        const grip = page.getByRole('separator', { name: 'Preview separator' });
        await grip.waitFor();
        const bounds = await grip.boundingBox();
        assert.ok(bounds, 'Splitter is visible');
        const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 20, y);
        await page.mouse.up();
        assert.equal(await page.locator('body').getAttribute('data-delta'), '20');
        await grip.press('ArrowRight');
        assert.equal(await page.locator('body').getAttribute('data-delta'), '4');
        await page.getByRole('button', { name: 'Rotate' }).click();
        await page.waitForFunction(() => document.querySelector('[aria-label="Preview separator"]')?.getAttribute('aria-orientation') === 'horizontal');
        await grip.press('ArrowUp');
        assert.equal(await page.locator('body').getAttribute('data-delta'), '-4');
        await page.evaluate(() => window.dock.activate('Editor'));
        const editor = page.getByRole('textbox', { name: 'Draft' });
        await editor.fill('Unsaved draft');
        const original = await editor.elementHandle();
        await page.getByRole('tab', { name: 'Outline', exact: true }).click();
        await page.getByRole('tab', { name: 'Editor', exact: true }).click();
        assert.ok(await editor.evaluate((node, previous) => node === previous && node.value === 'Unsaved draft', original));
        await page.evaluate(() => window.unmount());
        assert.equal(await grip.count(), 0);
      } finally { await page.close(); }
      console.log(name + ': packed workspace, live editor, splitter update, pointer and keyboard resize, and unmount passed.');
    }
  });
}
