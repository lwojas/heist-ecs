// More building types without more bespoke assets: each is an existing template
// resized and re-branded (name, sign, colours, goods, loot), or a small new
// template where nothing close exists (warehouse, workshop). Placement logic reads
// `front` (which wall faces the street) so shops land where their door means something.
const WALL = 20; // same as Establishments.WALL (not imported: that file imports this one)
const snap20 = (v) => Math.round(v / 20) * 20;

// Resizes a template: props, staff, loot, alarms and cameras that would fall outside the new
// walls are pulled back inside, and the doors on the long walls move to the middle.
function resize(tpl, w, h = tpl.h) {
  const out = structuredClone(tpl);
  if (out.transformer) out.transformer.x = Math.max(WALL, Math.min(out.transformer.x, w - WALL - out.transformer.w));
  out.w = w;
  out.h = h;
  const clampX = (x, width = 0) => Math.max(WALL, Math.min(x, w - WALL - width));
  const clampY = (y, height = 0) => Math.max(WALL, Math.min(y, h - WALL - height));
  for (const p of [...(out.props ?? []), ...(out.extras ?? [])]) {
    p.x = clampX(p.x, p.w);
    p.y = clampY(p.y, p.h);
  }
  for (const list of [out.loot, out.alarms, out.cctv, out.npcs, out.searchables]) {
    for (const o of list ?? []) {
      // a camera pulled back to the wall line would sit inside the side wall, where it can see nothing
      o.at.x = clampX(o.at.x, list === out.cctv ? WALL : 0);
      o.at.y = clampY(o.at.y);
      for (const r of o.route ?? []) {
        r.x = clampX(r.x);
        r.y = clampY(r.y);
      }
    }
  }
  for (const d of out.doors) if (d.side === "s" || d.side === "n") d.at = d.label === "FRONT" ? snap20(w / 2) : Math.min(d.at, w - 60);
  out.walls = (out.walls ?? []).filter((wall) => wall.x + wall.w < w - WALL);
  return out;
}

// A re-branded copy: new name, facade overrides and loot tweaks
function brand(tpl, { kind, name, facade, loot, npcs, transformer }) {
  const out = structuredClone(tpl);
  if (transformer === null) delete out.transformer; // only Carat & Co's template has a power box by default
  out.kind = kind ?? out.kind;
  out.name = name;
  out.facade = { ...out.facade, ...facade };
  if (loot) out.loot = loot;
  if (npcs) out.npcs = npcs;
  return out;
}

export function buildVariants(base) {
  const store = base.convenience_store;
  const jeweller = base.jewellery_store;
  const house = base.residential;
  const till = (at, amount) => ({ kind: "cash", name: "TILL", at, amount, takeTime: 1.6, guard: "staff" });

  const variants = {
    liquor_store: brand(resize(store, 360), {
      kind: "shop",
      name: "LIQUOR STORE",
      facade: { material: "dark", sign: "OFF LICENCE", signColor: "#ffb070", awning: "#7a2d2d", light: "#ffd9a8", goods: ["#6b2a2a", "#2a4a6b", "#c9a24a", "#3a6b3a"] },
      loot: [till({ x: 180, y: 70 }, [400, 900])],
    }),
    pharmacy: brand(resize(store, 400), {
      kind: "shop",
      name: "PHARMACY",
      facade: { material: "concrete", sign: "PHARMACY", signColor: "#8fe6ff", awning: "#2d5f6b", light: "#e8fbff", goods: ["#ffffff", "#9fd8c0", "#d8e8f0", "#f0b0b0"] },
      loot: [till({ x: 200, y: 70 }, [200, 500]), { kind: "valuable", name: "DRUG CABINET", at: { x: 340, y: 60 }, amount: [300, 700], takeTime: 3, noise: 0, guard: "staff" }],
    }),
    diner: brand(resize(store, 480), {
      kind: "shop",
      name: "DINER",
      facade: { material: "brick", sign: "BLUE MOON DINER", signColor: "#ffd27a", awning: "#8a3a2d", light: "#ffe2b0", goods: ["#d9b24a", "#c94a3a", "#e8d8b0"] },
      loot: [till({ x: 240, y: 70 }, [250, 600])],
      npcs: [
        { role: "clerk", at: { x: 240, y: 50 }, facing: 1.57 },
        { role: "customer", at: { x: 120, y: 190 } },
        { role: "customer", at: { x: 340, y: 210 } },
        { role: "customer", at: { x: 400, y: 150 } },
      ],
    }),
    clothing_shop: brand(resize(store, 380), {
      kind: "shop",
      name: "CLOTHING SHOP",
      facade: { material: "slate", sign: "THREADS", signColor: "#f2a6d8", awning: "#5a2d5a", light: "#fff0f8", goods: ["#c94a8a", "#4a8cc9", "#e8d8b0", "#58a868"] },
      loot: [till({ x: 190, y: 70 }, [300, 700])],
    }),
    electronics: brand(resize(jeweller, 380), {
      kind: "jewellery",
      name: "ELECTRONICS",
      transformer: null,
      facade: { material: "concrete", sign: "VOLT ELECTRONICS", signColor: "#9fd8ff", awning: "#2d3a6b", light: "#d8f0ff", goods: ["#4a8cc9", "#9fd8ff", "#2a2f3a"] },
      loot: [
        till({ x: 190, y: 70 }, [300, 700]),
        { kind: "valuable", name: "LAPTOP RACK", at: { x: 100, y: 130 }, amount: [400, 900], takeTime: 3, noise: 200, guard: "staff" },
        { kind: "valuable", name: "CAMERA CASE", at: { x: 280, y: 130 }, amount: [400, 800], takeTime: 3, noise: 200, guard: "staff" },
      ],
      npcs: [{ role: "clerk", at: { x: 190, y: 50 }, facing: 1.57 }, { role: "customer", at: { x: 220, y: 150 } }],
    }),
    bank: brand(resize(jeweller, 500), {
      kind: "bank",
      name: "BANK",
      transformer: null,
      facade: { material: "concrete", sign: "CITY SAVINGS", signColor: "#d8e0ea", awning: "#2d4a3a", light: "#e8f0ff", goods: ["#d8e0ea"] },
      loot: [
        till({ x: 200, y: 70 }, [700, 1200]),
        till({ x: 300, y: 70 }, [700, 1200]),
        { kind: "valuable", name: "VAULT BOX", at: { x: 420, y: 200 }, amount: [1500, 2600], takeTime: 5, noise: 300, guard: "staff" },
      ],
      npcs: [
        { role: "clerk", at: { x: 250, y: 50 }, facing: 1.57 },
        { role: "guard", at: { x: 100, y: 200 }, route: [{ x: 100, y: 200 }, { x: 400, y: 220 }] },
        { role: "guard", at: { x: 420, y: 150 } },
        { role: "customer", at: { x: 250, y: 160 } },
      ],
    }),
    terrace: brand(resize(house, 240), { kind: "residential", name: "TERRACED HOUSE", facade: { material: "slate" } }),
    townhouse: brand(resize(house, 320, 200), { kind: "residential", name: "TOWNHOUSE", facade: { material: "concrete" } }),

    // Industrial: loading doors on the street side, a staff door at the back
    warehouse: {
      kind: "warehouse",
      name: "WAREHOUSE",
      w: 640,
      h: 360,
      palette: "shop",
      facade: { style: "industrial", material: "concrete", sign: "FREIGHT DEPOT", signColor: "#e2c26a", light: "#cfd6de" },
      doors: [
        { side: "s", at: 180, width: 100, label: "FRONT" },
        { side: "s", at: 440, width: 100, label: "LOADING" },
        { side: "n", at: 60, width: 40, label: "STAFF" },
        { side: "n", at: 580, width: 60, label: "LOADING BACK" },
      ],
      walls: [{ x: 20, y: 280, w: 120, h: 20 }],
      props: [
        { kind: "shelf", x: 160, y: 80, w: 20, h: 140 },
        { kind: "shelf", x: 260, y: 80, w: 20, h: 140 },
        { kind: "shelf", x: 360, y: 80, w: 20, h: 140 },
        { kind: "shelf", x: 460, y: 80, w: 20, h: 140 },
        { kind: "counter", x: 40, y: 60, w: 80, h: 20 },
      ],
      loot: [
        till({ x: 80, y: 70 }, [400, 900]),
        { kind: "valuable", name: "PALLET", at: { x: 220, y: 240 }, amount: [500, 1100], takeTime: 3, noise: 120, guard: "staff" },
        { kind: "valuable", name: "PALLET", at: { x: 400, y: 240 }, amount: [600, 1200], takeTime: 3, noise: 120, guard: "staff" },
      ],
      alarms: [{ at: { x: 60, y: 50 }, silent: true }],
      cctv: [{ at: { x: 610, y: 36 }, angle: 2.5 }],
      npcs: [
        { role: "clerk", at: { x: 80, y: 50 }, facing: 1.57 },
        { role: "guard", at: { x: 320, y: 280 }, route: [{ x: 320, y: 280 }, { x: 560, y: 200 }, { x: 200, y: 200 }] },
      ],
      searchables: [{ table: "crate", name: "CRATE", at: { x: 560, y: 80 } }],
    },
    workshop: {
      kind: "workshop",
      name: "AUTO WORKSHOP",
      w: 420,
      h: 280,
      palette: "shop",
      facade: { style: "industrial", material: "dark", sign: "KEENE AUTO", signColor: "#ffa24a", light: "#ffe2b0" },
      doors: [
        { side: "s", at: 120, width: 100, label: "FRONT" },
        { side: "s", at: 300, width: 60, label: "BAY" },
        { side: "n", at: 60, width: 40, label: "BACK" },
      ],
      props: [
        { kind: "counter", x: 260, y: 60, w: 100, h: 20 },
        { kind: "shelf", x: 40, y: 120, w: 20, h: 100 },
        { kind: "shelf", x: 360, y: 120, w: 20, h: 100 },
      ],
      loot: [till({ x: 300, y: 70 }, [300, 700]), { kind: "valuable", name: "TOOL CHEST", at: { x: 60, y: 200 }, amount: [200, 500], takeTime: 2, noise: 60, guard: "none" }],
      alarms: [],
      cctv: [{ at: { x: 390, y: 36 }, angle: 2.4 }],
      npcs: [{ role: "attendant", at: { x: 300, y: 50 }, facing: 1.57 }, { role: "customer", at: { x: 150, y: 190 } }],
      searchables: [{ table: "crate", name: "CRATE", at: { x: 340, y: 200 } }],
    },
  };
  // Which wall faces the street: the first door
  for (const t of [...Object.values(base), ...Object.values(variants)]) t.front = t.front ?? t.doors[0].side;
  return variants;
}
