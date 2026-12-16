import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getControlled, entityManager } from "../utils/heist/world.js";
import { isWorn } from "../utils/heist/equipment.js";
import { TOOL_ID } from "./HackingSystem.js";

const FONT = "Menlo, 'IBM Plex Mono', 'SF Mono', Consolas, monospace";
const W = 1280;
const ROWS = 4;
const ROW_H = 34;
const TOP = 470;

// The small panel the hacking tool shows for what is aimed at: its name, then each hack with a key, what it does
// and, if it cannot be used right now, why. Presentation only: it reads HackerComponent and changes nothing.
export class HackViewSystem extends System {
  constructor() {
    super();
    this.gfx = game.add.graphics(0, 0);
    this.gfx.fixedToCamera = true;
    spriteLayers.debug.add(this.gfx);
    this.title = this.text(W / 2, TOP, 11, "#8fd3ff");
    this.hint = this.text(W / 2, 566, 10, "#56606c");
    this.rows = Array.from({ length: ROWS }, (_, i) => ({
      name: this.text(W / 2 - 150, TOP + 22 + i * ROW_H, 13, "#e8edf2"),
      note: this.text(W / 2 - 150, TOP + 38 + i * ROW_H, 10, "#9aa5b1"),
    }));
  }

  text(x, y, size, color) {
    const t = game.add.text(0, 0, "", { font: `${size}px ${FONT}`, fill: color, stroke: "#05070a", strokeThickness: 3 });
    t.fixedToCamera = true;
    t.cameraOffset.setTo(Math.round(x), Math.round(y));
    t.visible = false;
    spriteLayers.debug.add(t);
    return t;
  }

  update() {
    const g = this.gfx;
    g.clear();
    const hero = getControlled();
    const h = hero.getComponent("HackerComponent");
    const worn = !!h && isWorn(hero, TOOL_ID);
    this.title.visible = this.hint.visible = worn;
    for (const r of this.rows) r.name.visible = r.note.visible = false;
    if (!worn) return;
    const target = h.targetId ? entityManager().getEntityById(h.targetId) : null;
    if (!target) {
      this.title.setText("HACKING TOOL");
      this.hint.setText("AIM AT A TARGET IN RANGE   ·   [H] PUT AWAY");
      return;
    }
    // a bracket round the target
    const p = target.getComponent("Position");
    const cam = game.camera;
    const sx = p.x - cam.x;
    const sy = p.y - cam.y;
    g.lineStyle(1.5, 0x8fd3ff, 0.9);
    g.drawRect(sx - 16, sy - 16, 32, 32);
    this.title.setText(`HACK  ·  ${target.getComponent("HackableComponent").label ?? target.getComponent("ActorComponent")?.name ?? "TARGET"}`);
    this.hint.setText(h.options.length ? "[1-4] USE" : "");
    h.options.slice(0, ROWS).forEach((o, i) => {
      const row = this.rows[i];
      row.name.visible = row.note.visible = true;
      row.name.setText(`[${i + 1}] ${o.name}`);
      row.name.addColor(o.available ? "#e8edf2" : "#56606c", 0);
      row.note.setText(o.available ? o.description : o.reason);
      row.note.addColor(o.available ? "#9aa5b1" : "#ff6b6b", 0);
    });
  }
}
