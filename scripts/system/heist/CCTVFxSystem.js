import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { now, getControlled } from "../utils/heist/world.js";
import { random } from "../utils/heist/rng.js";
import { LED_OFFSET } from "../utils/heist/cctvArt.js";

const SMOKE_SECONDS = 30; // how long a wrecked camera keeps smoking
const PUFF = { every: 0.45, life: 1.8, rise: 22, max: 30, near: 900 };

// A destroyed camera smoulders: thin grey smoke drifts up from the wreck for a while, with a burst
// when it dies. Purely visual, so it only exists with a renderer.
export class CCTVFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["CCTVComponent", "Position"]);
    this.puffs = [];
  }

  update(dt) {
    const t = now();
    const hero = getControlled();
    const hp = hero?.getComponent("Position");
    for (const cam of this.entities) {
      const cctv = cam.getComponent("CCTVComponent");
      const pos = cam.getComponent("Position");
      this.updateLed(cam, cctv, pos);
      if (!cctv.destroyed) continue;
      if (cctv.destroyedAt == null) {
        cctv.destroyedAt = t;
        for (let i = 0; i < 4; i++) this.addPuff(pos.x, pos.y);
      }
      if (t - cctv.destroyedAt > SMOKE_SECONDS) continue;
      if (hp && Math.hypot(pos.x - hp.x, pos.y - hp.y) > PUFF.near) continue;
      cctv.puffIn = (cctv.puffIn ?? 0) - dt;
      if (cctv.puffIn <= 0) {
        cctv.puffIn = PUFF.every * (0.7 + random() * 0.7);
        this.addPuff(pos.x, pos.y);
      }
    }
    this.updatePuffs(dt);
  }

  // The green LED lights while this camera has the player in view
  updateLed(cam, cctv, pos) {
    const on = cctv.seesPlayer && !cctv.destroyed;
    if (!on && !cctv.led) return;
    if (!cctv.led) {
      cctv.led = game.add.sprite(0, 0, "cctv_led_green");
      cctv.led.anchor.setTo(0.5);
      spriteLayers.fg4.add(cctv.led);
    }
    const off = LED_OFFSET[Math.cos(cctv.angle) >= 0 ? "r" : "l"];
    cctv.led.x = pos.x + off.x;
    cctv.led.y = pos.y + off.y;
    cctv.led.visible = on;
  }

  addPuff(x, y) {
    if (this.puffs.length >= PUFF.max) return;
    const sprite = game.add.sprite(x + 3 + (random() - 0.5) * 4, y + 2, "smoke_puff");
    sprite.anchor.setTo(0.5);
    spriteLayers.fg4.add(sprite);
    this.puffs.push({ sprite, age: 0, drift: (random() - 0.3) * 8 });
  }

  updatePuffs(dt) {
    for (const p of this.puffs) {
      p.age += dt;
      const k = p.age / PUFF.life;
      p.sprite.y -= PUFF.rise * dt;
      p.sprite.x += p.drift * dt;
      p.sprite.scale.setTo(0.18 + 0.4 * k);
      p.sprite.alpha = 0.5 * (1 - k) * Math.min(1, p.age * 6);
    }
    for (const p of this.puffs.filter((x) => x.age >= PUFF.life)) p.sprite.destroy();
    this.puffs = this.puffs.filter((p) => p.age < PUFF.life);
  }
}
