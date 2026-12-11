import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { entityManager, now } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";
import { headlights } from "../../data/heist/VisualStyle.js";
import { CONE_LENGTH } from "../utils/heist/vehicleArt.js";

const RING_GROW_SECONDS = 0.5; // time to reach full radius
const RING_LINGER_SECONDS = 1.8; // stays at full radius, fading out
const RING_SECONDS = RING_GROW_SECONDS + RING_LINGER_SECONDS;
const RING_COLOR = 0x9fd8ff;
const RING_THICKNESS = 3;
const RING_MAX_ALPHA = 0.4;

// Short-lived visual effects: tracers, muzzle flashes, blood, and the red/blue
// police light glows, and the gunshot propagation ring. Pure presentation; no gameplay state lives here.
export class FxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VehicleComponent", "Position"]);
    this.gfx = game.add.graphics(0, 0);
    spriteLayers.debug.add(this.gfx);
    this.tracers = [];
    this.puffs = [];
    this.flashes = [];
    this.rings = [];
    this.glows = new Map();
    this.lamps = new Map();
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
    // The ring's radius is the event's own propagation radius, so it can't drift
    // from what the simulation actually does. Player shots only, for now.
    events.on(HeistEvents.NOISE, (ev) => {
      if (ev.kind === "gunshot" && ev.sourceId === "player") this.rings.push({ x: ev.x, y: ev.y, radius: ev.loudness, age: 0 });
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
    this.drawRings(g, dt);
    this.policeLights();
    this.headlights();
  }

  // Expands with ease-out, then lingers at full radius while fading out
  drawRings(g, dt) {
    for (const r of this.rings) {
      r.age += dt;
      const grow = Math.min(1, r.age / RING_GROW_SECONDS);
      const eased = 1 - (1 - grow) * (1 - grow);
      const fade = Math.min(1, r.age / RING_SECONDS);
      g.lineStyle(RING_THICKNESS, RING_COLOR, RING_MAX_ALPHA * (1 - fade) * (1 - fade));
      g.drawCircle(r.x, r.y, r.radius * 2 * eased);
    }
    this.rings = this.rings.filter((r) => r.age < RING_SECONDS);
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

  // The player's car throws two beams (one per headlamp) and shows faint tail
  // lights, brighter under braking. Other cars stay dark: their graphic has the
  // lamps switched off (see ActorSpriteSystem).
  headlights() {
    const live = new Set();
    for (const car of this.entities) {
      const v = car.getComponent("VehicleComponent");
      if (v.driverId !== "player" || v.disabled) continue;
      live.add(car.id);
      let rig = this.lamps.get(car.id);
      if (!rig) {
        const make = (key, anchorX) => {
          const s = game.add.sprite(0, 0, key);
          s.anchor.setTo(anchorX, 0.5);
          s.blendMode = Phaser.blendModes.ADD;
          spriteLayers.lighting.add(s);
          return s;
        };
        rig = {
          beams: [make("headlight_cone", 0), make("headlight_cone", 0)],
          tails: [make("glow_red", 0.5), make("glow_red", 0.5)],
        };
        rig.beams.forEach((b) => b.scale.setTo(headlights.reach / CONE_LENGTH));
        rig.tails.forEach((t) => t.scale.setTo(headlights.tailScale));
        this.lamps.set(car.id, rig);
      }
      const p = car.getComponent("Position");
      const cos = Math.cos(v.angle);
      const sin = Math.sin(v.angle);
      const at = (along, across) => [p.x + cos * along - sin * across, p.y + sin * along + cos * across];
      const hidden = coveredByRoof(p.x, p.y);
      [-1, 1].forEach((side, i) => {
        const [bx, by] = at(headlights.forward, side * headlights.side);
        rig.beams[i].position.setTo(bx, by);
        rig.beams[i].rotation = v.angle + side * headlights.toeOut;
        rig.beams[i].alpha = hidden ? 0 : headlights.alpha;
        const [tx, ty] = at(-headlights.forward, side * headlights.side);
        rig.tails[i].position.setTo(tx, ty);
        const braking = v.handbrake || v.throttle < 0;
        rig.tails[i].alpha = hidden ? 0 : braking ? headlights.tailBrakeAlpha : headlights.tailAlpha;
      });
    }
    for (const [id, rig] of this.lamps) {
      if (!live.has(id)) {
        [...rig.beams, ...rig.tails].forEach((s) => s.destroy());
        this.lamps.delete(id);
      }
    }
  }
}
