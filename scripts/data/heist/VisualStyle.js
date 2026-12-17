// The visual baseline. Every procedural sprite and building is painted from
// these tokens so new art stays consistent with the old. Rules of the style:
//   1. Ink outline on every object (style.outline), never a bare fill.
//   2. Three tones per surface: lit edge, base, shade. Light comes from the
//      top-left (style.light); lit edges face it, drop shadows fall away from it.
//   3. Things that move or rotate (people, cars) are shaded symmetrically or
//      relative to themselves, because a baked light direction would spin with
//      the sprite. Static things (buildings, props) use the real light.
//   4. Tall things show their south face (style.facade): a trapezoid, wide at the
//      roof and narrower at the ground. Interior north walls use the same shape.
//   5. Muted, dark, desaturated world; colour is reserved for light sources
//      (amber street lamps, cold interior white, police red/blue) and signs.
export const palette = {
  ink: "#05070a",
  asphalt: "#14171d",
  asphaltLight: "#1b1f26",
  pavement: "#262b32",
  pavementLine: "#1d2127",
  roof: "#2b3038",
  roofEdge: "#0c0e12",
  amber: "#f2a33a",
  wall: "#07080b",
  glassDark: "#0d1118",
};

export const style = {
  outline: 1.4,
  // Direction the light travels from (unit-ish). Highlights go on the opposite edge from shadows.
  light: { x: -0.6, y: -0.8 },
  // How much darker everything lit only by ambient light is. Applied to surfaces
  // and sprites as they are painted; lights (lamp pools, windows, beams) are
  // added afterwards at full strength, so lower ambient makes lighting stand out.
  ambientDim: 0.25,
  // Soft contact shadow under things standing on the ground
  shadow: { dx: 2, dy: 3, alpha: 0.38 },
  // Lit-edge / shade strengths used by shade(): -1 black .. +1 white
  tone: { lit: 0.16, shade: -0.28, deep: -0.45 },
  // Height of the south face drawn under every building, and how far each side
  // leans in at the ground (the face is a trapezoid, wide at the roof). The
  // interior north wall uses the same numbers. Taller faces keep the same
  // angle (inset scales with height). Navigation blocks the first `block` px of
  // an outer south wall; the rest is visual depth only.
  //   height/block  enterable buildings (a shop front)
  //   tall          buildings with no interior, whose walls are taller
  facade: { height: 32, inset: 5, block: 20, tall: { height: 44, block: 40 } },
};

// Clothing per role. `legs` are trousers, `shoe` the footwear, `hat` an optional
// cap (police / guard) and `accent` a tie, apron strap or vest panel.
export const roleColors = {
  player: { body: "#2a313d", trim: "#3f4b5e", legs: "#1a2029", shoe: "#0e1014", skin: "#d2a984", hair: "#17120e" },
  clerk: { body: "#4f6a58", trim: "#7a9a82", legs: "#2b2f36", shoe: "#14161a", skin: "#d8b08a", hair: "#2a2118", accent: "#d9d4c4" },
  customer: { body: "#7a5a3a", trim: "#a07e56", legs: "#2c3446", shoe: "#16181c", skin: "#c99a74", hair: "#1c1612" },
  guard: { body: "#20315c", trim: "#3d5694", legs: "#161d33", shoe: "#0c0e14", skin: "#d2a984", hair: "#101216", hat: "#1b2a52", accent: "#c9ced8" },
  police: { body: "#1b2a4f", trim: "#6fa0ff", legs: "#141d38", shoe: "#0a0c12", skin: "#d8b08a", hair: "#15171c", hat: "#16213f", accent: "#e4e8f0" },
  dealer: { body: "#2b2420", trim: "#5a4636", legs: "#15171c", shoe: "#0a0a0c", skin: "#c99a74", hair: "#141010", hat: "#1c1714", accent: "#b8892f" },
  resident: { body: "#6a4a5e", trim: "#946a84", legs: "#34303c", shoe: "#16151a", skin: "#c99a74", hair: "#3a2a20", long: true },
};

// Walk cycle: pixels travelled per animation frame, and the frame order
// (0 = both feet together, 1 = left foot forward, 2 = right foot forward)
export const walk = { stride: 9, cycle: [1, 0, 2, 0] };

// Lights on a car the player is driving. Offsets are from the car's centre along
// and across its heading; `reach` is the length of each beam on the ground.
export const headlights = {
  forward: 29,
  side: 9,
  reach: 210,
  toeOut: 0.05, // each beam angles slightly outwards
  alpha: 0.45,
  tailAlpha: 0.3,
  tailBrakeAlpha: 0.65,
  tailScale: 0.22,
};

// Blood when someone is shot. Deliberately restrained: a spray of small droplets in the
// direction of the shot, a brief red flinch on the person, a stain that stays on the floor,
// and a pool under whoever dies. No gibs.
export const bloodFx = {
  // Droplets per hit by body region (scaled a little by damage), speed in px/s, life in ms
  hit: {
    head: { count: 16, speed: [80, 200], spread: 0.6, life: [380, 620] },
    torso: { count: 10, speed: [60, 160], spread: 0.55, life: [320, 540] },
    legs: { count: 6, speed: [40, 120], spread: 0.7, life: [260, 440] },
    hands: { count: 5, speed: [40, 110], spread: 0.7, life: [240, 400] },
  },
  kill: { count: 12, speed: [30, 130], spread: Math.PI, life: [420, 760] }, // the extra burst when they drop
  dropScale: [1.1, 0.25], // droplet size at birth and death
  drag: 240, // droplets slow quickly: this is spray, not shrapnel
  maxEmitters: 20, // at most this many sprays alive at once
  flash: { tint: 0xff6a6a, seconds: 0.14 }, // the person flinches red
  colors: [0x8a1515, 0x6e1010, 0xa01c1c],
  stain: { radius: [3, 6], alpha: 0.5, max: 70 }, // marks left on the floor by hits
  pool: { radius: [16, 24], growSeconds: 1.6, alpha: 0.6 }, // under a body
  maxStains: 90, // oldest are forgotten beyond this
};

// Explosions, fire and the damage a blast leaves. Fireball and flame frames are painted procedurally
// (blastArt.js): outlined lobes in three or four tones, lit from the top-left like everything else.
// Damage on buildings is painted by damageArt.js from the same palette.
export const blastFx = {
  frames: 9, // fireball animation
  frameSize: 320,
  fps: 13,
  fire: { rim: "#a82d18", base: "#e8742a", hot: "#ffc247", core: "#fff1b8" },
  smoke: { lit: "#575c66", base: "#3b3f47", shade: "#22252b" },
  flame: { frames: 4, fps: 6.75, outer: "#c2381c", mid: "#f08a2a", inner: "#ffd25a" },
  flash: { color: 0xffe9b8, seconds: 0.4 }, // white-out when it goes off
  glow: { seconds: 1.6 }, // the warm light left behind
  ring: { color: 0xffe2b0, seconds: 0.5, alpha: 0.55, width: 4 }, // the shockwave, out to the blast radius
  shake: { intensity: 0.013, ms: 450, reach: 1.7 }, // camera shake; reach is in blast radii
  debris: { count: 28, speed: [180, 560], life: [520, 1150], drag: 260 },
  embers: { count: 22, speed: [60, 300], life: [600, 1500] },
  scorch: { radius: 62, alpha: 0.5, rays: 13, grow: 0.35 }, // the mark on the ground
  // Pockets of fire left on the ground: how many, how far from the centre (fraction of the radius),
  // how long each burns, and how far apart they are
  fires: { count: [8, 12], reach: [0.14, 0.72], seconds: [14, 26], spacing: 46, max: 40 },
  roofFires: { minSeverity: 0.55, seconds: [18, 34] }, // flames in the holes a bad hit leaves in a roof
  smoke_puff: { every: 0.5, rise: 34, seconds: 1.5, max: 36 },
  recoverFade: 0.9, // damage fades out over this long when a building reopens
  bomb: { led: "#ff3b30", pulse: 1.5, pulseTrigger: 0.55 }, // the planted bomb's light; faster in trigger mode
};

export const carColors = ["#59626f", "#7a2c2c", "#2c4c7c", "#355a40"];

// The "z z z" over someone out cold: a slow emitter of upright letters drifting up and sideways, fading as they go
export const sleepFx = {
  offset: { x: 8, y: -12 }, // from the sleeper, in world px (screen space: it does not turn with the body)
  max: 6,
  life: 1900, // ms
  every: 650, // ms between letters
  rise: [-26, -16], // px/s vertical (negative is up)
  drift: [6, 14], // px/s sideways
  scale: [0.7, 1.3],
};
