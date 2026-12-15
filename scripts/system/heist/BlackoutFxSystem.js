import { System } from "../System.js";
import { lighting } from "../../data/heist/Lighting.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled, svc } from "../utils/heist/world.js";
import { visionModifier } from "../utils/heist/equipment.js";
import { blackoutAlpha } from "../utils/heist/blackout.js";
import { beamReach } from "../utils/heist/beamClip.js";
import { rectContains } from "../utils/heist/geometry.js";

const WEDGES = 6; // nested wedges that feather the edge of a beam's reveal
const SPREAD = 0.275; // as LightFxSystem: half the drawn beam's width, for the wall clip

// Makes a room with its lights out actually dark to look at: a black wash over the whole building, above its
// people and furniture but under the roof (so from outside you see the roof, from inside the dark). It reads the
// light at the room's centre from Illumination, and what the controlled actor wears (night vision) lets them see
// through it. A torch inside the room cuts a hole in the wash, a cone along its beam and a small circle round
// whoever carries it, so what the torch points at is actually lit. Presentation only: whether anyone can see
// is VisionSystem's job, not this.
export class BlackoutFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["EstablishmentComponent"]);
    this.torches = this.entityManager.registerSystem({ name: "BlackoutFxTorches" }, ["LightSourceComponent"]);
    this.washes = new Map(); // establishment id -> { bmd, sprite, alpha, holes }
  }

  update(dt) {
    const cfg = lighting.blackout;
    const illumination = svc("Illumination");
    const seeThrough = visionModifier(getControlled(), "darkness");
    const ease = Math.min(1, dt * cfg.fade);
    const lit = this.torches.filter((e) => e.getComponent("LightSourceComponent").mobile && e.getComponent("LightSourceComponent").lit);
    for (const e of this.entities) {
      const b = e.getComponent("EstablishmentComponent").bounds;
      let wash = this.washes.get(e.id);
      if (!wash) {
        const bmd = game.make.bitmapData(b.w, b.h);
        const sprite = game.add.sprite(b.x, b.y, bmd);
        sprite.visible = false;
        spriteLayers.fg4.add(sprite);
        wash = { bmd, sprite, alpha: 0, holes: true };
        this.washes.set(e.id, wash);
      }
      const target = blackoutAlpha(illumination.levelAt(b.x + b.w / 2, b.y + b.h / 2), seeThrough);
      wash.alpha = Math.abs(wash.alpha - target) < 0.005 ? target : wash.alpha + (target - wash.alpha) * ease;
      wash.sprite.alpha = wash.alpha;
      wash.sprite.visible = wash.alpha > 0;
      if (wash.alpha <= 0) continue;
      this.paint(wash, b, lit.filter((t) => rectContains(b, t.getComponent("LightSourceComponent").x, t.getComponent("LightSourceComponent").y)));
    }
  }

  // Solid black, then each torch's reach rubbed out of it. Only redrawn while there are torches (or just were).
  paint(wash, b, torches) {
    if (!torches.length && !wash.holes) return;
    const ctx = wash.bmd.ctx;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, b.w, b.h);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, b.w, b.h);
    ctx.globalCompositeOperation = "destination-out";
    for (const t of torches) {
      const l = t.getComponent("LightSourceComponent");
      const x = l.x - b.x;
      const y = l.y - b.y;
      if (l.spill) this.hole(ctx, x, y, l.spill.radius, 1);
      if (l.beam) {
        const reach = beamReach(l.x, l.y, l.angle, l.beam.reach, SPREAD);
        if (reach > 1) for (let k = 0; k < WEDGES; k++) this.wedge(ctx, x, y, l.angle, reach, (l.cone / 2) * (1 - (k * 0.55) / WEDGES), 0.3);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    wash.holes = torches.length > 0;
    wash.bmd.dirty = true;
  }

  hole(ctx, x, y, r, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  wedge(ctx, x, y, angle, reach, half, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, reach);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, reach, angle - half, angle + half);
    ctx.closePath();
    ctx.fill();
  }
}
