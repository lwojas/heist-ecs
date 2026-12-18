import { System } from "../System.js";
import { isAlive, clock, svc } from "../utils/heist/world.js";
import { pawnKey } from "../utils/heist/characterArt.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { weapons } from "../../data/heist/Weapons.js";
import { isPowered } from "../utils/heist/power.js";
import { cctvKey } from "../utils/heist/cctvArt.js";
import { meleePose } from "../utils/heist/meleePose.js";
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

      const cctv = entity.getComponent("CCTVComponent");
      if (cctv) {
        this.setTexture(sprite, cctvKey(cctv.angle, cctv.destroyed));
        continue;
      }
      const power = entity.getComponent("PowerSwitchComponent");
      if (power) {
        this.setTexture(sprite, `${comp.spriteKey}_${!power.destroyed && power.groupIds.every(isPowered) ? "on" : "off"}`);
        continue;
      }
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
      const chalk = entity.getComponent("ChalkOutlineComponent");
      if (chalk) {
        sprite.rotation = chalk.angle;
        continue;
      }
      if (!move) continue;
      sprite.rotation = move.facing;
      const holder = entity.getComponent("WeaponHolderComponent");
      const mind = entity.getComponent("MindComponent");
      let pose = "base";
      if (!isAlive(entity)) {
        // out cold lies down without the blood
        this.setTexture(sprite, `${comp.spriteKey}_${entity.getComponent("BodyComponent")?.dead ? "dead" : "asleep"}`);
        // a body lies on the ground: below vehicles (fg1) as well as below the living
        if (entity.hasComponent("BodyComponent") && sprite.parent !== spriteLayers.fg0) {
          sprite.heistLaidDown = true;
          spriteLayers.fg0.add(sprite);
        }
        continue;
      }
      // someone who came round gets back on their feet, in the layer they started in
      if (sprite.heistLaidDown) {
        sprite.heistLaidDown = false;
        spriteLayers[comp.layer]?.add(sprite);
      }
      // a phone overload: cooked where they stand, the two crackle frames swapped about 14 times a second
      if (entity.getComponent("BodyComponent")?.overloadUntil != null) {
        this.setTexture(sprite, pawnKey(comp.spriteKey, "fried", Math.floor(clock().now * 14) % 2));
        continue;
      }
      const sightless = (entity.getComponent("SightComponent")?.status ?? "normal") !== "normal";
      const melee = holder && !mind?.handsUp && !sightless ? meleePose(holder) : null;
      if (sightless) pose = "startled";
      else if (mind?.handsUp) pose = "up";
      else if (holder?.throwing) pose = holder.throwing.t < weapons[holder.weaponId]?.throwing?.windup ? "throwwind" : "throw";
      else if (melee) pose = melee;
      else if (holder?.raised && holder.weaponId && !weapons[holder.weaponId]?.melee) pose = "gun";
      else if (weapons[holder?.weaponId]?.nonlethal) pose = weapons[holder.weaponId].nonlethal; // dart | taser: the device in hand
      // a swing is a held stance: it has no walking frames
      const step = holder?.melee || holder?.throwing || sightless ? 0 : this.stepFor(sprite, move, dt);
      this.setTexture(sprite, pawnKey(comp.spriteKey, pose, step));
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
