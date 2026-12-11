import { System } from "../System.js";
import { nav, isAlive } from "../utils/heist/world.js";

const KNOCK_FADE = 6; // 1/s

// Integrates MoveComponent intent into Position with wall sliding.
// Position is authoritative; sprites follow it (see ActorSpriteSystem).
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
      const pos = entity.getComponent("Position");
      const actor = entity.getComponent("ActorComponent");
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

      // A car's shove (see VehicleSystem.shoveWalkers) rides on top of our own pace and fades
      const fade = Math.exp(-KNOCK_FADE * dt);
      move.knockX = Math.abs(move.knockX) < 1 ? 0 : move.knockX * fade;
      move.knockY = Math.abs(move.knockY) < 1 ? 0 : move.knockY * fade;
      const result = nav().moveCircle(pos.x, pos.y, (move.vx + move.knockX) * dt, (move.vy + move.knockY) * dt, actor.radius);
      pos.x = result.x;
      pos.y = result.y;
      move.moving = Math.hypot(move.vx, move.vy) > 8;
      if (!move.lockFacing && move.moving) move.facing = Math.atan2(move.vy, move.vx);
      move.lockFacing = false;
    }
  }
}
