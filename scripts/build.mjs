/** Builds the docking runtime, declaration files, adapters, and styles. */

import { pruneDeclarations, resolveDeclarationImports } from './declaration-imports.mjs';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { publishDist } from './publish-dist.mjs';
import { fileURLToPath } from 'node:url';
import { relative, resolve } from 'node:path';

const output = fileURLToPath(new URL('../dist/', import.meta.url));
if (resolve(output) !== resolve('dist')) throw new Error('Run the Docking build from its package directory');
const stage = mkdtempSync(resolve('.dist-build-'));
const angular = resolve(stage, '.angular');
const core = resolve('node_modules/@fae-suite/core');
const coreManifest = resolve(core, 'package.json');
const coreStyles = existsSync(coreManifest) ? JSON.parse(readFileSync(coreManifest, 'utf8')).exports : {};
const sharedTheme = {
  name: 'shared-theme',
  setup(build) {
    build.onResolve({ filter: /^@fae-suite\/core\/.+\.css$/ }, ({ path }) => {
      const style = coreStyles['./' + path.slice('@fae-suite/core/'.length)];
      if (typeof style === 'string') return { path: resolve(core, style) };
    });
  },
};

try {
  const compile = (args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
  compile(['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json', '--outDir', stage]);
  compile(['node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js', '-p', 'tsconfig.angular.json', '--outDir', angular]);

  const css = await build({
    entryPoints: ['src/browser/browser.css'],
    bundle: true,
    write: false,
    minify: true,
    plugins: [sharedTheme, {
      name: 'document-fonts',
      setup(build) {
        build.onLoad({ filter: /[/\\]styles[/\\]fonts\.css$/ }, () => ({ contents: '', loader: 'css' }));
      },
    }],
  });
  await build({
    entryPoints: {
      index: 'src/index.ts',
      layout: 'src/DockTree.ts',
      views: 'src/browser/layoutViews.ts',
      splitter: 'src/splitter/createSplitter.ts',
      'workspace/element': 'src/workspace/element.ts',
      'workspace/splitterElement': 'src/workspace/splitterElement.ts',
      'react/splitter': 'src/react/Splitter.tsx',
      'vue/splitter': 'src/vue/Splitter.ts',
      'vue/views': 'src/vue/layoutViews.ts',
      'react/index': 'src/react/index.ts',
      'vue/index': 'src/vue/index.ts',
      'angular/index': 'dock:angular',
      'angular/splitter': 'dock:angular-splitter',
    },
    outdir: stage,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    charset: 'utf8',
    external: ['@fae-suite/core', '@fae-suite/core/*', 'react', 'react-dom', 'react-dom/*', 'react/jsx-runtime', 'vue', '@angular/*'],
    sourcemap: false,
    plugins: [
      {
        name: 'workspace',
        setup(build) {
          build.onResolve({ filter: /browser\.css\?inline$/ }, () => ({
            path: 'styles',
            namespace: 'workspace',
          }));
          build.onLoad({ filter: /.*/, namespace: 'workspace' }, () => ({
            contents: css.outputFiles[0].text,
            loader: 'text',
          }));
          build.onResolve({ filter: /^dock:angular(?:-splitter)?$/ }, ({ path }) => ({
            path: path.endsWith('-splitter') ? 'angular/splitter.js' : 'angular/index.js',
            namespace: 'angular',
          }));
          build.onResolve({ filter: /^\.\/(panelOutlet|layoutViews|dialog|splitter)$/, namespace: 'angular' }, args => ({
            path: 'angular/' + args.path.slice(2) + '.js', namespace: 'angular',
          }));
          build.onLoad({ filter: /.*/, namespace: 'angular' }, args => ({
            contents: readFileSync(resolve(angular, args.path), 'utf8'),
            resolveDir: resolve('src/angular'),
          }));
        },
      },
    ],
  });
  for (const file of ['styles.css', 'theme.css', 'drop-zones.css'])
    copyFileSync('src/styles/' + file, resolve(stage, file));
  await build({
    entryPoints: ['src/browser/browser.css', 'src/styles/splitter.css'],
    entryNames: '[name]',
    outdir: stage,
    bundle: true,
    loader: { '.woff2': 'file' },
    plugins: [sharedTheme],
  });
  const splitterModules = {
    angular: ['angular/splitter', 'angular/splitter'],
    element: ['workspace/splitterElement', 'workspace/splitterElement'],
    react: ['react/splitter', 'react/Splitter'],
    vue: ['vue/splitter', 'vue/Splitter'],
  };

  for (const file of ['index', 'panelOutlet', 'layoutViews', 'dialog', 'splitter'])
    copyFileSync(resolve(angular, 'angular/' + file + '.d.ts'), resolve(stage, 'angular/' + file + '.d.ts'));
  rmSync(angular, { recursive: true, force: true });

  resolveDeclarationImports(stage);
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const dir of ['entries', 'browser']) mkdirSync(resolve(stage, dir), { recursive: true });
  await build({
    entryPoints: ['src/browser/layout-views.css'], outdir: stage, bundle: true,
    loader: { '.woff2': 'file' }, plugins: [sharedTheme],
  });
  for (const [key, entry] of Object.entries(manifest.exports)) {
    if (!entry.import?.startsWith('./dist/entries/')) continue;
    const [, slug, adapter] = key.split('/');
    const component = slug.replace(/(^|-)([a-z])/g, (_, dash, c) => c.toUpperCase());
    const name = adapter === 'element' ? 'define' + component : adapter ? component : 'create' + (component === 'DockWorkspace' ? 'Dock' : component);
    const source = manifest.exports[adapter ? './' + adapter : '.'];
    for (const field of ['types', 'import']) {
      const target = entry[field].slice(7);
      const from = source[field].slice(7).replace(/\.d\.ts$/, '.js');
      const splitterModule = component === 'Splitter' && splitterModules[adapter];
      const sourcePath = splitterModule ? '../' + splitterModule[field === 'types' ? 1 : 0] + '.js'
        : field === 'import' && adapter === 'vue' && component.endsWith('view') ? '../vue/views.js'
        : field === 'import' && !adapter && component.endsWith('view') ? '../views.js'
        : '../' + from;
      writeFileSync(resolve(stage, target), 'export { ' + name + ' } from "' + sourcePath + '";\n');
    }
    const css = manifest.exports['./' + slug + '.css'];
    writeFileSync(resolve(stage, entry.browser.slice(7)), 'import "../' + css.slice(7) + '";\nexport * from "../' + entry.import.slice(7) + '";\n');
  }
  const publicTypes = Object.values(manifest.exports)
    .filter(entry => entry.types)
    .map(entry => resolve(stage, relative(output, resolve(entry.types))));
  pruneDeclarations(stage, publicTypes);
  publishDist(stage, output);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
