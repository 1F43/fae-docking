/** Provides split tracks for splitter. */

import type { LayoutNode, SplitNode } from './types';

export interface SplitTrack { node: LayoutNode; weight: number; }

/** Flatten only the current axis; perpendicular subtrees remain one track. */
export function collectSameDirectionTracks(node: LayoutNode, direction: SplitNode['direction'], weight = 1): SplitTrack[] {
  const tracks: SplitTrack[] = [];
  const visit = (current: LayoutNode, currentWeight: number) => {
    if (current.type !== 'split' || current.direction !== direction) {
      tracks.push({ node: current, weight: currentWeight });
      return;
    }
    visit(current.first, currentWeight * current.ratio);
    visit(current.second, currentWeight * (1 - current.ratio));
  };
  visit(node, weight);
  return tracks;
}

/** Aggregate weights while rebuilding, so each node is visited once per commit. */
export function updateSameDirectionRatios(node: LayoutNode, direction: SplitNode['direction'], trackWeights: Map<LayoutNode, number>): LayoutNode {
  // Weights that do not cover every track would collapse ratios to 0 or 1; fall back to equal shares.
  const usable = (weight: number | undefined): weight is number => weight !== undefined && Number.isFinite(weight) && weight > 0;
  const covered = collectSameDirectionTracks(node, direction).every(track => usable(trackWeights.get(track.node)));
  const visit = (current: LayoutNode): { node: LayoutNode; weight: number } => {
    if (current.type !== 'split' || current.direction !== direction) return { node: current, weight: covered ? trackWeights.get(current)! : 1 };
    const first = visit(current.first), second = visit(current.second);
    const weight = first.weight + second.weight;
    const ratio = weight > 0 ? first.weight / weight : current.ratio;
    return {
      node: first.node === current.first && second.node === current.second && ratio === current.ratio
        ? current : { ...current, first: first.node, second: second.node, ratio },
      weight,
    };
  };
  return visit(node).node;
}
