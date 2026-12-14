import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { smokeTexture, SMOKE_SIZE } from "../utils/heist/smokeArt.js";
import { random } from "../utils/heist/rng.js";

const PUFFS = 26; // blobs per cloud
const BLOB = 0.5; // a blob's radius as a fraction of the cloud's
const ALPHA = 0.5; // one blob at full density; they overlap to build the cloud up

// What a visibility volume looks like: a drifting heap of soft blobs that spreads, holds and thins
// with the volume's own radius and density. Pure presentation; gameplay never reads these sprites.
export class SmokeFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VisibilityVolumeComponent", "Position"]);
    this.clouds = new Map(); // entity id -> blobs
  }

  update(dt) {
    const live = new Set();
    for (const e of this.entities) {
      live.add(e.id);
      const v = e.getComponent("VisibilityVolumeComponent");
      const at = e.getComponent("Position");
      let blobs = this.clouds.get(e.id);
      if (!blobs) {
        blobs = Array.from({ length: PUFFS }, () => ({
          sprite: this.make(),
          angle: random() * Math.PI * 2,
          reach: Math.sqrt(random()) * (1 - BLOB * 0.6), // fraction of the radius from the centre
          spin: (random() - 0.5) * 0.5,
          size: 0.75 + random() * 0.5,
        }));
        this.clouds.set(e.id, blobs);
      }
      for (const b of blobs) {
        b.angle += b.spin * dt;
        b.sprite.position.setTo(at.x + Math.cos(b.angle) * b.reach * v.currentRadius, at.y + Math.sin(b.angle) * b.reach * v.currentRadius);
        b.sprite.scale.setTo(((v.currentRadius * BLOB * b.size) / (SMOKE_SIZE / 2)) || 0.001);
        b.sprite.alpha = ALPHA * v.density;
      }
    }
    for (const [id, blobs] of this.clouds) {
      if (live.has(id)) continue;
      for (const b of blobs) b.sprite.destroy();
      this.clouds.delete(id);
    }
  }

  make() {
    const s = game.add.sprite(0, 0, smokeTexture());
    s.anchor.setTo(0.5);
    spriteLayers.fg4.add(s);
    return s;
  }
}
