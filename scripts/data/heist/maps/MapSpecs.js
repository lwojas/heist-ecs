// Map specs. A map is a size, a road pattern and some content rules; MapBuilder
// does the rest. To resize a map change `size` (or MAP_SCALE); to change its streets
// change `roads.pattern` (see roadPatterns in RoadKit.js); to add a map add an entry.
const BASE_SIZE = { width: 2400, height: 1800 }; // the original prototype block

// Everything scales from one number: 2 = twice as wide and twice as tall
export const MAP_SCALE = 2;
export const scaled = (k) => ({ width: BASE_SIZE.width * k, height: BASE_SIZE.height * k });

const required = [
  { id: "corner_store", template: "convenience_store" },
  { id: "petrol", template: "petrol_station" },
  { id: "jewellers", template: "jewellery_store" },
];
const pool = () => [
  { template: "residential", weight: 6 },
  { template: "convenience_store", weight: 1 },
  { template: "petrol_station", weight: 0.5 },
  { template: "jewellery_store", weight: 0.4 },
];
// Police presence: 2 patrol cars and 4 officers on foot, with 6 more cars at the station (8 in all, the most the force fields)
const police = () => ({ baseline: { patrolCars: 2, footPatrols: 4, stationOfficers: 0 }, stationCars: 6 });

// The designed city. Coordinates are in cells (CELL px each); change MAP_SCALE (or CELL) to resize the map.
// The three tiers: ring road (automatic), arterials (120px, long straight routes with choices at every
// junction), local streets (100px). Back lanes are decided per block from the district.
const CELL = 100 * MAP_SCALE;
const designedDowntown = {
  designed: true,
  id: "downtown",
  seed: 11,
  cell: CELL,
  cols: 24,
  rows: 18,
  start: [12, 9],
  roads: [
    // arterials
    { axis: "v", at: 6.5, kind: "arterial", name: "4TH ST" },
    { axis: "v", at: 12, kind: "arterial", name: "DUNMORE ST" },
    { axis: "v", at: 17, kind: "arterial", name: "KESTREL RD", to: "@SOUTH AVE" },
    { axis: "h", at: 3.6, kind: "arterial", name: "NORTH AVE", to: "@KESTREL RD" },
    { axis: "h", at: 9, kind: "arterial", name: "MERCER AVE" },
    { axis: "h", at: 14.4, kind: "arterial", name: "SOUTH AVE", from: "@4TH ST" },
    // residential streets
    { axis: "v", at: 3.4, kind: "street", name: "OAK ST", to: "@MERCER AVE" },
    { axis: "v", at: 4.1, kind: "street", name: "LINDEN ST", from: "@MERCER AVE" },
    { axis: "h", at: 11.7, kind: "street", name: "ELM ST", to: "@4TH ST" },
    { axis: "h", at: 15.3, kind: "street", name: "BIRCH ST", to: "@4TH ST" },
    // industrial streets, one ending in a loading court on purpose
    { axis: "h", at: 5.6, kind: "street", name: "FOUNDRY RD", from: "@KESTREL RD" },
    { axis: "v", at: 21, kind: "street", name: "LOADING COURT", from: "@MERCER AVE", to: 12.2, deadEnd: "hi" },
  ],
  districts: [
    { id: "downtown", kind: "downtown", rect: [6.5, 3.6, 17, 14.4] },
    { id: "industrial", kind: "industrial", rect: [17, 0, 24, 18] },
    { id: "mixed", kind: "mixed", rect: [4.4, 0, 17, 18] },
    { id: "residential", kind: "residential" },
  ],
  mustHave: [
    { id: "corner_store", template: "convenience_store", district: "downtown" },
    { id: "jewellers", template: "jewellery_store", district: "downtown" },
    { id: "petrol", template: "petrol_station", district: "mixed" },
  ],
  station: { at: [14.5, 12] },
  police: police(),
};

export const mapSpecs = {
  downtown: designedDowntown,
  // An even grid
  uptown: { id: "uptown", seed: 23, size: scaled(MAP_SCALE), roads: { pattern: "grid", ring: true }, required, pool: pool(), station: { at: [0.5, 0.5] }, police: police() },
  // A main street with side streets off it
  docks: { id: "docks", seed: 37, size: scaled(MAP_SCALE), roads: { pattern: "spine", ring: true }, required, pool: pool(), station: { at: [0.75, 0.4] }, police: police() },
};
