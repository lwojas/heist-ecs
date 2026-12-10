import { System } from "../System.js";
import { nav, now, isAlive } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";

// Turns a PathFollowComponent goal into a waypoint list (A*) and steers the
// entity's MoveComponent along it. Used identically by civilians and police.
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
        pf.path = nav().findPath(pos.x, pos.y, pf.goal.x, pf.goal.y, { radius: radius - 1 });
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
  }
}
