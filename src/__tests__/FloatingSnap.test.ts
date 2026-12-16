/** Checks that floating snap snaps workspace edges in both axes, and releases outside the threshold. */

import { expect, it } from 'vitest';
import { snapFloating } from '../browser/floatingSnap';

const area = { x: 20, y: 40, width: 800, height: 600 };
const box = { x: 22, y: 394, width: 320, height: 240 };
const neighbor = { x: 406, y: 200, width: 180, height: 125 };

it('snaps workspace edges in both axes, and releases outside the threshold', () => {
  expect(snapFloating(box, area, [], 4)).toEqual({ ...box, x: 20, y: 400 });
  const beyond = { ...box, x: 10, y: 410 };
  expect(snapFloating(beyond, area, [], 4)).toEqual(beyond);
});

it('uses the nearest neighboring edge and preserves the configured gap', () => {
  expect(snapFloating({ ...box, x: 79, y: 203 }, area, [neighbor], 5)).toEqual({
    ...box,
    x: 81,
    y: 200,
  });
  const distant = { ...box, x: 79, y: 386 };
  expect(snapFloating(distant, area, [neighbor], 5)).toEqual(distant);
});
