import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { blastFx } from "../../data/heist/VisualStyle.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { entityManager, nav, now, getControlled } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";
import { random, randRange } from "../utils/heist/rng.js";
import { stainBlobs } from "../utils/heist/bloodFx.js";
import { allBuildings } from "../utils/heist/buildings.js";
import { BOMB_LED, rubblePile } from "../utils/heist/blastArt.js";
import { roofDamageCanvas, faceDamageCanvas } from "../utils/heist/damageArt.js";
import { inTriggerMode } from "../utils/heist/bombs.js";

const TAU = Math.PI * 2;
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 2.2;

// Everything you see of the remote bomb: the planted bomb's blinking light (quicker while it is the weapon in
// hand, which is the quiet cue for trigger mode), the explosion (flash, fireball, shockwave out to the real blast
// radius, flying chips and embers, a camera shake that fades with distance), the scorch it leaves on the
// ground, the pockets of fire and their smoke, and the damage on every building it reached. Pure
// presentation: it reads events and component state and holds no gameplay.
export class BlastFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["BombComponent", "Position"]);
    this.lamps = new Map(); // bomb id -> light sprite
    this.blasts = [];
    this.pings = []; // a small ripple where a bomb is set down
    this.fires = [];
    this.puffs = [];
    this.emitters = [];
    this.scorches = [];
    this.scorchDirty = false;
    this.damage = new Map(); // building id -> its overlay sprites
    this.fading = [];
    this.serial = 0;
    this.ringGfx = game.add.graphics(0, 0);
    spriteLayers.fg4.add(this.ringGfx);
    this.scorchGfx = game.add.graphics(0, 0);
    spriteLayers.fg0.add(this.scorchGfx);

    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.EXPLOSION, (ev) => this.onExplosion(ev));
    events.on(HeistEvents.BOMB_PLANTED, (ev) => this.pings.push({ x: ev.x, y: ev.y, age: 0 }));
    events.on(HeistEvents.BUILDING_DAMAGED, (ev) => this.onBuildingDamaged(ev));
    events.on(HeistEvents.BUILDING_RECOVERED, (ev) => this.onBuildingRecovered(ev));
    events.on(HeistEvents.AFTERMATH_CLEARED, (ev) => this.onCleared(ev));
  }

  update(dt) {
    this.updateBombs();
    this.ringGfx.clear();
    this.updateBlasts(dt);
    this.updatePings(dt);
    this.updateFires(dt);
    this.updatePuffs(dt);
    this.updateEmitters(dt);
    this.updateScorch(dt);
    this.updateDamage(dt);
  }

  // ---- the planted bomb -------------------------------------------------------------------------------

  // A short bright blink; in trigger mode it blinks faster and a little brighter. Hidden under a roof.
  updateBombs() {
    const live = new Set();
    const t = now();
    for (const bomb of this.entities) {
      live.add(bomb.id);
      let lamp = this.lamps.get(bomb.id);
      if (!lamp) {
        lamp = game.add.sprite(0, 0, "glow_red");
        lamp.anchor.setTo(0.5);
        lamp.blendMode = Phaser.blendModes.ADD;
        spriteLayers.lighting.add(lamp);
        this.lamps.set(bomb.id, lamp);
      }
      const at = bomb.getComponent("Position");
      const owner = entityManager().getEntityById(bomb.getComponent("BombComponent").ownerId);
      const trigger = !!owner && getControlled() === owner && inTriggerMode(owner);
      const period = trigger ? blastFx.bomb.pulseTrigger : blastFx.bomb.pulse;
      const on = Math.max(0, 1 - ((t % period) / period) * 5);
      lamp.position.setTo(at.x + BOMB_LED.x, at.y + BOMB_LED.y);
      lamp.scale.setTo(0.07 + 0.09 * on);
      lamp.alpha = coveredByRoof(at.x, at.y) ? 0 : 0.16 + (trigger ? 0.78 : 0.6) * on;
    }
    for (const [id, lamp] of this.lamps) {
      if (live.has(id)) continue;
      lamp.destroy();
      this.lamps.delete(id);
    }
  }

  updatePings(dt) {
    for (const p of this.pings) {
      p.age += dt;
      const k = p.age / 0.5;
      this.ringGfx.lineStyle(1.5, 0xff6a5a, 0.5 * (1 - k));
      this.ringGfx.drawCircle(p.x, p.y, 2 * (6 + 22 * ease(k)));
    }
    this.pings = this.pings.filter((p) => p.age < 0.5);
  }

  // ---- the explosion --------------------------------------------------------------------------------------

  onExplosion({ x, y, radius }) {
    const ball = game.add.sprite(x, y, "blast_0");
    ball.anchor.setTo(0.5);
    ball.scale.x = random() < 0.5 ? -1 : 1;
    spriteLayers.fg6.add(ball);
    const light = (key, scale) => {
      const s = game.add.sprite(x, y, key);
      s.anchor.setTo(0.5);
      s.scale.setTo(scale);
      s.blendMode = Phaser.blendModes.ADD;
      spriteLayers.lighting.add(s);
      return s;
    };
    this.blasts.push({ x, y, radius, age: 0, ball, frame: 0, white: light("glow_white", (radius * 2.4) / 160), warm: light("glow_fire", (radius * 1.5) / 160) });

    const player = getControlled()?.getComponent("Position");
    if (player) {
      const reach = radius * blastFx.shake.reach;
      const d = Math.hypot(player.x - x, player.y - y);
      if (d < reach) game.camera.shake(blastFx.shake.intensity * (1 - d / reach), blastFx.shake.ms);
    }
    this.throw(x, y, "debris_chip", blastFx.debris, 0);
    this.throw(x, y, "ember", blastFx.embers, 1);
    this.scorches.push({ x, y, radius: blastFx.scorch.radius, age: 0, seed: Math.floor(x * 7 + y * 13), rays: this.rays(x * 3 + y) });
    this.scorchDirty = true;
    this.ignite(x, y, radius);
  }

  rays(seed) {
    let a = seed;
    const next = () => (a = (a * 9301 + 49297) % 233280) / 233280;
    return Array.from({ length: blastFx.scorch.rays }, (_, i) => ({ angle: (i / blastFx.scorch.rays) * TAU + next() * 0.3, len: 1.3 + next() * 1.7 }));
  }

  // A burst of chips or embers thrown outwards
  throw(x, y, key, spec, additive) {
    const life = randRange(spec.life[0], spec.life[1]);
    const emitter = game.add.emitter(x, y, spec.count);
    emitter.makeParticles(key);
    emitter.gravity = 0;
    emitter.particleDrag.set(spec.drag ?? 120, spec.drag ?? 120);
    emitter.setXSpeed(-spec.speed[1], spec.speed[1]);
    emitter.setYSpeed(-spec.speed[1], spec.speed[1]);
    emitter.setRotation(-260, 260);
    emitter.setAlpha(1, 0, life);
    emitter.setScale(1.5, 0.5, 1.5, 0.5, life);
    if (additive) emitter.forEach((p) => (p.blendMode = Phaser.blendModes.ADD));
    spriteLayers.fg6.add(emitter);
    emitter.start(true, life, null, spec.count);
    this.emitters.push({ emitter, ttl: life / 1000 + 0.3 });
  }

  updateEmitters(dt) {
    for (const e of this.emitters) e.ttl -= dt;
    for (const e of this.emitters.filter((x) => x.ttl <= 0)) e.emitter.destroy();
    this.emitters = this.emitters.filter((e) => e.ttl > 0);
  }

  updateBlasts(dt) {
    const fx = blastFx;
    const g = this.ringGfx;
    for (const b of this.blasts) {
      b.age += dt;
      const frame = Math.floor(b.age * fx.fps);
      if (frame >= fx.frames) {
        b.ball?.destroy();
        b.ball = null;
      } else if (b.ball && frame !== b.frame) {
        b.frame = frame;
        b.ball.loadTexture(`blast_${frame}`);
      }
      if (b.ball) b.ball.scale.y = b.ball.scale.x < 0 ? -b.ball.scale.x : b.ball.scale.x;
      b.white.alpha = Math.max(0, 1 - b.age / fx.flash.seconds) * 0.9;
      b.warm.alpha = 0.55 * Math.max(0, 1 - b.age / fx.glow.seconds) ** 1.5;
      // the shockwave runs out to the actual blast radius, so the player sees what it reached
      const k = b.age / fx.ring.seconds;
      if (k < 1) {
        const r = b.radius * ease(k);
        g.beginFill(fx.flash.color, 0.1 * (1 - k) ** 2);
        g.drawCircle(b.x, b.y, r * 2);
        g.endFill();
        g.lineStyle(fx.ring.width * (1 - k) + 1, fx.ring.color, fx.ring.alpha * (1 - k));
        g.drawCircle(b.x, b.y, r * 2);
        g.lineStyle(1.5, fx.ring.color, fx.ring.alpha * 0.6 * (1 - k));
        g.drawCircle(b.x, b.y, r * 2 * 0.82);
        g.lineStyle(0);
      }
    }
    for (const b of this.blasts) {
      if (b.age < Math.max(fx.glow.seconds, fx.ring.seconds, fx.frames / fx.fps)) continue;
      b.white.destroy();
      b.warm.destroy();
      b.done = true;
    }
    this.blasts = this.blasts.filter((b) => !b.done);
  }

  // ---- scorch on the ground -----------------------------------------------------------------------------

  updateScorch(dt) {
    const growing = this.scorches.some((s) => s.age < blastFx.scorch.grow);
    if (!growing && !this.scorchDirty) return;
    const g = this.scorchGfx;
    g.clear();
    const { alpha } = blastFx.scorch;
    for (const s of this.scorches) {
      s.age += dt;
      const e = ease(s.age / blastFx.scorch.grow);
      const layers = [
        [1.55, 0x0b0c0f, alpha * 0.4],
        [1, 0x07080a, alpha],
        [0.46, 0x030405, alpha * 1.3],
      ];
      for (const [scale, colour, a] of layers) {
        g.beginFill(colour, Math.min(0.9, a));
        for (const b of stainBlobs(s.seed + Math.round(scale * 10), s.radius * scale)) g.drawCircle(s.x + b.dx * e, s.y + b.dy * e, b.r * 2 * (0.25 + 0.75 * e));
        g.endFill();
      }
      g.lineStyle(2.5, 0x050607, 0.3);
      for (const r of s.rays) {
        g.moveTo(s.x + Math.cos(r.angle) * s.radius * 0.5, s.y + Math.sin(r.angle) * s.radius * 0.5);
        g.lineTo(s.x + Math.cos(r.angle) * s.radius * r.len * e, s.y + Math.sin(r.angle) * s.radius * r.len * e);
      }
      g.lineStyle(0);
    }
    this.scorchDirty = false;
  }

  // ---- fire ---------------------------------------------------------------------------------------------------

  // Pockets of fire on open ground around the blast. They catch as the shockwave passes, burn a while and
  // die back; they are scenery, nothing in the simulation reads them.
  ignite(x, y, radius) {
    const spec = blastFx.fires;
    const want = Math.round(randRange(spec.count[0], spec.count[1]));
    const buildings = allBuildings().map((e) => e.getComponent("BuildingDamageComponent").bounds);
    const placed = [];
    for (let tries = 0; tries < 160 && placed.length < want; tries++) {
      const d = radius * (spec.reach[0] + (spec.reach[1] - spec.reach[0]) * Math.sqrt(random()));
      const a = random() * TAU;
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      if (nav().circleBlocked(px, py, 9) || !nav().lineClear(x, y, px, py)) continue;
      if (buildings.some((b) => px > b.x - 6 && px < b.x + b.w + 6 && py > b.y - 6 && py < b.y + b.h + 40)) continue;
      if (placed.some((p) => Math.hypot(p.x - px, p.y - py) < spec.spacing)) continue;
      placed.push({ x: px, y: py, d });
    }
    for (const p of placed) this.addFire(p.x, p.y, { delay: 0.25 + p.d / (radius / blastFx.ring.seconds), life: randRange(spec.seconds[0], spec.seconds[1]), scale: randRange(0.62, 0.92) });
  }

  addFire(x, y, { delay = 0, life, scale = 1, layer = "fg3", roof = null }) {
    if (this.fires.length >= blastFx.fires.max) return;
    this.fires.push({ x, y, delay, life, scale, layer, roof, age: 0, offset: random() * 4, flip: random() < 0.5 ? -1 : 1, puff: random() * blastFx.smoke_puff.every, sprite: null, glow: null });
  }

  updateFires(dt) {
    for (const f of this.fires) {
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      if (!f.sprite) {
        f.sprite = game.add.sprite(f.x, f.y, "flame_0");
        f.sprite.anchor.setTo(0.5, 0.9);
        spriteLayers[f.layer].add(f.sprite);
        f.glow = game.add.sprite(f.x, f.y - 8, "glow_fire");
        f.glow.anchor.setTo(0.5);
        f.glow.blendMode = Phaser.blendModes.ADD;
        spriteLayers.lighting.add(f.glow);
      }
      f.age += dt;
      const remain = f.life - f.age;
      const up = Math.min(1, f.age / 0.35);
      const grow = up < 1 ? ease(up) * 1.12 : 1; // catches with a little overshoot
      const dying = Math.min(1, Math.max(0, remain / 2.6));
      const sc = f.scale * grow * (0.3 + 0.7 * dying);
      const flicker = 0.92 + 0.1 * Math.sin((f.age + f.offset) * 16);
      f.sprite.scale.setTo(sc * f.flip, sc * flicker);
      const frame = Math.floor((f.age + f.offset) * blastFx.flame.fps) % blastFx.flame.frames;
      if (f.sprite.heistFrame !== frame) {
        f.sprite.heistFrame = frame;
        f.sprite.loadTexture(`flame_${frame}`);
      }
      const visible = f.roof ? f.roof.alpha : coveredByRoof(f.x, f.y) ? 0 : 1;
      f.sprite.alpha = visible * Math.min(1, dying * 2);
      f.glow.scale.setTo(0.9 * f.scale * (0.5 + 0.5 * dying));
      f.glow.alpha = visible * 0.5 * dying * (0.85 + 0.15 * Math.sin((f.age + f.offset) * 13));
      f.puff -= dt;
      if (f.puff <= 0 && dying > 0.3 && visible > 0.3) {
        f.puff = blastFx.smoke_puff.every * (0.7 + random() * 0.7);
        this.addPuff(f.x + (random() - 0.5) * 8, f.y - 26 * sc);
      }
    }
    for (const f of this.fires.filter((x) => x.age >= x.life)) {
      f.sprite?.destroy();
      f.glow?.destroy();
    }
    this.fires = this.fires.filter((f) => f.age < f.life);
  }

  addPuff(x, y) {
    if (this.puffs.length >= blastFx.smoke_puff.max) return;
    const sprite = game.add.sprite(x, y, "smoke_puff");
    sprite.anchor.setTo(0.5);
    spriteLayers.fg4.add(sprite);
    this.puffs.push({ sprite, age: 0, drift: (random() - 0.5) * 12 });
  }

  updatePuffs(dt) {
    const spec = blastFx.smoke_puff;
    for (const p of this.puffs) {
      p.age += dt;
      const k = p.age / spec.seconds;
      p.sprite.y -= spec.rise * dt;
      p.sprite.x += p.drift * dt;
      p.sprite.scale.setTo(0.35 + 0.8 * k);
      p.sprite.alpha = 0.55 * (1 - k) * Math.min(1, p.age * 5);
    }
    for (const p of this.puffs.filter((x) => x.age >= spec.seconds)) p.sprite.destroy();
    this.puffs = this.puffs.filter((p) => p.age < spec.seconds);
  }

  // ---- buildings -------------------------------------------------------------------------------------------------

  onBuildingDamaged(ev) {
    const entity = entityManager().getEntityById(ev.id);
    const b = entity?.getComponent("BuildingDamageComponent");
    if (!b) return;
    this.dropDamage(ev.id);
    const seed = Math.floor(b.bounds.x * 7 + b.bounds.y * 3);
    const set = { sprites: [], keys: [], roof: null, roofSprite: null };
    const add = (canvas, x, y, layer) => {
      const key = `damage_${ev.id}_${this.serial++}`;
      game.cache.addImage(key, "", canvas);
      const sprite = game.add.sprite(x, y, key);
      spriteLayers[layer].add(sprite);
      set.sprites.push(sprite);
      set.keys.push(key);
      return sprite;
    };

    // the roof: over the roof's own sprite when it has one (it fades with it), or on the ground layer when
    // the roof is only painted into the city
    const rr = b.roof ?? b.bounds;
    const mask = b.roof?.pitched && game.cache.checkImageKey(b.roof.key) ? game.cache.getImage(b.roof.key) : null;
    const { canvas: roofCanvas, holes } = roofDamageCanvas(Math.ceil(rr.w), Math.ceil(rr.h), { severity: ev.severity, from: { x: ev.x - rr.x, y: ev.y - rr.y }, seed }, mask);
    set.roof = b.roof ? this.roofOf(ev.id) : null;
    set.roofSprite = add(roofCanvas, rr.x, rr.y, b.roof ? "fg5" : "fg0");

    // the south wall
    const avoid = b.doors.filter((d) => d.ny === -1).map((d) => ({ x: d.rect.x + d.rect.w / 2 - b.bounds.x, w: d.rect.w }));
    add(faceDamageCanvas(Math.ceil(b.bounds.w), b.faceHeight, { severity: ev.severity, seed: seed + 11, avoid }), b.bounds.x, b.bounds.y + b.bounds.h, "fg0");

    // rubble heaped in each doorway
    b.doors.forEach((d, i) => {
      const south = d.ny === -1;
      const w = Math.ceil(d.rect.w + 12);
      const h = Math.ceil(d.rect.h + 12 + (south ? 20 : 0));
      add(rubblePile(w, h, seed + 31 * (i + 1)), d.rect.x - 6, d.rect.y - 6, "fg1");
    });

    // a bad hit leaves the holes in the roof burning
    if (ev.severity >= blastFx.roofFires.minSeverity) {
      holes.slice(0, 2).forEach((h) => {
        const [lo, hi] = blastFx.roofFires.seconds;
        this.addFire(rr.x + h.x, rr.y + h.y + 3, { delay: 0.4 + random() * 0.6, life: randRange(lo, hi), scale: Math.min(0.8, 0.38 + h.r / 54), layer: "fg5", roof: set.roof ?? { alpha: 1 } });
      });
    }
    this.damage.set(ev.id, set);
  }

  roofOf(establishmentId) {
    return entityManager().world.find((e) => e.getComponent("RoofComponent")?.establishmentId === establishmentId)?.getComponent("RoofComponent") ?? null;
  }

  // Gone at once (a second blast is replacing it)
  dropDamage(id) {
    const set = this.damage.get(id);
    if (!set) return;
    set.sprites.forEach((s) => s.destroy());
    set.keys.forEach((k) => game.cache.removeImage(k, true));
    this.damage.delete(id);
  }

  onBuildingRecovered({ id }) {
    const set = this.damage.get(id);
    if (!set) return;
    this.damage.delete(id);
    this.fading.push({ set, t: 0 });
  }

  updateDamage(dt) {
    for (const set of this.damage.values()) this.followRoof(set, 1);
    for (const f of this.fading) {
      f.t += dt;
      this.followRoof(f.set, Math.max(0, 1 - f.t / blastFx.recoverFade));
    }
    for (const f of this.fading.filter((x) => x.t >= blastFx.recoverFade)) {
      f.set.sprites.forEach((s) => s.destroy());
      f.set.keys.forEach((k) => game.cache.removeImage(k, true));
    }
    this.fading = this.fading.filter((f) => f.t < blastFx.recoverFade);
  }

  // Damage on a roof fades with the roof when the player steps inside; the rest just fades with its own timer
  followRoof(set, k) {
    const roofAlpha = set.roof ? set.roof.alpha : 1;
    set.sprites.forEach((s) => {
      s.alpha = k;
    });
    if (set.roofSprite) {
      set.roofSprite.alpha = k * roofAlpha;
      set.roofSprite.visible = set.roofSprite.alpha > 0.02;
    }
  }

  // The clean-up crews have been: the scorch and the stains in the area are gone
  onCleared({ x, y }) {
    this.scorches = this.scorches.filter((s) => s.x !== x || s.y !== y);
    this.scorchGfx.clear();
    this.scorchDirty = true;
  }
}

