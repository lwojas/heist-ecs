import { System } from "../System.js";
import { dispersal } from "../../data/heist/Dispersal.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { smokeTexture, SMOKE_SIZE } from "../utils/heist/smokeArt.js";
import { random } from "../utils/heist/rng.js";

const PUFFS = 14; // wisps per zone
const WISP = 0.32; // a wisp's radius as a fraction of the zone's
const ALPHA = 0.28; // faint: a haze, not a wall
const RING_ALPHA = 0.35;

// What a dispersal zone looks like: a thin, drifting green haze with a soft dashed edge so the player can see how
// far it reaches. Pure presentation; gameplay never reads these sprites.
export class DispersalFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["DispersalZoneComponent", "Position"]);
    this.zones = new Map(); // entity id -> { wisps, ring }
  }

  update(dt) {
    const live = new Set();
    for (const e of this.entities) {
      live.add(e.id);
      const z = e.getComponent("DispersalZoneComponent");
      const at = e.getComponent("Position");
      const tint = dispersal.zones[z.kind]?.color ?? 0xb6c95a;
      let fx = this.zones.get(e.id);
      if (!fx) {
        fx = {
          ring: game.add.graphics(0, 0),
          wisps: Array.from({ length: PUFFS }, () => ({
            sprite: this.make(tint),
            angle: random() * Math.PI * 2,
            reach: Math.sqrt(random()) * (1 - WISP * 0.6),
            spin: (random() - 0.5) * 0.4,
            size: 0.8 + random() * 0.5,
          })),
        };
        spriteLayers.fg4.add(fx.ring);
        this.zones.set(e.id, fx);
      }
      const bloom = Math.min(1, z.age / 0.8);
      const r = z.radius * (1 - (1 - bloom) ** 2);
      for (const w of fx.wisps) {
        w.angle += w.spin * dt;
        w.sprite.position.setTo(at.x + Math.cos(w.angle) * w.reach * r, at.y + Math.sin(w.angle) * w.reach * r);
        w.sprite.scale.setTo((r * WISP * w.size) / (SMOKE_SIZE / 2));
        w.sprite.alpha = ALPHA * z.density;
      }
      fx.ring.clear();
      fx.ring.lineStyle(2, tint, RING_ALPHA * z.density);
      const dashes = 36;
      for (let i = 0; i < dashes; i += 2) {
        const a0 = ((i + z.age * 0.4) / dashes) * Math.PI * 2;
        const a1 = ((i + 1 + z.age * 0.4) / dashes) * Math.PI * 2;
        fx.ring.moveTo(at.x + Math.cos(a0) * r, at.y + Math.sin(a0) * r);
        fx.ring.lineTo(at.x + Math.cos(a1) * r, at.y + Math.sin(a1) * r);
      }
    }
    for (const [id, fx] of this.zones) {
      if (live.has(id)) continue;
      for (const w of fx.wisps) w.sprite.destroy();
      fx.ring.destroy();
      this.zones.delete(id);
    }
  }

  make(tint) {
    const s = game.add.sprite(0, 0, smokeTexture());
    s.anchor.setTo(0.5);
    s.tint = tint;
    spriteLayers.fg4.add(s);
    return s;
  }
}
