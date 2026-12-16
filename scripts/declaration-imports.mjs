/** Rewrites declaration imports so they resolve from the published package. */

import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export function resolveDeclarationImports(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) resolveDeclarationImports(file);
    else if (entry.name.endsWith('.d.ts')) {
      let source = readFileSync(file, 'utf8');
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
      const edits = [];
      function visit(node) {
        if (
          ts.isStringLiteralLike(node) &&
          node.text.startsWith('.') &&
          !/\.(?:[cm]?js|json|css)$/.test(node.text) &&
          (ts.isImportDeclaration(node.parent) ||
            ts.isExportDeclaration(node.parent) ||
            (ts.isLiteralTypeNode(node.parent) && ts.isImportTypeNode(node.parent.parent)))
        ) {
          const target = path.resolve(directory, node.text);
          const suffix = existsSync(target + '.d.ts') ? '.js' : '/index.js';
          if (!existsSync(target + suffix.replace(/\.js$/, '.d.ts')))
            throw new Error('Unresolved declaration: ' + node.text + ' in ' + file);
          edits.push({ offset: node.end - 1, suffix });
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
      for (const { offset, suffix } of edits.reverse())
        source = source.slice(0, offset) + suffix + source.slice(offset);
      if (edits.length) writeFileSync(file, source);
    }
  }
}

export function pruneDeclarations(directory, entryPoints) {
  for (const file of entryPoints) {
    if (!existsSync(file)) throw new Error('Missing public declaration: ' + file);
  }
  const program = ts.createProgram(entryPoints, {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    types: [],
  });
  const reachable = new Set(program.getSourceFiles().map(file => path.resolve(file.fileName)));
  for (const file of ts.sys.readDirectory(directory, ['.d.ts'])) {
    if (!reachable.has(path.resolve(file))) unlinkSync(file);
  }
}
