import { System } from "../System.js";
import { isAlive, clock } from "../utils/heist/world.js";
import { pawnKey } from "../utils/heist/characterArt.js";
import { weapons } from "../../data/heist/Weapons.js";
import { walk } from "../../data/heist/VisualStyle.js";

// Copies ECS state onto Phaser sprites: position, rotation and the pose
// texture (idle / weapon raised / hands up / dead), plus a walk cycle driven
// by distance travelled so feet never skate. Headless runs (no sprite)
// skip straight past.
export class ActorSpriteSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["Position", "SpriteComponent"]);
  }

  update() {
    const dt = clock().dt;
    for (const entity of this.entities) {
      const comp = entity.getComponent("SpriteComponent");
      const sprite = comp.sprite;
      if (!sprite) continue;
      const pos = entity.getComponent("Position");
      if (!sprite.heistInit) {
        sprite.heistInit = true;
        if (!entity.hasComponent("RoofComponent")) sprite.anchor.setTo(0.5, 0.5);
      }
      sprite.x = pos.x;
      sprite.y = pos.y;

      const vehicle = entity.getComponent("VehicleComponent");
      const move = entity.getComponent("MoveComponent");
      if (vehicle) {
        sprite.rotation = vehicle.angle;
        // lights shine only while someone is driving (police cars: until they park up)
        const driven = vehicle.driverId || (vehicle.kind === "police" && (!vehicle.arrived || vehicle.leaving));
        const key = vehicle.disabled ? `${comp.spriteKey}_wreck` : driven ? comp.spriteKey : `${comp.spriteKey}_off`;
        this.setTexture(sprite, key);
        continue;
      }
      if (!move) continue;
      sprite.rotation = move.facing;
      const holder = entity.getComponent("WeaponHolderComponent");
      const mind = entity.getComponent("MindComponent");
      let pose = "base";
      if (!isAlive(entity)) {
        this.setTexture(sprite, `${comp.spriteKey}_dead`);
        if (entity.hasComponent("BodyComponent")) sprite.parent?.sendToBack?.(sprite);
        continue;
      }
      if (mind?.handsUp) pose = "up";
      else if (holder?.raised && holder.weaponId && !weapons[holder.weaponId]?.melee) pose = "gun"; // a raised blade is drawn by the swing effect, not a pistol pose
      this.setTexture(sprite, pawnKey(comp.spriteKey, pose, this.stepFor(sprite, move, dt)));
    }
  }

  // Advance the stride by distance covered, so running steps faster than walking
  stepFor(sprite, move, dt) {
    if (!move.moving) {
      sprite.heistStride = 0;
      return 0;
    }
    sprite.heistStride = (sprite.heistStride ?? 0) + Math.hypot(move.vx, move.vy) * dt;
    const frame = Math.floor(sprite.heistStride / walk.stride) % walk.cycle.length;
    return walk.cycle[frame];
  }

  setTexture(sprite, key) {
    if (sprite.heistKey === key) return;
    sprite.heistKey = key;
    sprite.loadTexture(key);
  }
}
