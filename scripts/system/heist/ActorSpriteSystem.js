import { System } from "../System.js";
import { isAlive } from "../utils/heist/world.js";

// Copies ECS state onto Phaser sprites: position, rotation and the pose
// texture (idle / weapon raised / hands up / dead). Headless runs (no sprite)
// skip straight past.
export class ActorSpriteSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["Position", "SpriteComponent"]);
  }

  update() {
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
        const key = vehicle.disabled ? `${comp.spriteKey}_wreck` : comp.spriteKey;
        this.setTexture(sprite, key);
        continue;
      }
      if (!move) continue;
      sprite.rotation = move.facing;
      const holder = entity.getComponent("WeaponHolderComponent");
      const mind = entity.getComponent("MindComponent");
      let key = comp.spriteKey;
      if (!isAlive(entity)) key = "pawn_dead";
      else if (mind?.handsUp) key = `${comp.spriteKey}_up`;
      else if (holder?.raised && holder.weaponId) key = `${comp.spriteKey}_gun`;
      if (key === "pawn_dead") sprite.rotation = move.facing;
      this.setTexture(sprite, key);
      if (entity.hasComponent("BodyComponent") && !isAlive(entity)) sprite.parent?.sendToBack?.(sprite);
    }
  }

  setTexture(sprite, key) {
    if (sprite.heistKey === key) return;
    sprite.heistKey = key;
    sprite.loadTexture(key);
  }
}
