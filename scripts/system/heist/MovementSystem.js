import { System } from "../System.js";
import { isAlive } from "../utils/heist/world.js";

// Turns MoveComponent intent into a desired velocity (vx, vy). PhysicsSystem then
// integrates it with the Arcade world and slides along walls, so all collision
// lives in one place. Position is authoritative; sprites follow it (ActorSpriteSystem).
export class MovementSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "Position",
      "MoveComponent",
      "ActorComponent",
    ]);
  }

  update(dt) {
    for (const entity of this.entities) {
      const move = entity.getComponent("MoveComponent");
      if (move.frozen || !isAlive(entity)) {
        move.vx = move.vy = 0;
        move.moving = false;
        move.lockFacing = false;
        continue;
      }
      const len = Math.hypot(move.intentX, move.intentY);
      const ix = len > 1 ? move.intentX / len : move.intentX;
      const iy = len > 1 ? move.intentY / len : move.intentY;
      const speed = move.speed * (move.run ? move.runMult : 1) * move.speedFactor;
      // Quick acceleration so movement feels tight but not twitchy
      const blend = Math.min(1, dt * 14);
      move.vx += (ix * speed - move.vx) * blend;
      move.vy += (iy * speed - move.vy) * blend;

      move.moving = Math.hypot(move.vx, move.vy) > 8;
      if (!move.lockFacing && move.moving) move.facing = Math.atan2(move.vy, move.vx);
      move.lockFacing = false;
    }
  }
}
