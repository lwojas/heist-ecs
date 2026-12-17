import { circleVsCar } from "./carPhysics.js";
import { entityManager, nav } from "./world.js";

// Things in the way that are not part of the map, for pathfinding to route round (NavGrid.findPath `avoid`).
// A parked car is solid to anyone on foot, but it is not in the nav grid: cars move, and the grid also serves cars
// themselves, sight lines and sound. So pathfinding is told about the cars that are not going anywhere, per search.

const STILL = 12; // px/s: a car slower than this is parked, stopped or wrecked
const MARGIN = 0.75; // of a cell: how far from the car a cell centre must be to count as clear of it
const AT_GOAL = 10; // px beyond the car itself: a goal this close to a car is the car (walk up to it), not something past it

// Every car that is not moving, with the grid cells it takes up. Cheap enough to do once a tick.
export function stationaryCars() {
  const grid = nav();
  const out = [];
  for (const e of entityManager().world) {
    const v = e.getComponent("VehicleComponent");
    if (!v || Math.hypot(v.vx, v.vy) > STILL) continue;
    const at = e.getComponent("Position");
    const body = { x: at.x, y: at.y, v };
    const cells = [];
    const reach = v.radius + grid.cell;
    for (let cy = grid.cellOf(at.y - reach); cy <= grid.cellOf(at.y + reach); cy++) {
      for (let cx = grid.cellOf(at.x - reach); cx <= grid.cellOf(at.x + reach); cx++) {
        if (grid.inBounds(cx, cy) && circleVsCar(body, grid.centerOf(cx), grid.centerOf(cy), grid.cell * MARGIN)) cells.push(grid.idx(cx, cy));
      }
    }
    out.push({ id: e.id, x: at.x, y: at.y, radius: v.radius, cells });
  }
  return out;
}

// The cells to route round on the way to `goal`: those of every stationary car except one the goal is on or beside
// (an officer walking to a patrol car to get in must be able to reach it)
export function avoidFor(cars, goal) {
  const avoid = new Set();
  for (const c of cars) {
    if (Math.hypot(c.x - goal.x, c.y - goal.y) < c.radius + AT_GOAL) continue;
    for (const i of c.cells) avoid.add(i);
  }
  return avoid;
}
