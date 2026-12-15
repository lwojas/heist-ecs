import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { smokeTexture, SMOKE_SIZE } from "../utils/heist/smokeArt.js";
import { random } from "../utils/heist/rng.js";
import { puffRadius } from "../utils/heist/smokeClip.js";

const PUFFS = 26; // blobs per cloud
const BLOB = 0.5; // a blob's radius as a fraction of the cloud's
const ALPHA = 0.5; // one blob at full density; they overlap to build the cloud up

// What a visibility volume looks like: a drifting heap of soft blobs that spreads, holds and thins
// with the volume's own radius and density, and is cut short by walls so it never shows through a building. Pure presentation; gameplay never reads these sprites.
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
        const x = at.x + Math.cos(b.angle) * b.reach * v.currentRadius;
        const y = at.y + Math.sin(b.angle) * b.reach * v.currentRadius;
        // smoke stays inside the room or street it was let off in: walls (and so roofs) cut puffs short
        const r = puffRadius(at.x, at.y, x, y, v.currentRadius * BLOB * b.size);
        b.sprite.position.setTo(x, y);
        b.sprite.scale.setTo(Math.max(r, 0.1) / (SMOKE_SIZE / 2));
        b.sprite.alpha = ALPHA * v.density;
        b.sprite.visible = r > 2;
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
