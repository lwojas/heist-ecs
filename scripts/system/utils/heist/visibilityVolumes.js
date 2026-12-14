import { nav } from "./world.js";

// Questions perception asks about temporary visibility blockers (smoke and the like). Both are about
// the world as it is now and ignore who is asking. A volume does not reach through walls: it only
// counts if nothing solid sits between its centre and the point or line being asked about.
export class VisibilityVolumes {
  constructor(list) {
    this.list = list; // () => entities carrying VisibilityVolumeComponent
  }

  // What an observer standing at (x, y) keeps of their sight: 1 in clear air, less inside a volume
  multiplierAt(x, y) {
    let m = 1;
    for (const e of this.list()) {
      const v = e.getComponent("VisibilityVolumeComponent");
      if (v.density <= 0) continue;
      const c = e.getComponent("Position");
      const d = Math.hypot(x - c.x, y - c.y);
      if (d >= v.currentRadius) continue;
      if (!nav().lineClear(c.x, c.y, x, y)) continue;
      const local = Math.min(1, (1 - d / v.currentRadius) / (1 - v.core));
      m *= 1 - Math.min(1, v.reduction * v.density * local);
    }
    return m;
  }

  // How much the air between two points hides what is beyond: >= 1 means it cannot be seen through
  opacityAlong(x0, y0, x1, y1) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len === 0) return 0;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    let opacity = 0;
    for (const e of this.list()) {
      const v = e.getComponent("VisibilityVolumeComponent");
      if (v.density <= 0) continue;
      const c = e.getComponent("Position");
      const along = (c.x - x0) * ux + (c.y - y0) * uy;
      const h2 = (c.x - x0) ** 2 + (c.y - y0) ** 2 - along * along;
      const r = v.currentRadius;
      if (h2 >= r * r) continue;
      const half = Math.sqrt(r * r - h2);
      const chord = Math.min(len, along + half) - Math.max(0, along - half);
      if (chord <= 0) continue;
      const t = Math.max(0, Math.min(len, along));
      if (!nav().lineClear(c.x, c.y, x0 + ux * t, y0 + uy * t)) continue;
      opacity += chord * v.density * v.reduction * v.opacityPerPx;
    }
    return opacity;
  }
}
