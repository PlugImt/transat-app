/**
 * Pure helpers of the long-press-and-drag selection of the photo grid (no React, no imports: unit tested with
 * node:test).
 */

type HitTile = {
  x: number;
  y: number;
  width: number;
  height: number;
  photo: { id: string; media_type: string };
};

type HitRow =
  | { type: "header"; offset: number; height: number }
  | { type: "row"; offset: number; height: number; tiles: HitTile[] };

/**
 * Index (in the viewer's image order) of the image under a point of the list, from the precomputed layout: no view
 * is measured. `contentY` is in scroll content coordinates; `rowsStart` is where the first row starts in them.
 * Headers, gaps between tiles and videos give null.
 */
export const imageIndexAt = (
  rows: readonly HitRow[],
  rowsStart: number,
  imageIndex: ReadonlyMap<string, number>,
  x: number,
  contentY: number,
): number | null => {
  const y = contentY - rowsStart;
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const row = rows[mid];
    if (y < row.offset) hi = mid - 1;
    else if (y >= row.offset + row.height) lo = mid + 1;
    else {
      if (row.type !== "row") return null;
      const localY = y - row.offset;
      const tile = row.tiles.find(
        (t) =>
          x >= t.x &&
          x < t.x + t.width &&
          localY >= t.y &&
          localY < t.y + t.height,
      );
      if (!tile || tile.photo.media_type !== "image") return null;
      return imageIndex.get(tile.photo.id) ?? null;
    }
  }
  return null;
};

/**
 * What changes when the finger moves from image `from` to image `to`, starting from `anchor`: images between the
 * anchor and the finger take the drag's state (`select`), images the range no longer covers go back to the state
 * they had before the drag. Only the images whose target changed are returned.
 */
export const dragRangeUpdate = ({
  ids,
  anchor,
  from,
  to,
  select,
  selectedBefore,
}: {
  ids: readonly string[];
  anchor: number;
  /** Where the finger was; equal to `anchor` on the first update. */
  from: number;
  to: number;
  select: boolean;
  selectedBefore: (id: string) => boolean;
}) => {
  const lo = Math.min(anchor, to);
  const hi = Math.max(anchor, to);
  const start = Math.min(lo, anchor, from);
  const end = Math.max(hi, anchor, from);
  const toSelect: string[] = [];
  const toDeselect: string[] = [];
  for (let i = start; i <= end; i++) {
    const id = ids[i];
    if (id === undefined) continue;
    const wanted = i >= lo && i <= hi ? select : selectedBefore(id);
    (wanted ? toSelect : toDeselect).push(id);
  }
  return { toSelect, toDeselect };
};

/**
 * Pixels to scroll per frame while the finger rests near an edge of the visible list: faster the deeper it goes,
 * 0 outside the edge zones. `top` and `bottom` bound the visible area (overlays excluded).
 */
export const autoScrollStep = (
  y: number,
  top: number,
  bottom: number,
  edge = 80,
  max = 22,
) => {
  if (y < top + edge) {
    const depth = Math.min(1, (top + edge - y) / edge);
    return -Math.ceil(max * depth);
  }
  if (y > bottom - edge) {
    const depth = Math.min(1, (y - (bottom - edge)) / edge);
    return Math.ceil(max * depth);
  }
  return 0;
};
