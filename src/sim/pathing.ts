// shortcut: the kitchen floor is open (all stations stand at the walls and every standSpot
// is inside the free middle), so a straight line is always a valid path.
// Add a waypoint graph + A* when the layout gets an island or another obstacle.
/** The free middle of the kitchen floor: every standSpot is inside; free-mode targets are clamped to it. */
export const FREE_AREA = { minX: -4.8, maxX: 4.4, minZ: -2.5, maxZ: 2.4 };

export function clampToFloor(x: number, z: number): [number, number] {
  const c = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [c(x, FREE_AREA.minX, FREE_AREA.maxX), c(z, FREE_AREA.minZ, FREE_AREA.maxZ)];
}

export function pathLength(from: [number, number], to: [number, number]) {
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}
