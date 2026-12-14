import { System } from "../System.js";
import { lighting } from "../../data/heist/Lighting.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { poolTexture, POOL_SIZE } from "../utils/heist/lightArt.js";
import { CONE_LENGTH } from "../utils/heist/vehicleArt.js";

// What a light looks like: one additive glow sprite per pool (a torch draws a beam instead), fading with
// the light's lit state. Pure presentation. It reads LightSourceComponent and never writes it, and
// nothing in gameplay reads these sprites (see Illumination for that).
export class LightFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["LightSourceComponent"]);
    this.rigs = new Map(); // entity id -> { sprites, beam, level } (level is the glow's current 0..1 strength)
  }

  update(dt) {
    const ease = Math.min(1, dt * lighting.fade);
    const live = new Set();
    for (const e of this.entities) {
      live.add(e.id);
      const light = e.getComponent("LightSourceComponent");
      let rig = this.rigs.get(e.id);
      if (!rig) {
        rig = { level: light.lit ? 1 : 0, sprites: light.pools.map((p) => this.make(p)), beam: light.beam ? this.makeBeam() : null };
        this.rigs.set(e.id, rig);
      }
      const target = light.lit ? 1 : 0;
      if (rig.level !== target) rig.level = Math.abs(rig.level - target) < 0.01 ? target : rig.level + (target - rig.level) * ease;
      else if (!light.mobile) continue;
      light.pools.forEach((p, i) => {
        rig.sprites[i].alpha = p.alpha * rig.level;
        rig.sprites[i].visible = rig.level > 0;
      });
      if (rig.beam) this.aim(rig.beam, light, rig.level);
    }
    for (const [id, rig] of this.rigs) {
      if (live.has(id)) continue;
      rig.sprites.forEach((s) => s.destroy());
      rig.beam?.destroy();
      this.rigs.delete(id);
    }
  }

  make(pool) {
    const s = game.add.sprite(pool.x, pool.y, poolTexture(pool.color, pool.profile));
    s.anchor.setTo(0.5);
    s.scale.setTo(pool.radius / (POOL_SIZE / 2));
    s.blendMode = Phaser.blendModes.ADD;
    s.alpha = pool.alpha;
    s.autoCull = true;
    spriteLayers.bg1.add(s);
    return s;
  }

  // The torch's beam reuses the car headlamp cone, scaled shorter and narrower
  makeBeam() {
    const s = game.add.sprite(0, 0, "headlight_cone");
    s.anchor.setTo(0, 0.5);
    s.blendMode = Phaser.blendModes.ADD;
    spriteLayers.lighting.add(s);
    return s;
  }

  aim(sprite, light, level) {
    sprite.position.setTo(light.x, light.y);
    sprite.rotation = light.angle;
    sprite.scale.setTo(light.beam.reach / CONE_LENGTH, (light.beam.reach / CONE_LENGTH) * light.beam.width);
    sprite.alpha = light.beam.alpha * level;
    sprite.visible = level > 0;
  }
}
