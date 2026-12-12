// District kinds: what a part of the city is like, as numbers the map builder and
// the simulation read. Placement (what goes where) and density (how many people,
// cars and police) both come from here, so a district feels different because the
// existing systems have more or fewer witnesses, cars and officers to work with.
//
//   rowDepth      building depth range along a street frontage
//   northDepth    depth of the north row beside a vehicle lane
//   lane          chance a block's rear lane is a vehicle service road (else a 40px pedestrian alley)
//   laneWidth     width of that service road
//   gap           the alley between neighbouring buildings is always at least 2 grid units (MIN_GAP);
//                 `chance` is how often it is the wider `width` instead
//   south, north  what can front a street on that side: { template: weight }
//   solid         plain buildings: widths, materials, roof signs, how often they are set back
//   est           chance a spot is an enterable building
//   open          chance a spot is left as open ground (yard, parking, vacant lot)
//   pedestriansPerMpx / carsPerKm   walkers on the pavements and parked cars along the kerbs
//   patrol        weight when foot patrols are allocated to beats
//   lampSpacing   streetlight spacing along roads
export const districtKinds = {
  downtown: {
    name: "DOWNTOWN",
    rowDepth: [260, 380],
    northDepth: 280, // north row beside a vehicle lane (n-front shops are 280 deep); the south row takes the rest
    lane: 0.7,
    laneWidth: 80,
    gap: { chance: 0.25, width: 60 },
    south: { convenience_store: 3, liquor_store: 1.5, pharmacy: 2, diner: 2.5, clothing_shop: 2 },
    north: { jewellery_store: 1, electronics: 2.5, bank: 1.3 },
    solid: { width: [200, 480], materials: ["brick", "slate", "concrete"], signs: ["OFFICES", "APARTMENTS", "CITY HALL ANNEX"], setback: 0.1, minWidth: 200 },
    est: 0.9, // chance a spot is an enterable building rather than a plain one
    open: 0.04,
    pedestriansPerMpx: 3.2,
    carsPerKm: 1.4,
    patrol: 3,
    lampSpacing: 280,
  },
  mixed: {
    name: "MIXED USE",
    rowDepth: [260, 340],
    northDepth: 260,
    lane: 0.5,
    laneWidth: 80,
    gap: { chance: 0.5, width: 60 },
    south: { convenience_store: 1.5, liquor_store: 1, pharmacy: 1, diner: 1, clothing_shop: 0.6, petrol_station: 1, workshop: 1.2, terrace: 2, townhouse: 1.5 },
    north: { electronics: 1, jewellery_store: 0.5 },
    solid: { width: [200, 440], materials: ["brick", "concrete", "dark"], signs: ["APARTMENTS", "STUDIOS"], setback: 0.2, minWidth: 200 },
    est: 0.5,
    open: 0.12,
    pedestriansPerMpx: 1.6,
    carsPerKm: 1.8,
    patrol: 1.5,
    lampSpacing: 340,
  },
  residential: {
    name: "RESIDENTIAL",
    rowDepth: [260, 340],
    northDepth: 240,
    lane: 0.2,
    laneWidth: 80,
    gap: { chance: 0.9, width: 60 },
    south: { residential: 5, terrace: 4, townhouse: 3, convenience_store: 0.35 },
    north: {},
    solid: { width: [240, 360], materials: ["brick", "slate", "dark"], signs: [], setback: 0.4, minWidth: 240 },
    est: 0.75,
    open: 0.14,
    pedestriansPerMpx: 0.7,
    carsPerKm: 3.2,
    patrol: 0.7,
    lampSpacing: 400,
  },
  industrial: {
    name: "INDUSTRIAL",
    rowDepth: [320, 440],
    northDepth: 280,
    lane: 1,
    laneWidth: 100,
    gap: { chance: 0.7, width: 60 },
    south: { warehouse: 5, workshop: 2.5 },
    north: {},
    solid: { width: [400, 760], materials: ["concrete", "dark", "slate"], signs: ["STORAGE", "FREIGHT", "FABRICATION"], setback: 0.3, minWidth: 400 },
    est: 0.6,
    open: 0.18,
    pedestriansPerMpx: 0.3,
    carsPerKm: 1.2,
    patrol: 0.5,
    lampSpacing: 480,
  },
};
