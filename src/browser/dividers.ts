/** Connects measure, proximity, and geometry for dividers. */

import {
  AlignedResizeRegistry,
  boundarySnapRatios,
  replaceResizeNodes,
  snapBoundaryRatio,
  type ResizeBoundary,
  type ResizeParticipant,
} from '../splitter/alignedResize';
import { splitterElement } from '../splitter/element';
import { observeResizeGroups, type MeasuredResizeGroup } from '../splitter/measure';
import { observeResizeProximity } from '../splitter/proximity';
import type { SplitterProps } from '@fae-suite/core/splitter';
import { position, sameBounds, type Divider, type DividerBand } from './geometry';
import type { BrowserLayout } from './types';

function positionDivider(element: HTMLElement, divider: Divider) {
  const { bounds, horizontal } = divider;
  const size = horizontal ? bounds.width : bounds.height;
  const extra = Math.max(0, 4 - size);
  position(
    element,
    horizontal
      ? { ...bounds, x: bounds.x - extra / 2, width: size + extra }
      : { ...bounds, y: bounds.y - extra / 2, height: size + extra },
  );
}

interface ResizeLayout {
  translate(key: string): string;
  current(): BrowserLayout;
  preview(layout: BrowserLayout): void;
  commit(layout: BrowserLayout): void;
  enabled(): boolean;
}

type Control = ReturnType<typeof splitterElement>;
interface Segment {
  control: Control;
  boundary: ResizeBoundary;
  divider: Divider;
}
interface Grip {
  host: HTMLElement;
  guide: HTMLElement;
  control: Control;
  group: MeasuredResizeGroup;
}

export class DockDividers {
  private readonly registry = new AlignedResizeRegistry();
  private readonly segments = new Map<string, Segment>();
  private readonly byElement = new Map<HTMLElement, Segment>();
  private readonly grips = new Map<string, Grip>();
  private readonly overlay: HTMLElement;
  private readonly pointer = { x: NaN, y: NaN };
  private readonly stopMeasuring: () => void;
  private stopProximity = () => {};
  private active?: Control;

  constructor(
    private readonly root: HTMLElement,
    private readonly layout: ResizeLayout,
  ) {
    this.overlay = root.ownerDocument.createElement('div');
    this.overlay.className = 'dock-aligned-overlay';
    root.append(this.overlay);
    this.stopMeasuring = observeResizeGroups(root, this.registry, (groups, locals) =>
      this.showGroups(groups, locals),
    );
  }

  private capture(segment: Segment, band?: DividerBand): ResizeParticipant {
    const d = segment.divider,
      original = this.layout.current();
    const box = this.root.getBoundingClientRect();
    const scale = d.horizontal
      ? box.width / (this.root.clientWidth || 1)
      : box.height / (this.root.clientHeight || 1);
    const plan = band?.plan();
    let delta = 0;
    const valid = () => this.layout.current() === original && segment.control.element.isConnected;
    const replacement = () =>
      plan ? plan.replacement(delta / scale) : d.replacement(d.ratio + delta / (d.extent * scale));
    return {
      node: d.node,
      minDelta: (plan?.minDelta ?? (d.min - d.ratio) * d.extent) * scale,
      maxDelta: (plan?.maxDelta ?? (d.max - d.ratio) * d.extent) * scale,
      valid,
      replacement,
      preview: (value) => {
        if (!valid()) return;
        delta = value;
        this.layout.preview(
          value ? replaceResizeNodes(original, new Map([[d.node, replacement()]])) : original,
        );
      },
      restore: () => {
        if (valid()) this.layout.preview(original);
      },
    };
  }

  private props(segments: Segment[], control: Control, group?: MeasuredResizeGroup): SplitterProps {
    const first = segments[0].divider,
      vertical = first.horizontal;
    const rect = this.root.getBoundingClientRect();
    const scale = vertical
      ? rect.width / (this.root.clientWidth || 1)
      : rect.height / (this.root.clientHeight || 1);
    const extent = group?.extent ?? first.extent * scale;
    const ratio = group ? 0.5 : first.ratio;
    const min = this.layout.enabled() ? (group?.minRatio ?? first.min) : ratio;
    const max = this.layout.enabled() ? (group?.maxRatio ?? first.max) : ratio;
    const original = this.layout.current();
    const dividers = segments.map((segment) => segment.divider);
    const local = group?.localSize ? group.segments[0].boundary.capture() : null;
    const nextLayout = (next: number) => {
      if (next === ratio) return original;
      const delta = (next - ratio) * extent;
      return replaceResizeNodes(
        original,
        new Map(dividers.map((d) => [d.node, d.replacement(d.ratio + delta / (d.extent * scale))])),
      );
    };
    let snaps: number[] = [],
      prior: string | null = null;
    const body = this.root.ownerDocument.body;
    return {
      direction: vertical ? 'vertical' : 'horizontal',
      label: this.layout.translate(group && !group.localSize ? 'Resize aligned panels' : 'Resize panels'),
      minRatio: min,
      maxRatio: max,
      ratio,
      getContainerSize: () => extent,
      onDragStart: () => {
        this.active = control;
        this.registry.resizing = true;
        this.root.toggleAttribute('data-dock-resizing', true);
        prior = body.getAttribute('data-dock-resizing');
        body.setAttribute('data-dock-resizing', 'true');
        const box = control.element.getBoundingClientRect();
        snaps = boundarySnapRatios(
          this.registry,
          group?.segments ?? [
            {
              boundary: segments[0].boundary,
              coordinate: vertical ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2,
              start: vertical ? box.top : box.left,
              end: vertical ? box.bottom : box.right,
            },
          ],
          ratio,
          extent,
          min,
          max,
        );
        if (group) control.element.parentElement!.dataset.resizing = 'true';
      },
      snapRatio: (next) => snapBoundaryRatio(next, snaps, extent),
      onRatioPreview: (next) => {
        if (original !== this.layout.current()) return;
        if (local) local.preview((next - ratio) * extent);
        else this.layout.preview(nextLayout(next));
        if (group)
          control.element.parentElement!.style.transform = `translate${vertical ? 'X' : 'Y'}(${((next - ratio) * extent) / scale}px)`;
      },
      onRatioCommit: (next) => {
        if (original === this.layout.current())
          this.layout.commit(
            local
              ? replaceResizeNodes(original, new Map([[local.node, local.replacement()]]))
              : nextLayout(next),
          );
      },
      onDragEnd: () => {
        this.active = undefined;
        this.registry.resizing = false;
        this.root.removeAttribute('data-dock-resizing');
        if (prior === null) body.removeAttribute('data-dock-resizing');
        else body.setAttribute('data-dock-resizing', prior);
        const host = control.element.parentElement;
        if (group && host) {
          host.style.transform = '';
          delete host.dataset.resizing;
        }
        this.registry.invalidate();
      },
    };
  }

  preview(dividers: Divider[]) {
    for (const divider of dividers) {
      const segment = this.segments.get(divider.path);
      if (segment) positionDivider(segment.control.element, divider);
    }
  }

  render(dividers: Divider[], gap: number, thumbSize = 24, selectionOnly = false) {
    let changed = !selectionOnly || this.segments.size !== dividers.length;
    this.registry.gap = gap;
    this.registry.thumbSize = thumbSize;
    const live = new Set(dividers.map((d) => d.path));
    for (const [key, segment] of this.segments) {
      if (live.has(key)) continue;
      segment.control.dispose();
      this.registry.boundaries.delete(segment.boundary);
      this.byElement.delete(segment.control.element);
      segment.control.element.remove();
      this.segments.delete(key);
    }
    for (const divider of dividers) {
      let segment = this.segments.get(divider.path);
      if (selectionOnly && segment) {
        const previous = segment.divider;
        if (sameBounds(previous.bounds, divider.bounds) && previous.min === divider.min && previous.max === divider.max &&
            previous.ratio === divider.ratio && previous.extent === divider.extent && previous.horizontal === divider.horizontal) {
          segment.divider = divider;
          continue;
        }
      }
      changed = true;
      if (!segment) {
        const getProps = (): SplitterProps => this.props([segment!], segment!.control);
        const control = splitterElement(this.root.ownerDocument, 'segment', getProps);
        control.element.classList.add('ui-browser-divider');
        control.element.dataset.divider = divider.path;
        const boundary: ResizeBoundary = {
          element: control.element,
          vertical: divider.horizontal,
          capture: () => this.capture(segment!),
          localSegments: () => {
            const d = segment!.divider;
            const box = this.root.getBoundingClientRect();
            const start = d.horizontal ? box.top : box.left;
            const scale = d.horizontal
              ? box.height / (this.root.clientHeight || 1)
              : box.width / (this.root.clientWidth || 1);
            return d.bands().map((band, index) => ({
              start: start + band.start * scale,
              end: start + band.end * scale,
              capture: () => this.capture(segment!, segment!.divider === d ? band : segment!.divider.bands()[index]),
            }));
          },
        };
        segment = { control, divider, boundary };
        this.segments.set(divider.path, segment);
        this.byElement.set(control.element, segment);
        this.registry.boundaries.add(boundary);
        this.root.append(control.element);
      }
      segment.divider = divider;
      segment.boundary.vertical = divider.horizontal;
      positionDivider(segment.control.element, divider);
      segment.control.update({
        direction: divider.horizontal ? 'vertical' : 'horizontal',
        ratio: divider.ratio,
        minRatio: this.layout.enabled() ? divider.min : divider.ratio,
        maxRatio: this.layout.enabled() ? divider.max : divider.ratio,
      });
    }
    if (changed) this.registry.invalidate();
  }

  private showGroups(aligned: MeasuredResizeGroup[], locals: MeasuredResizeGroup[]) {
    const groups = [...aligned, ...locals];
    const keyOf = (g: MeasuredResizeGroup) => g.key + ':' + (g.localIndex ?? 'group');
    this.stopProximity();
    const live = new Set(groups.map(keyOf));
    for (const [key, grip] of this.grips) {
      if (live.has(key)) continue;
      grip.control.dispose();
      grip.host.remove();
      this.grips.delete(key);
    }
    for (const group of groups) {
      let grip = this.grips.get(keyOf(group));
      if (!grip) {
        const doc = this.root.ownerDocument,
          host = doc.createElement('div'),
          guide = doc.createElement('div');
        host.className = group.localSize ? 'dock-local-separator' : 'dock-aligned-grip';
        if (!group.localSize) host.dataset.resizeGroup = String(group.key);
        guide.className = 'dock-group-guide';
        guide.setAttribute('aria-hidden', 'true');
        const getProps = (): SplitterProps => {
          const current = grip!.group;
          const segments = current.segments.flatMap((s) => this.byElement.get(s.boundary.element) ?? []);
          if (segments.length !== current.segments.length)
            return { direction: 'vertical', minRatio: 0.5, maxRatio: 0.5, getContainerSize: () => 0 };
          return this.props(segments, grip!.control, current);
        };
        const control = splitterElement(doc, group.localSize ? 'segment' : 'aligned', getProps);
        if (!group.localSize) host.append(guide);
        else control.element.classList.add('ui-browser-divider');
        host.append(control.element);
        this.overlay.append(host);
        grip = { group, control, host, guide };
        this.grips.set(keyOf(group), grip);
      }
      grip.group = group;
      grip.host.dataset.axis = group.segments[0].boundary.vertical ? 'vertical' : 'horizontal';
      grip.host.style.left = group.x + 'px';
      grip.host.style.top = group.y + 'px';
      if (group.localSize) position(grip.control.element, { x: 0, y: 0, ...group.localSize });
      if (group.guide)
        position(grip.guide, { ...group.guide, x: group.guide.x - group.x, y: group.guide.y - group.y });
      grip.control.update({
        direction: group.segments[0].boundary.vertical ? 'vertical' : 'horizontal',
        label: this.layout.translate(group.localSize ? 'Resize panels' : 'Resize aligned panels'),
        minRatio: this.layout.enabled() ? group.minRatio : 0.5,
        maxRatio: this.layout.enabled() ? group.maxRatio : 0.5,
      });
    }
    this.stopProximity = observeResizeProximity(this.overlay, aligned, this.registry, this.pointer);
  }

  cancel() {
    this.active?.cancel();
  }
  dispose() {
    this.cancel();
    this.stopMeasuring();
    this.stopProximity();
    for (const { control } of this.segments.values()) {
      control.dispose();
      control.element.remove();
    }
    for (const { control } of this.grips.values()) control.dispose();
    this.overlay.replaceChildren();
    this.overlay.remove();
    this.segments.clear();
    this.byElement.clear();
    this.grips.clear();
    this.registry.boundaries.clear();
  }
}
