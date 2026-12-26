/** Where a slide goes on the 2D canvas until somebody moves it: a plain grid, four across. */
const GRID_COLS = 4;
const CELL_W = 1600;
const CELL_H = 900;
const CELL_MARGIN = 200;

export function autoLayoutPos(index: number) {
  return {
    x: (index % GRID_COLS) * (CELL_W + CELL_MARGIN) + 400,
    y: Math.floor(index / GRID_COLS) * (CELL_H + CELL_MARGIN) + 400,
  };
}

interface PlacedFrame { topic_id: string }

/**
 * The canvas only stores a place for a slide once the course has been opened
 * there. Anything that reads those places directly has to fill in the rest, or
 * those slides are silently left out.
 */
export function fillMissingFrames<T extends PlacedFrame>(frames: T[], topicIds: string[]) {
  const placed = new Set(frames.map((f) => f.topic_id));
  const missing = topicIds.filter((id) => !placed.has(id));
  return [...frames, ...missing.map((topic_id, i) => ({
    id: `auto-${topic_id}`,
    topic_id,
    ...autoLayoutPos(frames.length + i),
    zoom: 1,
    rotation: 0,
    width: CELL_W,
    height: CELL_H,
    order_index: frames.length + i,
    enter_transition: 'zoom',
    hold_ms: 0,
    hidden: false,
    background_url: null,
    background_color: null,
  }))];
}
