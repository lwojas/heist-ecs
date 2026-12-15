import { System } from "../System.js";
import { lighting } from "../../data/heist/Lighting.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled, svc } from "../utils/heist/world.js";
import { visionModifier } from "../utils/heist/equipment.js";
import { blackoutAlpha } from "../utils/heist/blackout.js";
import { colourTexture } from "../utils/heist/viewArt.js";

// Makes a room with its lights out actually dark to look at: a black wash over the whole building, above its
// people and furniture but under the roof (so from outside you see the roof, from inside the dark). It reads the
// light at the room's centre from Illumination, and what the controlled actor wears (night vision) lets them see
// through it. Presentation only: whether anyone can see is VisionSystem's job, not this.
export class BlackoutFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["EstablishmentComponent"]);
    this.washes = new Map(); // establishment id -> { sprite, alpha }
  }

  update(dt) {
    const cfg = lighting.blackout;
    const illumination = svc("Illumination");
    const seeThrough = visionModifier(getControlled(), "darkness");
    const ease = Math.min(1, dt * cfg.fade);
    for (const e of this.entities) {
      const b = e.getComponent("EstablishmentComponent").bounds;
      let wash = this.washes.get(e.id);
      if (!wash) {
        const sprite = game.add.sprite(b.x, b.y, colourTexture("view_black", "#000000"));
        sprite.width = b.w;
        sprite.height = b.h;
        sprite.visible = false;
        spriteLayers.fg4.add(sprite);
        wash = { sprite, alpha: 0 };
        this.washes.set(e.id, wash);
      }
      const target = blackoutAlpha(illumination.levelAt(b.x + b.w / 2, b.y + b.h / 2), seeThrough);
      wash.alpha = Math.abs(wash.alpha - target) < 0.005 ? target : wash.alpha + (target - wash.alpha) * ease;
      wash.sprite.alpha = wash.alpha;
      wash.sprite.visible = wash.alpha > 0;
    }
  }
}
