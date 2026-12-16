import { hacking } from "../../../data/heist/Hacking.js";

// Where a target's action list sits, in world px. Pure, so the logic (what is the cursor on?) and the view (what
// to draw) cannot disagree. The panel starts inside the target's pick circle, so moving the cursor from the target
// onto it never leaves the target.
export function panelLayout(at, count) {
  const { width, header, row, pad } = hacking.panel;
  const x = at.x + hacking.pickRadius - 6;
  const y = at.y - header - pad;
  const rows = Array.from({ length: count }, (_, i) => ({ x: x + pad, y: y + header + i * row, w: width - pad * 2, h: row }));
  return { x, y, w: width, h: header + count * row + pad, rows };
}

const inside = (r, px, py) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

export const panelContains = (layout, px, py) => inside(layout, px, py);

// The row under a point, or null
export function rowAt(layout, px, py) {
  const i = layout.rows.findIndex((r) => inside(r, px, py));
  return i < 0 ? null : i;
}
