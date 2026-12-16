/** Checks that dock localization bundles every message in every supported language. */

import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { DockPanelDialog, LocaleProvider, Splitter, dockMessages, resolveDockLocale, usePanelCloseGuard,
  type DockPolicy, type LayoutNode } from '../react';

afterEach(cleanup);

describe('docking localization', () => {
  it('bundles every message in every supported language', () => {
    const keys = Object.keys(dockMessages.en).sort();
    for (const [language, catalog] of Object.entries(dockMessages)) {
      expect(Object.keys(catalog).sort(), language).toEqual(keys);
      for (const value of Object.values(catalog)) expect(value.trim(), language).not.toBe('');
    }
  });

  it('resolves regional, unsupported, and invalid locales', () => {
    expect(resolveDockLocale('fr_CA')).toEqual({ locale: 'fr-CA', language: 'fr' });
    expect(resolveDockLocale('zh-Hans-CN').language).toBe('zh');
    expect(resolveDockLocale('ja')).toEqual({ locale: 'en', language: 'en' });
    expect(resolveDockLocale('%%')).toEqual({ locale: 'en', language: 'en' });
  });

  it('localizes layout chrome and switches language without resetting panel state', () => {
    function Panel() { const [count, setCount] = useState(0); return <button data-testid="panel" onClick={() => setCount(count + 1)}>{count}</button>; }
    function App({ locale }: { locale: string }) {
      const [layout, setLayout] = useState<LayoutNode>(() => leaf('a'));
      return <LocaleProvider locale={locale}><DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={() => <Panel />} /></LocaleProvider>;
    }
    const result = render(<App locale="de" />);
    fireEvent.click(screen.getByTestId('panel'));
    for (const label of ['Tab schließen', 'Panel als Dialog anzeigen', 'Panel ziehen', 'Panel einklappen']) expect(screen.getByLabelText(label)).toBeTruthy();
    fireEvent.doubleClick(screen.getByRole('tab'));
    expect(screen.getByLabelText('Tab-Name')).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText('Tab-Name'), { key: 'Escape' });
    result.rerender(<App locale="zh" />);
    expect(screen.getByLabelText('关闭标签')).toBeTruthy();
    expect(screen.queryByLabelText('Tab schließen')).toBeNull();
    expect(screen.getByTestId('panel').textContent).toBe('1');
  });

  it('localizes the merge target', () => {
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf('a'), leaf('b')));
      return <LocaleProvider locale="es"><DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <span>{id}</span>} /></LocaleProvider>;
    }
    const result = render(<App />);
    fireEvent.pointerDown(screen.getAllByLabelText('Arrastrar panel')[0], { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 30, clientY: 30 });
    const merge = result.container.querySelector('[data-dock-header-merge-target]')!;
    fireEvent.pointerEnter(merge);
    expect(merge.textContent).toBe('Combinar');
  });

  it('scopes overrides to their provider while nested providers inherit the locale', () => {
    render(<LocaleProvider locale="fr" messages={{ resizePanels: 'Custom' }}>
      <div data-testid="outer"><Splitter direction="vertical" getContainerSize={() => 100} /></div>
      <LocaleProvider><div data-testid="inner"><Splitter direction="vertical" getContainerSize={() => 100} /></div></LocaleProvider>
      <DockPanelDialog title={<b>Rich</b>} onClose={() => {}}>content</DockPanelDialog>
    </LocaleProvider>);
    expect(screen.getByTestId('outer').querySelector('[role="separator"]')!.getAttribute('aria-label')).toBe('Custom');
    expect(screen.getByTestId('inner').querySelector('[role="separator"]')!.getAttribute('aria-label')).toBe('Redimensionner les panneaux');
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Boîte de dialogue du panneau');
    expect(screen.getByRole('button', { name: 'Ancrer le panneau' }).textContent).toBe('Ancrer');
  });

  it('reports blocked closes as structured data', () => {
    const onCloseBlocked = vi.fn();
    function Panel({ id }: { id: string }) { usePanelCloseGuard(id, id === 'busy' ? 'Busy' : null); return null; }
    const policy: DockPolicy = { onCloseBlocked };
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => leaf(['busy', 'idle'], 'busy'));
      return <DockLayout layout={layout} onLayoutChange={setLayout} policy={policy} renderPanel={id => <Panel id={id} />} />;
    }
    render(<App />);
    act(() => { fireEvent.click(screen.getByLabelText('Close tab')); });
    expect(onCloseBlocked.mock.calls).toEqual([[{ closed: 0, blocked: 1, reason: 'Busy' }]]);
  });
});
