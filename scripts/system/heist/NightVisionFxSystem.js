import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled } from "../utils/heist/world.js";
import { viewOf } from "../utils/heist/equipment.js";
import { colourTexture } from "../utils/heist/viewArt.js";

// The screen treatment of whatever the controlled actor wears (Items.js `view`): a multiplied tint, an
// additive lift and darker edges, faded in and out. A camera overlay only: it does not touch the world's
// lighting, and what the goggles do for sight is `vision` in the same item, read by VisionSystem.
export class NightVisionFxSystem extends System {
  constructor() {
    super();
    this.level = 0;
    this.view = null; // the treatment currently drawn, kept while it fades out
    const overlay = (key, blend) => {
      const s = game.add.sprite(0, 0, key);
      s.fixedToCamera = true;
      s.width = game.width;
      s.height = game.height;
      s.blendMode = blend;
      s.visible = false;
      spriteLayers.lighting.add(s);
      return s;
    };
    this.tint = overlay("view_black", Phaser.blendModes.MULTIPLY);
    this.lift = overlay("view_black", Phaser.blendModes.ADD);
    this.edge = overlay("vignette", Phaser.blendModes.NORMAL);
  }

  update(dt) {
    const wanted = viewOf(getControlled());
    if (wanted && wanted !== this.view) {
      this.view = wanted;
      this.tint.loadTexture(colourTexture(`view_tint_${wanted.tint.color}`, wanted.tint.color));
      this.lift.loadTexture(colourTexture(`view_lift_${wanted.lift.color}`, wanted.lift.color));
      for (const s of [this.tint, this.lift]) {
        s.width = game.width;
        s.height = game.height;
      }
    }
    const view = this.view;
    if (!view) return;
    const step = dt / Math.max(0.01, view.fade);
    this.level = wanted ? Math.min(1, this.level + step) : Math.max(0, this.level - step);
    this.tint.alpha = view.tint.strength * this.level;
    this.lift.alpha = view.lift.strength * this.level;
    this.edge.alpha = view.edge * this.level;
    for (const s of [this.tint, this.lift, this.edge]) s.visible = this.level > 0;
    if (!wanted && this.level === 0) this.view = null;
  }
}
