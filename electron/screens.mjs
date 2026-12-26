/**
 * Who sees what when a second screen is connected: the laptop's own screen for
 * the person presenting, the other one for the show. "Swap" goes on to the next
 * possibility, for the rare case that this guess is wrong.
 */
export function placeScreens(displays, primaryId, turn = 0) {
  if (displays.length < 2) return null;
  const own = displays.find((d) => d.internal) ?? displays.find((d) => d.id === primaryId) ?? displays[0];
  const order = [own, ...displays.filter((d) => d !== own)];
  const pairs = order.flatMap((presenter) => order.filter((d) => d !== presenter).map((show) => ({ presenter, show })));
  return pairs[turn % pairs.length];
}

/** Most of a screen, in its middle. */
export function deskBounds(area) {
  const width = Math.min(area.width, Math.max(1000, Math.round(area.width * 0.94)));
  const height = Math.min(area.height, Math.max(640, Math.round(area.height * 0.92)));
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}
