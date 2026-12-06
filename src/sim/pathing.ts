// shortcut: the kitchen floor is open (all stations stand at the walls and every standSpot
// is inside the free middle), so a straight line is always a valid path.
// Add a waypoint graph + A* when the layout gets an island or another obstacle.
export function pathLength(from: [number, number], to: [number, number]) {
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}
