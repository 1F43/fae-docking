# Docking

`@fae-suite/docking` builds resizable workspaces with docked panels, tab groups, split views, and floating windows. Register the views your application can open and let users rearrange them.

![A docking workspace with multiple resizable panels and tab groups](readme-assets/docking.jpg)

## Get started

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm install @fae-suite/docking` | `pnpm add @fae-suite/docking` | `yarn add @fae-suite/docking` | `bun add @fae-suite/docking` |

[Workspace API](https://github.com/1F43/fae-suite-showcase/blob/main/docking/catalog/docs/workspace-api.md) · [Playground guide](https://github.com/1F43/fae-suite-showcase/blob/main/docking/README.md)

## Open an editor and outline

Drag the Outline tab to rearrange the workspace.

<details>
<summary>TypeScript</summary>

```html
<div id="workspace" style="height: var(--dock-workspace-height)"></div>
<script type="module" src="./main.ts"></script>
```

```ts
import { createDock } from '@fae-suite/docking';
import '@fae-suite/docking/browser.css';

const dock = createDock(document.querySelector<HTMLElement>('#workspace')!, {
  panels: {
    Editor: {
      title: 'Editor',
      mount(host) {
        const input = host.ownerDocument.createElement('textarea');
        input.setAttribute('aria-label', 'Document text');
        host.append(input);
      },
    },
    Outline: {
      title: 'Outline',
      mount(host) {
        host.textContent = 'Document outline';
      },
    },
  },
  initialPanels: [
    { id: 'editor', component: 'Editor' },
    {
      id: 'outline',
      component: 'Outline',
      position: { referencePanel: 'editor', direction: 'right' },
    },
  ],
});

export const dispose = () => dock.dispose();
```

</details>

<details>
<summary>React</summary>

```tsx
import { DockWorkspace } from '@fae-suite/docking/react';
import type { DockPanelOptions } from '@fae-suite/docking';
import '@fae-suite/docking/browser.css';

function Editor() {
  return <textarea aria-label="Document text" />;
}

function Outline() {
  return <p>Document outline</p>;
}

const panels: DockPanelOptions[] = [
  { id: 'editor', component: 'Editor' },
  { id: 'outline', component: 'Outline',
    position: { referencePanel: 'editor', direction: 'right' } },
];

export default function Workspace() {
  return (
    <div style={{ height: 'var(--dock-workspace-height)' }}>
      <DockWorkspace components={{ Editor, Outline }} initialPanels={panels} />
    </div>
  );
}
```

</details>

<details>
<summary>Vue</summary>

```vue
<script setup lang="ts">
import { DockWorkspace } from '@fae-suite/docking/vue';
import type { DockPanelOptions } from '@fae-suite/docking';
import '@fae-suite/docking/browser.css';
import { h } from 'vue';

const Editor = () => h('textarea', { 'aria-label': 'Document text' });
const Outline = () => h('p', 'Document outline');

const components = { Editor, Outline };
const panels: DockPanelOptions[] = [
  { id: 'editor', component: 'Editor' },
  { id: 'outline', component: 'Outline',
    position: { referencePanel: 'editor', direction: 'right' } },
];
</script>

<template>
  <div style="height: var(--dock-workspace-height)">
    <DockWorkspace :components="components" :initial-panels="panels" />
  </div>
</template>
```

</details>

<details>
<summary>Angular</summary>

```ts
import '@fae-suite/docking/browser.css';
import { Component } from '@angular/core';
import { DockWorkspace } from '@fae-suite/docking/angular';
import type { DockPanelOptions } from '@fae-suite/docking';

@Component({ standalone: true, template: '<textarea aria-label="Document text"></textarea>' })
class Editor {}

@Component({ standalone: true, template: '<p>Document outline</p>' })
class Outline {}

@Component({
  selector: 'app-workspace',
  imports: [DockWorkspace],
  template: `
    <div style="height: var(--dock-workspace-height)">
      <dock-workspace [components]="components" [initialPanels]="panels" />
    </div>
  `,
})
export class Workspace {
  readonly components = { Editor, Outline };
  readonly panels: DockPanelOptions[] = [
    { id: 'editor', component: 'Editor' },
    { id: 'outline', component: 'Outline',
      position: { referencePanel: 'editor', direction: 'right' } },
  ];
}
```

</details>

<details>
<summary>Web Components</summary>

```html
<div id="workspace-host"></div>

<template id="workspace-template">
  <ui-workspace style="display: block; height: var(--dock-workspace-height)">
    <template data-panel="Editor" data-title="Editor">
      <textarea aria-label="Document text"></textarea>
    </template>
    <template data-panel="Outline" data-title="Outline">
      <p>Document outline</p>
    </template>
  </ui-workspace>
</template>
<script type="module" src="./main.ts"></script>
```

```ts
import '@fae-suite/docking/element';
import type { DockWorkspaceElement } from '@fae-suite/docking/element';
import '@fae-suite/docking/browser.css';

const template = document.querySelector('#workspace-template');
const host = document.querySelector('#workspace-host');
if (!(template instanceof HTMLTemplateElement) || !host) throw Error('Missing workspace');
const workspace = document.importNode(template.content, true).querySelector<DockWorkspaceElement>('ui-workspace');
if (!workspace) throw Error('Empty workspace template');

workspace.initialPanels = [
  { id: 'editor', component: 'Editor' },
  { id: 'outline', component: 'Outline',
    position: { referencePanel: 'editor', direction: 'right' } },
];

host.append(workspace);
```

</details>

## Build from source

Node.js 22.18+

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm ci` | `pnpm install` | `yarn install` | `bun install` |
| `npm run build` | `pnpm run build` | `yarn run build` | `bun run build` |
| `npm test` | `pnpm test` | `yarn test` | `bun run test` |
| `npm run check:package` | `pnpm run check:package` | `yarn run check:package` | `bun run check:package` |

## License

[MIT](LICENSE)
