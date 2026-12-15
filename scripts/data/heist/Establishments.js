// Establishment templates. Everything a robbery needs is described here as
// data: walls, doors, furniture, staff, cash, valuables, alarms, CCTV and
// searchable containers. Coordinates are relative to the template origin and
// aligned to the 20px nav grid. `facade` styles the south face of the building
// (sign, awning, materials); see utils/heist/facadeArt.js. Adding a new
// establishment type means adding an entry here and placing it in
// CityLayout.js; no system code changes.
// A template may also have a `transformer: { x, y, w, h }`: its power supply, a box outside the building (a
// footprint on the 20px grid, `y` negative to sit north of the front wall, one clear row left between it and
// the wall). It is wired to the building's lights and switches them with the E interaction.
export const WALL = 20;

// What a building takes up beyond its walls. A building's drawn south wall is 32px tall, and a
// building with `extras` (petrol pumps) also has a paved forecourt that reaches 140px south of it
// and 40px out to each side. Map builders keep all of it off the sidewalks.
export const FORECOURT = { depth: 140, side: 40 };
// `north` is a back garden behind the building, which map builders reserve so nothing is built in it.
export const apronOf = (tpl) => ({
  ...(tpl.extras?.length ? { south: FORECOURT.depth, side: FORECOURT.side } : { south: 32, side: 0 }),
  north: tpl.yard?.depth ?? 0,
});

// A house's yard: the rectangle behind it (fence included, 20px, the nav grid's cell) and where its gate
// is, centred on the back door so leaving by the back door leads out through the gate.
export function yardOf(inst, tpl) {
  if (!tpl.yard) return null;
  const back = tpl.doors.find((d) => d.side === "n");
  const gateX = inst.x + (back?.at ?? tpl.w / 2);
  return {
    rect: { x: inst.x, y: inst.y - tpl.yard.depth, w: tpl.w, h: tpl.yard.depth },
    gate: { x: gateX, w: tpl.yard.gate },
  };
}

export const establishmentTemplates = {
  convenience_store: {
    kind: "shop",
    name: "CONVENIENCE STORE",
    w: 440,
    h: 300,
    palette: "shop",
    facade: {
      style: "shop",
      material: "brick",
      sign: "CORNER MART",
      signColor: "#8ff0b0",
      awning: "#2d6b4a",
      light: "#bfe6ff",
      goods: ["#c94a3a", "#d9b24a", "#4a8cc9", "#58a868", "#a8a8b0"],
    },
    doors: [
      { side: "s", at: 220, width: 60, label: "FRONT" },
      { side: "n", at: 60, width: 40, label: "ALLEY" },
    ],
    props: [
      { kind: "counter", x: 120, y: 60, w: 160, h: 20 },
      { kind: "shelf", x: 140, y: 140, w: 20, h: 100 },
      { kind: "shelf", x: 260, y: 140, w: 20, h: 100 },
      { kind: "shelf", x: 20, y: 120, w: 20, h: 120 },
      { kind: "fridge", x: 360, y: 40, w: 60, h: 20 },
    ],
    loot: [{ kind: "cash", name: "TILL", at: { x: 200, y: 70 }, amount: [300, 700], takeTime: 1.6, guard: "staff" }],
    alarms: [{ at: { x: 160, y: 50 }, silent: true }],
    cctv: [{ at: { x: 410, y: 36 }, angle: 2.6 }],
    npcs: [
      { role: "clerk", at: { x: 200, y: 50 }, facing: 1.57 },
      { role: "customer", at: { x: 210, y: 190 }, route: [{ x: 210, y: 190 }, { x: 210, y: 120 }] },
      { role: "customer", at: { x: 330, y: 230 } },
    ],
    searchables: [],
  },

  petrol_station: {
    kind: "petrol",
    name: "PETROL STATION",
    w: 260,
    h: 180,
    palette: "shop",
    facade: {
      style: "shop",
      material: "concrete",
      sign: "MERCER GAS",
      signColor: "#ffa24a",
      awning: "#a63a2c",
      light: "#ffe2b0",
      goods: ["#d9b24a", "#c94a3a", "#8a8f99"],
    },
    doors: [
      { side: "s", at: 100, width: 60, label: "FORECOURT" },
      { side: "e", at: 100, width: 40, label: "SIDE" },
    ],
    props: [
      { kind: "counter", x: 60, y: 60, w: 120, h: 20 },
      { kind: "shelf", x: 200, y: 100, w: 20, h: 60 },
      { kind: "shelf", x: 40, y: 120, w: 20, h: 40 },
    ],
    extras: [
      { kind: "pump", x: 60, y: 240, w: 20, h: 40 },
      { kind: "pump", x: 140, y: 240, w: 20, h: 40 },
      { kind: "pump", x: 220, y: 240, w: 20, h: 40 },
    ],
    loot: [{ kind: "cash", name: "TILL", at: { x: 120, y: 70 }, amount: [500, 1000], takeTime: 1.6, guard: "staff" }],
    alarms: [{ at: { x: 80, y: 50 }, silent: true }],
    cctv: [{ at: { x: 230, y: 36 }, angle: 2.4 }],
    npcs: [
      { role: "attendant", at: { x: 120, y: 50 }, facing: 1.57 },
      { role: "customer", at: { x: 140, y: 130 } },
      { role: "customer", at: { x: 100, y: 224 } },
    ],
    searchables: [],
  },

  jewellery_store: {
    kind: "jewellery",
    name: "JEWELLERY STORE",
    w: 420,
    h: 280,
    palette: "luxe",
    facade: {
      style: "shop",
      material: "slate",
      sign: "CARAT & CO",
      signColor: "#ffe3a3",
      awning: "#4a3358",
      light: "#ffe0b0",
      goods: ["#ffffff", "#9fd8ff", "#ffd777"],
    },
    doors: [
      { side: "n", at: 210, width: 60, label: "FRONT" },
      { side: "s", at: 340, width: 40, label: "SERVICE" },
    ],
    props: [
      { kind: "counter", x: 140, y: 60, w: 140, h: 20 },
      { kind: "case", x: 60, y: 120, w: 100, h: 20 },
      { kind: "case", x: 260, y: 120, w: 100, h: 20 },
      { kind: "case", x: 160, y: 180, w: 100, h: 20 },
    ],
    transformer: { x: 320, y: -40, w: 40, h: 20 },
    loot: [
      { kind: "cash", name: "TILL", at: { x: 210, y: 70 }, amount: [400, 900], takeTime: 1.6, guard: "staff" },
      { kind: "valuable", name: "DIAMOND CASE", at: { x: 110, y: 130 }, amount: [600, 1200], takeTime: 3, noise: 260, guard: "staff" },
      { kind: "valuable", name: "WATCH CASE", at: { x: 310, y: 130 }, amount: [500, 1000], takeTime: 3, noise: 260, guard: "staff" },
      { kind: "valuable", name: "GOLD CASE", at: { x: 210, y: 190 }, amount: [700, 1400], takeTime: 3, noise: 260, guard: "staff" },
    ],
    alarms: [{ at: { x: 170, y: 50 }, silent: true }],
    cctv: [
      { at: { x: 40, y: 36 }, angle: 0.7 },
      { at: { x: 390, y: 36 }, angle: 2.4 },
    ],
    npcs: [
      { role: "clerk", at: { x: 210, y: 50 }, facing: 1.57 },
      { role: "guard", at: { x: 340, y: 220 }, route: [{ x: 340, y: 220 }, { x: 100, y: 230 }, { x: 340, y: 150 }] },
      { role: "customer", at: { x: 240, y: 150 } },
    ],
    searchables: [],
  },

  residential: {
    kind: "residential",
    name: "RESIDENTIAL",
    w: 280,
    h: 180,
    palette: "home",
    roof: "pitched",
    // A fenced back garden behind the house. The back door opens into it and the gate lines up with the door.
    yard: { depth: 100, gate: 40 },
    facade: { style: "house", material: "brick" },
    doors: [
      { side: "s", at: 140, width: 40, label: "FRONT" },
      { side: "n", at: 200, width: 40, label: "BACK" },
    ],
    walls: [{ x: 140, y: 20, w: 20, h: 80 }],
    props: [
      { kind: "sofa", x: 40, y: 100, w: 80, h: 20 },
      { kind: "table", x: 180, y: 100, w: 40, h: 40 },
    ],
    loot: [{ kind: "valuable", name: "JEWELLERY BOX", at: { x: 60, y: 50 }, amount: [150, 400], takeTime: 1.5, noise: 0, guard: "none" }],
    alarms: [],
    cctv: [],
    npcs: [{ role: "resident", at: { x: 80, y: 130 } }],
    searchables: [{ table: "drawer", name: "DRAWER", at: { x: 104, y: 50 } }],
  },
};

// Variants (resized and re-branded copies, plus warehouse and workshop) join the base templates
import { buildVariants } from "./EstablishmentVariants.js";
Object.assign(establishmentTemplates, buildVariants(establishmentTemplates));
