/** Shares the registry of aligned splitters across a React dock layout. */

import { createContext } from 'react';
import type { AlignedResizeRegistry } from '../splitter/alignedResize';

export const AlignedResizeContext = createContext<AlignedResizeRegistry | null>(null);
