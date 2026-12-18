import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { entityManager, now } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";
import { policeConfig } from "../../data/heist/Police.js";
import { headlights, bloodFx, sleepFx } from "../../data/heist/VisualStyle.js";
import { sprayFor, killBurst, speedBox, stainBlobs, poolRadius, stainRadius, pick } from "../utils/heist/bloodFx.js";
import { random } from "../utils/heist/rng.js";
import { CONE_LENGTH } from "../utils/heist/vehicleArt.js";
import { beamReach } from "../utils/heist/beamClip.js";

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
    this.sprays = []; // live blood emitters
    this.flinches = []; // people tinted red for a moment
    this.stains = []; // marks on the floor, oldest first
    this.stainsDirty = false;
    this.stainGfx = game.add.graphics(0, 0);
    spriteLayers.fg0.add(this.stainGfx); // under cars and people
    this.glows = new Map();
    this.lamps = new Map();
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on("G_TRACER", (ev) => {
      const ttl = ev.style === "taser" ? 0.22 : 0.07;
      this.tracers.push({ ...ev, ttl, max: ttl });
    });
    this.zaps = []; // electric bursts on someone just tased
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
    events.on(HeistEvents.HIT, (ev) => this.onHit(ev));
    events.on(HeistEvents.KILLED, (ev) => this.onKilled(ev));
    events.on(HeistEvents.KNOCKED_OUT, (ev) => this.onKnockedOut(ev));
    // Police mark the spot and clean up round it: the blood under the body goes
    events.on(HeistEvents.BODY_PROCESSED, ({ x, y }) => {
      this.stains = this.stains.filter((s) => Math.hypot(s.x - x, s.y - y) > policeConfig.bodyScene.bloodRadius);
      this.stainGfx.clear();
      this.stainsDirty = true;
    });
    // The clean-up crews wash the area down along with taking the bodies away
    events.on(HeistEvents.AFTERMATH_CLEARED, ({ x, y, radius }) => {
      this.stains = this.stains.filter((s) => Math.hypot(s.x - x, s.y - y) > radius);
      this.stainGfx.clear();
      this.stainsDirty = true;
    });
  }

  update(dt) {
    const g = this.gfx;
    g.clear();
    for (const tr of this.tracers) {
      tr.ttl -= dt;
      const fade = Math.max(0, tr.ttl / tr.max);
      if (tr.style === "taser") this.drawArc(g, tr.x1, tr.y1, tr.x2, tr.y2, fade);
      else {
        g.lineStyle(1.5, tr.style === "dart" ? 0xcfe8ff : 0xffe9a8, fade);
        g.moveTo(tr.x1, tr.y1);
        g.lineTo(tr.x2, tr.y2);
      }
    }
    this.tracers = this.tracers.filter((t) => t.ttl > 0);
    this.updateSleepers();
    for (const z of this.zaps) {
      z.ttl -= dt;
      const k = Math.max(0, z.ttl / z.max);
      for (let i = 0; i < 4; i++) this.drawArc(g, z.x, z.y, z.x + (random() - 0.5) * 44, z.y + (random() - 0.5) * 44, k, 4);
      g.beginFill(0x9fd0ff, 0.35 * k);
      g.drawCircle(z.x, z.y, 8 + (1 - k) * 12);
      g.endFill();
    }
    this.zaps = this.zaps.filter((z) => z.ttl > 0);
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
    this.policeLights();
    this.headlights(dt);
  }

  // A jagged electric line: crackling blue-white, redrawn every frame so it flickers
  drawArc(g, x1, y1, x2, y2, fade, steps = 9) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    for (const [width, colour, alpha] of [[3, 0x4a9cff, 0.45], [1.2, 0xeaf6ff, 1]]) {
      g.lineStyle(width, colour, alpha * fade);
      g.moveTo(x1, y1);
      for (let i = 1; i < steps; i++) {
        const k = i / steps;
        const jitter = (random() - 0.5) * Math.min(14, len * 0.25);
        g.lineTo(x1 + (x2 - x1) * k + nx * jitter, y1 + (y2 - y1) * k + ny * jitter);
      }
      g.lineTo(x2, y2);
    }
  }

  // One slow emitter of "z"s per sleeper, created when they drop and destroyed when they wake or die. The
  // letters are world-space particles, so they stay upright however the body is turned.
  updateSleepers() {
    this.sleepers ??= new Map();
    const asleep = new Set();
    for (const e of entityManager().world) {
      const body = e.getComponent("BodyComponent");
      if (!body?.unconscious || body.dead) continue;
      const p = e.getComponent("Position");
      if (coveredByRoof(p.x, p.y)) continue; // no peeking into buildings
      asleep.add(e.id);
      let emitter = this.sleepers.get(e.id);
      if (!emitter) {
        emitter = game.add.emitter(p.x, p.y, sleepFx.max);
        emitter.makeParticles("sleep_z");
        emitter.gravity = 0;
        emitter.setRotation(0, 0);
        emitter.setXSpeed(sleepFx.drift[0], sleepFx.drift[1]);
        emitter.setYSpeed(sleepFx.rise[0], sleepFx.rise[1]);
        emitter.setAlpha(1, 0, sleepFx.life);
        emitter.setScale(sleepFx.scale[0], sleepFx.scale[1], sleepFx.scale[0], sleepFx.scale[1], sleepFx.life);
        spriteLayers.fg4.add(emitter);
        emitter.start(false, sleepFx.life, sleepFx.every);
        this.sleepers.set(e.id, emitter);
      }
      emitter.emitX = p.x + sleepFx.offset.x;
      emitter.emitY = p.y + sleepFx.offset.y;
    }
    for (const [id, emitter] of this.sleepers) {
      if (asleep.has(id)) continue;
      emitter.destroy();
      this.sleepers.delete(id);
    }
  }

  // Put to sleep: a taser throws sparks over the target, a dart just stops them (no blood either way)
  onKnockedOut(ev) {
    if (ev.cause !== "taser") return;
    const at = entityManager().getEntityById(ev.targetId)?.getComponent("Position");
    if (at) this.zaps.push({ x: at.x, y: at.y, ttl: 0.4, max: 0.4 });
  }

  // ---- blood -----------------------------------------------------------------------

  // Where a shot came from, if the shooter still exists: the spray leaves the far side
  originOf(ev) {
    if (ev.from) return ev.from;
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
  headlights(dt) {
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
        rig.lengths = [headlights.reach, headlights.reach];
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
        // a wall in front shortens the beam, so it never lies over a roof
        const wanted = beamReach(bx, by, rig.beams[i].rotation, headlights.reach, 0.35);
        rig.lengths[i] += (wanted - rig.lengths[i]) * Math.min(1, dt * 14);
        rig.beams[i].scale.setTo(rig.lengths[i] / CONE_LENGTH);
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
