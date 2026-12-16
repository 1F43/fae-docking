/** Mounts a React workspace and splitter from the packed Docking package for browser checks. */

import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DockWorkspace } from '@fae-suite/docking/react';
import { Splitter } from '@fae-suite/docking/splitter/react';
import { panels, ready, splitter } from './settings';

const components = { Editor: () => <input aria-label="Draft" />, Outline: () => <p>Outline</p> };
function App() {
  const [horizontal, setHorizontal] = useState(false);
  return <><button onClick={() => setHorizontal(true)}>Rotate</button>
    <Splitter {...splitter(horizontal ? 'horizontal' : 'vertical')} />
    <DockWorkspace components={components} initialPanels={panels} onReady={ready} /></>;
}
const root = createRoot(document.querySelector('main')!);
root.render(<App />);
Object.assign(window, { unmount: () => root.unmount() });
