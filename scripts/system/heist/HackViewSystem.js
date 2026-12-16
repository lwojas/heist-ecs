import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled, entityManager } from "../utils/heist/world.js";
import { panelLayout } from "../utils/heist/hackPanel.js";
import { hacking } from "../../data/heist/Hacking.js";

const FONT = "Menlo, 'IBM Plex Mono', 'SF Mono', Consolas, monospace";
const CYAN = 0x8fd3ff; // the same blue as precision mode's silhouettes
const W = 1280;
const H = 720;

// What Hack Mode looks like, drawn from HackerComponent and nothing else. A faint tint over the screen, a ring and
// name on everything hackable in range, and beside the one the cursor is on a short list of its hacks (unusable
// ones greyed, with why). Presentation only: it never decides what is hackable or usable.
export class HackViewSystem extends System {
  constructor() {
    super();
    this.screen = game.add.graphics(0, 0); // camera-fixed: the tint and the banner
    this.screen.fixedToCamera = true;
    spriteLayers.debug.add(this.screen);
    this.world = game.add.graphics(0, 0); // world-space, like the precision rings
    spriteLayers.debug.add(this.world);
    this.banner = this.text(W / 2, 96, 11, "#8fd3ff", true);
    this.note = this.text(W / 2, 114, 10, "#ff6b6b", true);
    this.pool = []; // world-space texts, reused every frame
  }

  text(x, y, size, color, fixed = false) {
    const t = game.add.text(x, y, "", { font: `${size}px ${FONT}`, fill: color, stroke: "#05070a", strokeThickness: 3 });
    if (fixed) {
      t.fixedToCamera = true;
      t.cameraOffset.setTo(x, y);
      t.anchor.setTo(0.5, 0);
    }
    t.visible = false;
    spriteLayers.debug.add(t);
    return t;
  }

  label(i, x, y, str, color, size = 11, anchorX = 0) {
    const t = (this.pool[i] ??= this.text(0, 0, size, color));
    t.visible = true;
    t.setText(str);
    t.addColor(color, 0);
    t.anchor.setTo(anchorX, 0);
    t.position.setTo(Math.round(x), Math.round(y));
    return i + 1;
  }

  update() {
    const g = this.world;
    g.clear();
    this.screen.clear();
    for (const t of this.pool) t.visible = false;
    const h = getControlled().getComponent("HackerComponent");
    const on = !!h?.active;
    this.banner.visible = on;
    this.note.visible = on && !!h.feedback;
    if (!on) return;

    this.screen.beginFill(0x0b2230, 0.16);
    this.screen.drawRect(0, 0, W, H);
    this.screen.endFill();
    this.screen.lineStyle(2, CYAN, 0.35);
    this.screen.drawRect(3, 3, W - 6, H - 6);
    this.banner.setText("HACK MODE  ·  CLICK A HACK  ·  [H] / [ESC] / [RMB] CANCEL");
    this.note.setText(h.feedback ?? "");

    let n = 0;
    for (const c of h.candidates) {
      const e = entityManager().getEntityById(c.id);
      if (!e) continue;
      const p = e.getComponent("Position");
      const hovered = c.id === h.targetId;
      g.lineStyle(hovered ? 2.5 : 1.5, CYAN, hovered ? 1 : 0.55);
      g.drawCircle(p.x, p.y, hovered ? 40 : 34);
      g.lineStyle(1, CYAN, 0.25);
      g.drawCircle(p.x, p.y, hacking.pickRadius * 2);
      const name = e.getComponent("HackableComponent").label ?? e.getComponent("ActorComponent")?.name ?? "TARGET";
      if (!hovered) n = this.label(n, p.x, p.y - 38, name, "#8fd3ff", 10, 0.5);
      else n = this.panel(n, g, p, name, c.options, h);
    }
  }

  // The hovered target's action list, as drawn in world space beside it
  panel(n, g, p, name, options, h) {
    const L = panelLayout(p, options.length);
    g.lineStyle(1, CYAN, 0.8);
    g.beginFill(0x07121a, 0.85);
    g.drawRect(L.x, L.y, L.w, L.h);
    g.endFill();
    n = this.label(n, L.x + hacking.panel.pad, L.y + 8, name, "#8fd3ff", 10);
    options.forEach((o, i) => {
      const r = L.rows[i];
      const lit = i === h.hoverOption;
      if (lit) {
        g.lineStyle(1, o.available ? CYAN : 0x56606c, 1);
        g.beginFill(o.available ? CYAN : 0x56606c, o.available ? 0.25 : 0.1);
        g.drawRect(r.x, r.y, r.w, r.h - 4);
        g.endFill();
      }
      n = this.label(n, r.x + 8, r.y + 7, o.name, o.available ? "#e8edf2" : "#56606c", 12);
      n = this.label(n, r.x + 8, r.y + 29, o.available ? o.description : o.reason, o.available ? "#9aa5b1" : "#ff6b6b", 9);
    });
    return n;
  }
}
