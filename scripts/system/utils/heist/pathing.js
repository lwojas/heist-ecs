import { dist } from "./geometry.js";

// Ask an entity to walk somewhere. PathFollowSystem does the A* and steering.
export function setGoal(entity, x, y, run = false) {
  const pf = entity.getComponent("PathFollowComponent");
  if (!pf) return;
  pf.run = run;
  if (pf.goal && !pf.arrived && dist(pf.goal.x, pf.goal.y, x, y) < 24) return;
  pf.goal = { x, y };
  pf.arrived = false;
  pf.path = [];
  pf.index = 0;
  pf.repathAt = 0;
}

export function stopMoving(entity) {
  const pf = entity.getComponent("PathFollowComponent");
  if (!pf) return;
  pf.goal = null;
  pf.path = [];
  pf.arrived = true;
  pf.run = false;
  const move = entity.getComponent("MoveComponent");
  if (move) {
    move.intentX = 0;
    move.intentY = 0;
    move.run = false;
  }
}

export function faceToward(entity, x, y) {
  const pos = entity.getComponent("Position");
  const move = entity.getComponent("MoveComponent");
  move.facing = Math.atan2(y - pos.y, x - pos.x);
  move.lockFacing = true;
}
