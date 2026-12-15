import { System } from "../System.js";
import { lighting } from "../../data/heist/Lighting.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { poolTexture, POOL_SIZE } from "../utils/heist/lightArt.js";
import { CONE_LENGTH } from "../utils/heist/vehicleArt.js";
import { beamReach, underRoof } from "../utils/heist/beamClip.js";

const BEAM_SPREAD = 0.275; // half the drawn beam's width, radians (the cone texture scaled by `width`)
const BEAM_EASE = 14; // how quickly the drawn length follows a wall coming or going, per second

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
        rig = { level: light.lit ? 1 : 0, sprites: light.pools.map((p) => this.make(p)), beam: light.beam ? this.makeBeam(light.beam.texture) : null, length: light.beam?.reach ?? 0, glow: light.spill ? this.makeGlow(light.spill) : null };
        this.rigs.set(e.id, rig);
      }
      const target = light.lit ? 1 : 0;
      if (rig.level !== target) rig.level = Math.abs(rig.level - target) < 0.01 ? target : rig.level + (target - rig.level) * ease;
      else if (!light.mobile) continue;
      light.pools.forEach((p, i) => {
        rig.sprites[i].alpha = p.alpha * rig.level;
        rig.sprites[i].visible = rig.level > 0;
      });
      if (rig.beam) this.aim(rig, light, dt);
      if (rig.glow) {
        rig.glow.position.setTo(light.x, light.y);
        rig.glow.alpha = light.spill.glow * rig.level;
        rig.glow.visible = rig.level > 0 && !underRoof(light.x, light.y); // not over a roof it is under
      }
    }
    for (const [id, rig] of this.rigs) {
      if (live.has(id)) continue;
      rig.sprites.forEach((s) => s.destroy());
      rig.beam?.destroy();
      rig.glow?.destroy();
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
  makeBeam(texture = "headlight_cone") {
    const s = game.add.sprite(0, 0, texture);
    s.anchor.setTo(0, 0.5);
    s.blendMode = Phaser.blendModes.ADD;
    spriteLayers.lighting.add(s);
    return s;
  }

  // The soft white light round an officer, drawn like a pool but following them
  makeGlow(spill) {
    const s = game.add.sprite(0, 0, poolTexture("255,255,255", "soft"));
    s.anchor.setTo(0.5);
    s.scale.setTo(spill.radius / (POOL_SIZE / 2));
    s.blendMode = Phaser.blendModes.ADD;
    spriteLayers.lighting.add(s);
    return s;
  }

  // Points the beam and shortens it where a wall (and so a roof) would be in the way
  aim(rig, light, dt) {
    const { beam } = rig;
    const wanted = beamReach(light.x, light.y, light.angle, light.beam.reach, BEAM_SPREAD);
    rig.length += (wanted - rig.length) * Math.min(1, dt * BEAM_EASE);
    const scale = rig.length / CONE_LENGTH;
    beam.position.setTo(light.x, light.y);
    beam.rotation = light.angle;
    beam.scale.setTo(scale, scale * light.beam.width);
    beam.alpha = light.beam.alpha * rig.level;
    beam.visible = rig.level > 0 && rig.length > 1;
  }
}
