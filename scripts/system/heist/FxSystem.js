import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { entityManager, now } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";

// Short-lived visual effects: tracers, muzzle flashes, blood, and the red/blue
// police light glows. Pure presentation; no gameplay state lives here.
export class FxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VehicleComponent", "Position"]);
    this.gfx = game.add.graphics(0, 0);
    spriteLayers.debug.add(this.gfx);
    this.tracers = [];
    this.puffs = [];
    this.flashes = [];
    this.glows = new Map();
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on("G_TRACER", (ev) => this.tracers.push({ ...ev, ttl: 0.07 }));
    events.on(HeistEvents.SHOT, (ev) => {
      if (ev.silenced) return;
      const sprite = game.add.sprite(ev.x, ev.y, "glow_white");
      sprite.anchor.setTo(0.5);
      sprite.scale.setTo(0.5);
      sprite.blendMode = Phaser.blendModes.ADD;
      spriteLayers.lighting.add(sprite);
      this.flashes.push({ sprite, ttl: 0.07 });
    });
    events.on(HeistEvents.HIT, (ev) => {
      const target = entityManager().getEntityById(ev.targetId);
      const p = target?.getComponent("Position");
      if (p && ev.region !== "vehicle") this.puffs.push({ x: p.x, y: p.y, ttl: 0.35, max: 0.35 });
    });
  }

  update(dt) {
    const g = this.gfx;
    g.clear();
    for (const tr of this.tracers) {
      tr.ttl -= dt;
      g.lineStyle(1.5, 0xffe9a8, Math.max(0, tr.ttl / 0.07));
      g.moveTo(tr.x1, tr.y1);
      g.lineTo(tr.x2, tr.y2);
    }
    this.tracers = this.tracers.filter((t) => t.ttl > 0);
    for (const p of this.puffs) {
      p.ttl -= dt;
      const k = 1 - p.ttl / p.max;
      g.beginFill(0x8a1a1a, Math.max(0, 0.6 * (1 - k)));
      g.drawCircle(p.x, p.y, 8 + k * 22);
      g.endFill();
    }
    this.puffs = this.puffs.filter((p) => p.ttl > 0);
    for (const f of this.flashes) {
      f.ttl -= dt;
      if (f.ttl <= 0) f.sprite.destroy();
    }
    this.flashes = this.flashes.filter((f) => f.ttl > 0);
    this.policeLights();
  }

  policeLights() {
    const live = new Set();
    const phase = Math.floor(now() * 4) % 2;
    for (const car of this.entities) {
      const v = car.getComponent("VehicleComponent");
      if (v.kind !== "police") continue;
      live.add(car.id);
      let pair = this.glows.get(car.id);
      if (!pair) {
        pair = ["glow_red", "glow_blue"].map((key) => {
          const s = game.add.sprite(0, 0, key);
          s.anchor.setTo(0.5);
          s.blendMode = Phaser.blendModes.ADD;
          spriteLayers.lighting.add(s);
          return s;
        });
        this.glows.set(car.id, pair);
      }
      const p = car.getComponent("Position");
      const nx = -Math.sin(v.angle) * 9;
      const ny = Math.cos(v.angle) * 9;
      pair[0].position.setTo(p.x + nx, p.y + ny);
      pair[1].position.setTo(p.x - nx, p.y - ny);
      const hidden = coveredByRoof(p.x, p.y);
      pair[0].alpha = hidden ? 0 : phase === 0 ? 0.75 : 0.12;
      pair[1].alpha = hidden ? 0 : phase === 1 ? 0.75 : 0.12;
    }
    for (const [id, pair] of this.glows) {
      if (!live.has(id)) {
        pair.forEach((s) => s.destroy());
        this.glows.delete(id);
      }
    }
  }
}
