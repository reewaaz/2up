import type { SlingObject } from './types.ts';

/**
 * Fowl Play tower blueprints in a 560 × 860 portrait world.
 * `held` lists the objects a piece supports: knocking a piece drops everything
 * above it (one pillar gone can bring the whole stack down).
 * Every layout has three pigs.
 */
export const SLING_LAYOUTS: SlingObject[][] = [
  /* 1 · Pig Hut */
  [
    { id: 'pillarL', kind: 'wood', shape: 'rect', x: 345, y: 744, w: 18, h: 96, held: ['beam'] },
    { id: 'pillarR', kind: 'wood', shape: 'rect', x: 505, y: 744, w: 18, h: 96, held: ['beam'] },
    { id: 'beam', kind: 'wood', shape: 'rect', x: 425, y: 686, w: 196, h: 20, held: ['pigMid', 'crate'] },
    { id: 'crate', kind: 'wood', shape: 'rect', x: 478, y: 655, w: 44, h: 42, held: ['pigTop'] },
    { id: 'pigGround', kind: 'pig', shape: 'circle', x: 425, y: 768, r: 24, held: [] },
    { id: 'pigMid', kind: 'pig', shape: 'circle', x: 385, y: 654, r: 22, held: [] },
    { id: 'pigTop', kind: 'pig', shape: 'circle', x: 478, y: 612, r: 22, held: [] },
  ],
  /* 2 · Twin Towers */
  [
    { id: 'p1', kind: 'wood', shape: 'rect', x: 300, y: 748, w: 18, h: 88, held: ['beam1'] },
    { id: 'p2', kind: 'wood', shape: 'rect', x: 392, y: 748, w: 18, h: 88, held: ['beam1'] },
    { id: 'beam1', kind: 'wood', shape: 'rect', x: 346, y: 694, w: 130, h: 20, held: ['pig1'] },
    { id: 'pig1', kind: 'pig', shape: 'circle', x: 346, y: 662, r: 22, held: [] },
    { id: 'p3', kind: 'wood', shape: 'rect', x: 470, y: 748, w: 16, h: 88, held: ['beam2'] },
    { id: 'p4', kind: 'wood', shape: 'rect', x: 540, y: 748, w: 16, h: 88, held: ['beam2'] },
    { id: 'beam2', kind: 'wood', shape: 'rect', x: 505, y: 694, w: 100, h: 20, held: ['pig2'] },
    { id: 'pig2', kind: 'pig', shape: 'circle', x: 505, y: 662, r: 22, held: [] },
    { id: 'pig3', kind: 'pig', shape: 'circle', x: 425, y: 770, r: 22, held: [] },
  ],
  /* 3 · Stone Fort */
  [
    { id: 'base', kind: 'stone', shape: 'rect', x: 425, y: 776, w: 176, h: 30, held: ['pigA', 'pigB', 'pillarL', 'pillarR'] },
    { id: 'pigA', kind: 'pig', shape: 'circle', x: 385, y: 739, r: 22, held: [] },
    { id: 'pigB', kind: 'pig', shape: 'circle', x: 465, y: 739, r: 22, held: [] },
    { id: 'pillarL', kind: 'wood', shape: 'rect', x: 350, y: 723, w: 18, h: 76, held: ['beam'] },
    { id: 'pillarR', kind: 'wood', shape: 'rect', x: 500, y: 723, w: 18, h: 76, held: ['beam'] },
    { id: 'beam', kind: 'wood', shape: 'rect', x: 425, y: 675, w: 170, h: 20, held: ['pigC'] },
    { id: 'pigC', kind: 'pig', shape: 'circle', x: 425, y: 643, r: 22, held: [] },
  ],
];
