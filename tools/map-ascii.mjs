// Prints a map as text so a layout can be judged without the game: node tools/map-ascii.mjs [map]
// + arterial/ring  : street  = service lane  - pedestrian alley  b building  P precinct  p parking  letters = businesses
import { resolveMap } from "../scripts/data/heist/maps/index.js";
import { establishmentTemplates as T } from "../scripts/data/heist/Establishments.js";
const m = resolveMap(process.argv[2] ?? "downtown");
const S = 50; // px per char
const cols = Math.ceil(m.width / S), rows = Math.ceil(m.height / S);
const g = Array.from({ length: rows }, () => Array(cols).fill("."));
const fill = (r, ch) => { for (let y = Math.floor(r.y / S); y < Math.ceil((r.y + r.h) / S); y++) for (let x = Math.floor(r.x / S); x < Math.ceil((r.x + r.w) / S); x++) if (g[y]?.[x] !== undefined) g[y][x] = ch; };
for (const r of m.roads) fill(r, r.kind === "service" ? "=" : r.kind === "ring" ? "#" : r.kind === "street" ? ":" : "+");
for (const a of (m.alleys ?? []).filter((a) => !a.vehicle)) fill(a, "-");
for (const l of m.lots ?? []) fill(l, "p");
for (const s of m.solids) fill(s, s.kind === "precinct" ? "P" : "b");
const letter = { convenience_store: "s", jewellery_store: "J", petrol_station: "G", residential: "h", terrace: "t", townhouse: "T", liquor_store: "l", pharmacy: "r", diner: "d", clothing_shop: "c", electronics: "e", bank: "B", warehouse: "W", workshop: "w" };
for (const e of m.establishments) fill({ x: e.x, y: e.y, w: T[e.template].w, h: T[e.template].h }, letter[e.template] ?? "?");
console.log(g.map((r) => r.join("")).join("\n"));
const by = {}; for (const e of m.establishments) by[e.template] = (by[e.template] ?? 0) + 1; console.log(JSON.stringify(by), "solids", m.solids.length, "alleys v/p", (m.alleys ?? []).filter(a=>a.vehicle).length, (m.alleys ?? []).filter(a=>!a.vehicle).length);
