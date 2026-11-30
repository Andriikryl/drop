/**
 * Home composition. Same idea as the reference: a 12-column grid with a square
 * module. Three main columns of 4 grid columns each.
 *
 *   Tile  = gallery(project, mediaIndex, cols, rows)
 *   Block = array of vertical stacks placed side by side
 *           (stack widths must sum to 4, stack heights must be equal)
 *   Column = vertical sequence of blocks
 */
export interface Tile {
  slug: string;
  media: number;
  cols: number;
  rows: number;
}
export type Block = Tile[][];

const g = (slug: string, media: number, cols: number, rows: number): Tile => ({ slug, media, cols, rows });

export const columns: Block[][] = [
  [
    [[g('light-tubes', 0, 2, 3)], [g('isaac', 1, 2, 2), g('signal', 1, 2, 1)]],
    [[g('glass-grid', 0, 4, 2)]],
    [[g('goo', 0, 2, 2)], [g('radio-alice', 1, 2, 2)]],
    [[g('field-notes', 0, 1, 2)], [g('unwoven', 0, 3, 2)]],
  ],
  [
    [[g('bubbles', 2, 4, 2)]],
    [[g('infinite-canvas', 0, 2, 2)], [g('isaac', 2, 2, 1), g('signal', 1, 2, 1)]],
    [[g('field-notes', 1, 2, 3)], [g('xylophone', 0, 2, 3)]],
    [[g('curve-gallery', 0, 4, 1)]],
  ],
  [
    [[g('signal', 2, 1, 2)], [g('mono', 2, 3, 2)]],
    [[g('depth-gallery', 0, 2, 3)], [g('field-notes', 2, 2, 2), g('isaac', 2, 2, 1)]],
    [[g('cloth-posters', 0, 4, 2)]],
    [[g('field-notes', 1, 2, 2)], [g('signal', 1, 2, 2)]],
  ],
];
