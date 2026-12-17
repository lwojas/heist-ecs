import { System } from "../System.js";
import { nav, now, isAlive } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";
import { stationaryCars, avoidFor } from "../utils/heist/obstacles.js";

const SEPARATION_RADIUS = 46; // officers closer than this push apart
const SEPARATION_STRENGTH = 1.1;

// Turns a PathFollowComponent goal into a waypoint list (A*) and steers the
// entity's MoveComponent along it. Used identically by civilians and police.
// Paths route round parked cars (utils/heist/obstacles.js): they are not in the nav grid, so the search is told.
export class PathFollowSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "PathFollowComponent",
      "MoveComponent",
      "Position",
    ]);
  }

  update() {
    const t = now();
    let cars = null; // the stationary cars, worked out the first time someone needs a path this tick
    for (const entity of this.entities) {
      const pf = entity.getComponent("PathFollowComponent");
      const move = entity.getComponent("MoveComponent");
      const pos = entity.getComponent("Position");
      if (!isAlive(entity) || move.frozen) {
        move.intentX = move.intentY = 0;
        continue;
      }
      if (!pf.goal) {
        move.intentX = move.intentY = 0;
        move.run = false;
        continue;
      }
      if (t >= pf.repathAt || (!pf.path.length && !pf.arrived)) {
        const radius = entity.getComponent("ActorComponent")?.radius ?? 9;
        cars ??= stationaryCars();
        const avoid = avoidFor(cars, pf.goal);
        pf.path = nav().findPath(pos.x, pos.y, pf.goal.x, pf.goal.y, { radius: radius - 1, avoid });
        // cars across the only way through: walk it anyway rather than give up (the car will shove them clear)
        if (!pf.path.length && avoid.size) pf.path = nav().findPath(pos.x, pos.y, pf.goal.x, pf.goal.y, { radius: radius - 1 });
        pf.index = 0;
        pf.repathAt = t + 1.5;
        if (!pf.path.length) {
          // Unreachable: give up rather than walking into a wall
          pf.arrived = true;
          pf.goal = null;
          move.intentX = move.intentY = 0;
          continue;
        }
      }
      let target = pf.path[pf.index];
      while (target && dist(pos.x, pos.y, target.x, target.y) < 10) {
        pf.index++;
        target = pf.path[pf.index];
      }
      if (!target) {
        pf.arrived = dist(pos.x, pos.y, pf.goal.x, pf.goal.y) <= pf.arriveDist + 30;
        if (pf.arrived) pf.goal = null;
        move.intentX = move.intentY = 0;
        continue;
      }
      const d = dist(pos.x, pos.y, target.x, target.y);
      move.intentX = (target.x - pos.x) / d;
      move.intentY = (target.y - pos.y) / d;
      move.run = pf.run;
    }
    this.separatePolice();
  }

  // Officers share goals (last known position, standoff spots), so without this
  // they stack on one spot. A soft push on the steering intent spreads them out.
  separatePolice() {
    const cops = this.entities.filter((e) => e.hasComponent("PoliceTaskComponent") && isAlive(e));
    for (let i = 0; i < cops.length; i++) {
      const a = cops[i];
      const pa = a.getComponent("Position");
      const ma = a.getComponent("MoveComponent");
      for (let j = i + 1; j < cops.length; j++) {
        const b = cops[j];
        const pb = b.getComponent("Position");
        const d = dist(pa.x, pa.y, pb.x, pb.y);
        if (d >= SEPARATION_RADIUS) continue;
        // Exactly overlapping: pick a direction from the ids so the pair still splits
        const nx = d > 0.5 ? (pa.x - pb.x) / d : Math.cos(i + j);
        const ny = d > 0.5 ? (pa.y - pb.y) / d : Math.sin(i + j);
        const push = (1 - d / SEPARATION_RADIUS) * SEPARATION_STRENGTH;
        const mb = b.getComponent("MoveComponent");
        ma.intentX += nx * push;
        ma.intentY += ny * push;
        mb.intentX -= nx * push;
        mb.intentY -= ny * push;
      }
    }
    for (const c of cops) {
      const m = c.getComponent("MoveComponent");
      const len = Math.hypot(m.intentX, m.intentY);
      if (len > 1) {
        m.intentX /= len;
        m.intentY /= len;
      }
    }
  }
}
