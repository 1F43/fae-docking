/** Renders the Docking splitter with its existing markup and shared resize interaction. */

import React, { useEffect, useRef, useState } from 'react';

import { alignedGripPath, segmentStyle, splitterInteraction, standaloneStyle, type SplitterProps } from '@fae-suite/core/splitter';
import { useDockText } from './LocaleProvider';

export type { SplitterProps } from '@fae-suite/core/splitter';

export function Splitter(props: SplitterProps) {
  const { direction, ratio = 0.5, minRatio = 0.05, maxRatio = 0.95,
    grip = 'segment', label, dockBoundary = false, className } = props;
  const [active, setActive] = useState(false);
  const text = useDockText();
  const interaction = useRef<ReturnType<typeof splitterInteraction> | null>(null);
  if (!interaction.current) interaction.current = splitterInteraction(setActive);
  useEffect(() => () => interaction.current?.dispose(), []);
  const vertical = direction === 'vertical';
  return <div role="separator" aria-label={label ?? text.resizePanels} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    aria-valuemin={Math.round(minRatio * 100)} aria-valuemax={Math.round(maxRatio * 100)} aria-valuenow={Math.round(ratio * 100)}
    aria-disabled={maxRatio - minRatio < 1e-9 || undefined}
    className={className ? 'ui-splitter dock-splitter ' + className : 'ui-splitter dock-splitter'} data-grip={grip} data-active={active || undefined} data-dock-boundary={dockBoundary || undefined}
    tabIndex={maxRatio - minRatio < 1e-9 ? -1 : 0} data-resize={vertical ? 'h' : 'v'}
    onPointerDown={e => interaction.current!.start(e, e.currentTarget, props)}
    onKeyDown={e => interaction.current!.key(e, e.currentTarget, props)}
    style={grip === 'aligned' ? undefined : standaloneStyle(props)}>
    {grip === 'aligned' ? <svg className="ui-splitter-grip" viewBox="0 0 24 24" aria-hidden="true">
      <path d={alignedGripPath} />
    </svg> : <div style={segmentStyle(vertical, active || dockBoundary)} />}
  </div>;
}
