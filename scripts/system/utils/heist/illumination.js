import { lighting } from "../../../data/heist/Lighting.js";
import { angleDiff } from "./geometry.js";

// Gameplay illumination: how much usable light there is at a point, 0 (dark) to 1 (fully lit).
// Perception asks this; it never reads what is drawn. Visuals and gameplay both follow the same
// LightSourceComponent state.
//
// Every light's contribution to the cells around it is worked out once, with walls blocking it
// (a streetlight does not light a shop through its wall). Switching a light or a power group then
// recomputes only the cells that light reaches. Lookups are one array read.
export class Illumination {
  constructor(nav, { indoor = [], ambient = lighting.ambient } = {}) {
    this.nav = nav;
    this.cell = nav.cell;
    this.cols = nav.cols;
    this.rows = nav.rows;
    this.ambient = ambient;
    this.base = new Float32Array(this.cols * this.rows).fill(ambient.outdoor);
    for (const r of indoor) nav.eachCell(r.x, r.y, r.w, r.h, (i) => (this.base[i] = ambient.indoor));
    this.level = Float32Array.from(this.base);
    this.lights = new Map(); // entity id -> { comp, cells: Int32Array, values: Float32Array }
    this.byCell = new Map(); // cell index -> [{ light, value }]
    this.groupPower = new Map(); // group id -> boolean (missing means on)
    this.byGroup = new Map(); // group id -> Set of light records
    this.mobile = new Set(); // lights that move (torches): not in the grid, added to a query on the spot
    this.dirty = new Set(); // cell indices to recompute
    this.revision = 0; // bumps whenever any light's state changes
  }

  has(entity) {
    return this.lights.has(entity.id);
  }

  add(entity) {
    const comp = entity.getComponent("LightSourceComponent");
    const { cells, values } = comp.mobile ? { cells: new Int32Array(0), values: new Float32Array(0) } : this.footprint(comp);
    const light = { id: entity.id, entity, comp, cells, values };
    this.lights.set(entity.id, light);
    cells.forEach((c, i) => {
      if (!this.byCell.has(c)) this.byCell.set(c, []);
      this.byCell.get(c).push({ light, value: values[i] });
    });
    if (comp.mobile) this.mobile.add(light);
    for (const g of comp.groups) {
      if (!this.byGroup.has(g)) this.byGroup.set(g, new Set());
      this.byGroup.get(g).add(light);
    }
    comp.lit = this.computeLit(comp);
    if (comp.lit) for (const c of cells) this.dirty.add(c);
    return light;
  }

  // A light that no longer exists (its owner left the world) stops lighting anything
  remove(id) {
    const light = this.lights.get(id);
    if (!light) return;
    for (const c of light.cells) {
      this.dirty.add(c);
      this.byCell.set(c, this.byCell.get(c).filter((e) => e.light !== light));
    }
    for (const g of light.comp.groups) this.byGroup.get(g)?.delete(light);
    this.mobile.delete(light);
    this.lights.delete(id);
    light.comp.lit = false;
    this.revision++;
  }

  // The cells a light reaches and what it adds to each, with walls in the way blocking it
  footprint(comp) {
    const { nav, cell, cols, rows } = this;
    const sourceInWall = nav.isBlockedAt(comp.x, comp.y);
    const x0 = Math.max(0, Math.floor((comp.x - comp.radius) / cell));
    const x1 = Math.min(cols - 1, Math.floor((comp.x + comp.radius) / cell));
    const y0 = Math.max(0, Math.floor((comp.y - comp.radius) / cell));
    const y1 = Math.min(rows - 1, Math.floor((comp.y + comp.radius) / cell));
    const cells = [];
    const values = [];
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const px = nav.centerOf(cx);
        const py = nav.centerOf(cy);
        const d = Math.hypot(px - comp.x, py - comp.y);
        if (d >= comp.radius) continue;
        if (!sourceInWall && !nav.lineClear(comp.x, comp.y, px, py)) continue;
        cells.push(cy * cols + cx);
        values.push(comp.intensity * (1 - d / comp.radius) ** comp.falloff);
      }
    }
    return { cells: Int32Array.from(cells), values: Float32Array.from(values) };
  }

  computeLit(comp) {
    return comp.enabled && !comp.destroyed && comp.groups.every((g) => this.groupPower.get(g) !== false);
  }

  // Re-derives a light's lit state and queues its cells if that changed
  refresh(light) {
    const lit = this.computeLit(light.comp);
    if (lit === light.comp.lit) return false;
    light.comp.lit = lit;
    for (const c of light.cells) this.dirty.add(c);
    this.revision++;
    return true;
  }

  // ---- changing light state: always go through these so the grid stays current

  setEnabled(entity, enabled) {
    const light = this.lights.get(entity.id);
    if (!light || light.comp.destroyed) return;
    light.comp.enabled = enabled;
    this.refresh(light);
  }

  // Permanent: a shot-out lamp stays out. Returns true if it was working until now
  destroy(entity) {
    const light = this.lights.get(entity.id);
    if (!light || light.comp.destroyed) return false;
    const wasLit = light.comp.lit;
    light.comp.destroyed = true;
    this.refresh(light);
    return wasLit;
  }

  setGroupPower(group, on) {
    if ((this.groupPower.get(group) !== false) === on) return;
    this.groupPower.set(group, on);
    for (const light of this.byGroup.get(group) ?? []) this.refresh(light);
  }

  groupOn(group) {
    return this.groupPower.get(group) !== false;
  }

  lightsInGroup(group) {
    return [...(this.byGroup.get(group) ?? [])].map((l) => l.entity);
  }

  // ---- queries

  // Applies queued changes to the grid. levelAt does this itself, so a query is never stale
  flush() {
    if (!this.dirty.size) return;
    for (const c of this.dirty) {
      let level = this.base[c];
      for (const { light, value } of this.byCell.get(c) ?? []) if (light.comp.lit) level += value;
      this.level[c] = Math.min(1, level);
    }
    this.dirty.clear();
  }

  // `excludeId` leaves one light out: an officer asking how dark it is must not count their own torch
  levelAt(x, y, excludeId = null) {
    this.flush();
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    let level = cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows ? this.ambient.outdoor : this.level[cy * this.cols + cx];
    for (const { id, comp } of this.mobile) {
      if (!comp.lit || id === excludeId) continue;
      const d = Math.hypot(x - comp.x, y - comp.y);
      let add = 0;
      if (comp.spill && d < comp.spill.radius) add += comp.spill.intensity * (1 - d / comp.spill.radius) ** comp.spill.falloff; // all round
      const inCone = comp.cone == null || d <= 4 || Math.abs(angleDiff(comp.angle, Math.atan2(y - comp.y, x - comp.x))) <= comp.cone / 2;
      if (d < comp.radius && inCone) add += comp.intensity * (1 - d / comp.radius) ** comp.falloff; // along the beam
      if (add <= 0) continue;
      if (!this.nav.isBlockedAt(comp.x, comp.y) && !this.nav.lineClear(comp.x, comp.y, x, y)) continue;
      level += add;
    }
    return Math.min(1, level);
  }
}
