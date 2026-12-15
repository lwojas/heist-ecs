import { System } from "../System.js";
import { visibility } from "../../data/heist/Visibility.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled } from "../utils/heist/world.js";
import { colourTexture, maskTexture, MASK_RADIUS } from "../utils/heist/viewArt.js";

const PAD = 600; // how far past the screen the dark blocks reach, so the camera lagging a frame shows no edge

// Darkens the screen beyond how far the player can effectively see (their SightComponent range times the
// multiplier from VisionSystem), so dark, blackout and smoke close in on them the way they do on an NPC.
// Presentation only, and it reads the same sight data NPCs use: nothing here decides anything. Switched by
// `visibility.player.enabled`, checked every frame, so it can be turned off while playing (F3).
export class VisionMaskSystem extends System {
  constructor() {
    super();
    this.disc = game.add.sprite(0, 0, maskTexture());
    this.disc.anchor.setTo(0.5);
    this.blocks = Array.from({ length: 4 }, () => game.add.sprite(0, 0, colourTexture("view_black", "#000000")));
    for (const s of [this.disc, ...this.blocks]) spriteLayers.shadows.add(s);
    this.radius = null; // current edge, eased
  }

  update(dt) {
    const cfg = visibility.player;
    const hero = getControlled();
    const sight = hero?.getComponent("SightComponent");
    const show = cfg.enabled && !!sight;
    for (const s of [this.disc, ...this.blocks]) s.visible = show;
    if (!show) {
      this.radius = null;
      return;
    }
    const target = Math.max(cfg.minRadius, sight.range * sight.multiplier);
    this.radius = this.radius === null ? target : this.radius + (target - this.radius) * Math.min(1, dt * cfg.easing);
    const r = this.radius;
    const at = hero.getComponent("Position");
    const cam = game.camera;
    const view = { l: cam.x - PAD, t: cam.y - PAD, r: cam.x + cam.width + PAD, b: cam.y + cam.height + PAD };
    const sq = { l: at.x - r, t: at.y - r, r: at.x + r, b: at.y + r };
    this.disc.position.setTo(at.x, at.y);
    this.disc.scale.setTo(r / MASK_RADIUS);
    this.disc.alpha = cfg.outsideAlpha;
    const place = (s, l, t, rr, b) => {
      s.position.setTo(l, t);
      s.width = Math.max(0, rr - l);
      s.height = Math.max(0, b - t);
      s.alpha = cfg.outsideAlpha;
      s.visible = s.width > 0 && s.height > 0;
    };
    place(this.blocks[0], view.l, view.t, view.r, sq.t); // above
    place(this.blocks[1], view.l, sq.b, view.r, view.b); // below
    place(this.blocks[2], view.l, sq.t, sq.l, sq.b); // left
    place(this.blocks[3], sq.r, sq.t, view.r, sq.b); // right
  }
}
