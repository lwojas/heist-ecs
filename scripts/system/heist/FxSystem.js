import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { entityManager, now } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";
import { weapons } from "../../data/heist/Weapons.js";
import { headlights, bloodFx } from "../../data/heist/VisualStyle.js";
import { sprayFor, killBurst, speedBox, stainBlobs, poolRadius, stainRadius, pick } from "../utils/heist/bloodFx.js";
import { random } from "../utils/heist/rng.js";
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
    this.swings = []; // melee swings being animated
    this.sprays = []; // live blood emitters
    this.flinches = []; // people tinted red for a moment
    this.stains = []; // marks on the floor, oldest first
    this.stainsDirty = false;
    this.stainGfx = game.add.graphics(0, 0);
    spriteLayers.fg0.add(this.stainGfx); // under cars and people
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
    events.on(HeistEvents.MELEE, (ev) => this.swings.push({ ...ev, age: 0 }));
    events.on(HeistEvents.HIT, (ev) => this.onHit(ev));
    events.on(HeistEvents.KILLED, (ev) => this.onKilled(ev));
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
      g.beginFill(0xa01c1c, Math.max(0, 0.45 * (1 - k)));
      g.drawCircle(p.x, p.y, 5 + k * 14);
      g.endFill();
    }
    this.puffs = this.puffs.filter((p) => p.ttl > 0);
    this.updateBlood(dt);
    for (const f of this.flashes) {
      f.ttl -= dt;
      if (f.ttl <= 0) f.sprite.destroy();
    }
    this.flashes = this.flashes.filter((f) => f.ttl > 0);
    this.drawRings(g, dt);
    this.drawSwings(g, dt);
    this.policeLights();
    this.headlights();
  }

  // ---- melee ----------------------------------------------------------------------

  // One swing: a blade sweeping an arc in front of the attacker with a fading trail (successive swings of a
  // combo go the opposite way round), or a fist thrown forward. It follows the attacker while it plays.
  drawSwings(g, dt) {
    const SWEEP = 1.3; // radians either side of the aim line
    for (const sw of this.swings) {
      sw.age += dt;
      const attacker = entityManager().getEntityById(sw.attackerId);
      const pos = attacker?.getComponent("Position");
      if (!pos || coveredByRoof(pos.x, pos.y)) continue;
      const def = weapons[sw.weaponId];
      const base = attacker.getComponent("AimComponent")?.angle ?? sw.angle;
      const k = Math.min(1, sw.age / sw.duration);
      if (sw.weaponId === "fists") {
        const out = 9 + def.reach * Math.sin(k * Math.PI) * 0.8;
        g.lineStyle(1.5, 0x15181d, 0.9);
        g.beginFill(0xe0b894, 0.95);
        g.drawCircle(pos.x + Math.cos(base) * out, pos.y + Math.sin(base) * out, 9);
        g.endFill();
        continue;
      }
      const dir = sw.swing % 2 === 0 ? 1 : -1;
      const at = (u) => base + dir * (-1 + 2 * u) * SWEEP;
      // trail: the arc the tip has already covered, brightest at the tip
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const u0 = (k * i) / steps;
        const u1 = (k * (i + 1)) / steps;
        g.lineStyle(2.5, 0xdfe6ee, 0.1 + 0.5 * (i / steps) * (1 - k * 0.4));
        g.moveTo(pos.x + Math.cos(at(u0)) * def.reach, pos.y + Math.sin(at(u0)) * def.reach);
        g.lineTo(pos.x + Math.cos(at(u1)) * def.reach, pos.y + Math.sin(at(u1)) * def.reach);
      }
      const a = at(k);
      g.lineStyle(3, 0x15181d, 0.9); // handle
      g.moveTo(pos.x + Math.cos(a) * 6, pos.y + Math.sin(a) * 6);
      g.lineTo(pos.x + Math.cos(a) * 13, pos.y + Math.sin(a) * 13);
      g.lineStyle(2.5, 0xf4f8fc, 1); // blade
      g.moveTo(pos.x + Math.cos(a) * 13, pos.y + Math.sin(a) * 13);
      g.lineTo(pos.x + Math.cos(a) * (def.reach + 4), pos.y + Math.sin(a) * (def.reach + 4));
    }
    this.swings = this.swings.filter((sw) => sw.age < sw.duration);
  }

  // ---- blood -----------------------------------------------------------------------

  // Where a shot came from, if the shooter still exists: the spray leaves the far side
  originOf(ev) {
    const shooter = ev.shooterId ? entityManager().getEntityById(ev.shooterId) : null;
    return shooter?.getComponent("Position") ?? null;
  }

  onHit(ev) {
    if (ev.region === "vehicle") return;
    const target = entityManager().getEntityById(ev.targetId);
    const at = target?.getComponent("Position");
    if (!at) return;
    this.puffs.push({ x: at.x, y: at.y, ttl: 0.3, max: 0.3 });
    this.spray(at, sprayFor(ev.region, ev.damage ?? 30, this.originOf(ev), at, random));
    this.flinch(target);
    // a small mark where it landed, a little way along the shot
    const from = this.originOf(ev);
    const dir = from ? Math.atan2(at.y - from.y, at.x - from.x) : random() * Math.PI * 2;
    const reach = 10 + random() * 14;
    this.addStain(at.x + Math.cos(dir) * reach, at.y + Math.sin(dir) * reach, stainRadius(random), 0);
  }

  onKilled(ev) {
    const target = entityManager().getEntityById(ev.targetId);
    const at = target?.getComponent("Position");
    if (!at || target.getComponent("VehicleComponent")) return;
    this.spray(at, killBurst(this.originOf(ev), at, random));
    this.addStain(at.x, at.y, poolRadius(random), bloodFx.pool.growSeconds);
  }

  // A short-lived Phaser emitter of droplets, thrown in a cone along the shot
  spray(at, s) {
    if (this.sprays.length >= bloodFx.maxEmitters) return;
    const box = speedBox(s);
    const life = (s.lifeMin + (s.lifeMax - s.lifeMin) * random());
    const emitter = game.add.emitter(at.x, at.y, s.count);
    emitter.makeParticles("blood_drop");
    emitter.gravity = 0;
    emitter.particleDrag.set(bloodFx.drag, bloodFx.drag);
    emitter.setXSpeed(box.x[0], box.x[1]);
    emitter.setYSpeed(box.y[0], box.y[1]);
    emitter.setRotation(0, 0);
    emitter.setAlpha(0.95, 0, life);
    emitter.setScale(bloodFx.dropScale[0], bloodFx.dropScale[1], bloodFx.dropScale[0], bloodFx.dropScale[1], life);
    emitter.forEach((particle) => {
      particle.tint = pick(bloodFx.colors, random);
    });
    spriteLayers.fg4.add(emitter); // above people, below roofs
    emitter.start(true, life, null, s.count);
    const entry = { emitter, ttl: life / 1000 + 0.3 };
    this.sprays.push(entry);
  }

  // The person flinches: tinted red for a fraction of a second
  flinch(target) {
    const sprite = target.getComponent("SpriteComponent")?.sprite;
    if (!sprite || !sprite.exists) return;
    sprite.tint = bloodFx.flash.tint;
    const existing = this.flinches.find((f) => f.sprite === sprite);
    if (existing) existing.ttl = bloodFx.flash.seconds;
    else this.flinches.push({ sprite, ttl: bloodFx.flash.seconds });
  }

  addStain(x, y, radius, grow) {
    this.stains.push({ x, y, radius, age: grow ? 0 : 99, grow, blobs: stainBlobs(Math.floor(x * 7 + y * 13), radius), color: pick(bloodFx.colors, random), alpha: grow ? bloodFx.pool.alpha : bloodFx.stain.alpha });
    if (this.stains.length > bloodFx.maxStains) this.stains.shift();
    this.stainsDirty = true;
  }

  updateBlood(dt) {
    for (const f of this.flinches) {
      f.ttl -= dt;
      if (f.ttl <= 0 && f.sprite.exists) f.sprite.tint = 0xffffff;
    }
    this.flinches = this.flinches.filter((f) => f.ttl > 0 && f.sprite.exists);
    for (const s of this.sprays) s.ttl -= dt;
    for (const s of this.sprays.filter((x) => x.ttl <= 0)) s.emitter.destroy();
    this.sprays = this.sprays.filter((s) => s.ttl > 0);
    // Stains only repaint while one is still growing (or one was just added)
    const growing = this.stains.some((s) => s.age < s.grow);
    if (!growing && !this.stainsDirty) return;
    const g = this.stainGfx;
    g.clear();
    for (const s of this.stains) {
      s.age += dt;
      const k = s.grow ? Math.min(1, s.age / s.grow) : 1;
      const eased = 1 - (1 - k) * (1 - k);
      g.beginFill(s.color, s.alpha);
      for (const b of s.blobs) g.drawCircle(s.x + b.dx * eased, s.y + b.dy * eased, b.r * 2 * (0.25 + 0.75 * eased));
      g.endFill();
    }
    this.stainsDirty = false;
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
