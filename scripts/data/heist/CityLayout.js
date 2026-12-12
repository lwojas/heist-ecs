// The prototype city block. Positions are in world pixels (nav grid = 20px).
// Establishments reference templates, so a new location is one line here.
export const cityLayout = {
  width: 2400,
  height: 1800,
  playerStart: { x: 860, y: 880 },

  roads: [
    { x: 0, y: 820, w: 2400, h: 120, name: "MERCER AVE", axis: "h" },
    { x: 800, y: 0, w: 120, h: 1800, name: "4TH ST", axis: "v" },
    { x: 1640, y: 0, w: 120, h: 1800, name: "DUNMORE ST", axis: "v" },
  ],

  // Solid buildings you cannot enter (draw + collide + block sight)
  solids: [
    { x: 20, y: 20, w: 700, h: 200, kind: "building" },
    { x: 20, y: 440, w: 100, h: 320, kind: "building" },
    { x: 640, y: 440, w: 100, h: 320, kind: "building" },
    { x: 960, y: 20, w: 640, h: 240, kind: "building" },
    { x: 20, y: 1000, w: 140, h: 480, kind: "building" },
    { x: 660, y: 1040, w: 100, h: 280, kind: "building" },
    { x: 20, y: 1380, w: 740, h: 380, kind: "building" },
    { x: 960, y: 1360, w: 640, h: 400, kind: "building" },
    { x: 1800, y: 1000, w: 520, h: 320, kind: "precinct" },
    { x: 1800, y: 20, w: 560, h: 700, kind: "building" },
    { x: 1800, y: 1380, w: 560, h: 380, kind: "building" },
  ],

  establishments: [
    { id: "corner_store", template: "convenience_store", x: 160, y: 460 },
    { id: "petrol", template: "petrol_station", x: 1000, y: 480 },
    { id: "house_ne", template: "residential", x: 1340, y: 460, number: "14" },
    { id: "jewellers", template: "jewellery_store", x: 200, y: 1040 },
    { id: "house_se1", template: "residential", x: 1000, y: 1040, number: "20" },
    { id: "house_se2", template: "residential", x: 1340, y: 1040, number: "22" },
  ],

  lamps: [
    { x: 240, y: 800 }, { x: 540, y: 800 }, { x: 1020, y: 800 }, { x: 1300, y: 800 },
    { x: 1560, y: 800 }, { x: 240, y: 960 }, { x: 600, y: 960 }, { x: 1020, y: 960 },
    { x: 1400, y: 960 }, { x: 780, y: 520 }, { x: 780, y: 1120 }, { x: 940, y: 400 },
    { x: 1620, y: 1120 }, { x: 1900, y: 800 }, { x: 460, y: 330 },
  ],

  // Cars on roads sit against the kerb (road edge +/- 22px), leaving the centre lane clear
  vehicles: [
    { model: "sedan", x: 260, y: 842, angle: 0, color: 0, locked: false },
    { model: "muscle", x: 520, y: 918, angle: Math.PI, color: 1, locked: true },
    { model: "sports", x: 1200, y: 842, angle: 0, color: 2, locked: false },
    { model: "van", x: 340, y: 330, angle: Math.PI / 2, color: 3, locked: true },
    { model: "sedan", x: 440, y: 330, angle: Math.PI / 2, color: 0, locked: false },
    { model: "muscle", x: 825, y: 640, angle: Math.PI / 2, color: 3, locked: false },
    { model: "sports", x: 1490, y: 918, angle: Math.PI, color: 1, locked: false },
  ],

  searchables: [
    { table: "dumpster", name: "DUMPSTER", x: 580, y: 420, kind: "dumpster" },
    { table: "crate", name: "CRATE", x: 700, y: 300, kind: "crate" },
    { table: "crate", name: "CRATE", x: 1300, y: 760, kind: "crate" },
    { table: "dumpster", name: "DUMPSTER", x: 180, y: 1000, kind: "dumpster" },
  ],

  // Places to secure cash. Deposited money survives death and arrest.
  deposits: [
    { name: "STASH LOCKER", x: 760, y: 780 },
    { name: "STASH LOCKER", x: 1780, y: 780 },
  ],

  pedestrians: [
    { route: [{ x: 300, y: 790 }, { x: 620, y: 790 }] },
    { route: [{ x: 1060, y: 790 }, { x: 1560, y: 790 }] },
    { route: [{ x: 300, y: 985 }, { x: 580, y: 985 }] },
  ],

  // Surface car parks painted into the ground (behind the corner store)
  lots: [{ x: 160, y: 260, w: 560, h: 180 }],

  police: {
    garage: { x: 1900, y: 880 },
    heading: Math.PI,
  },
};
