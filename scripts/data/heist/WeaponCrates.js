// Test weapon caches, set out relative to the first stash locker on every map. `offset` is from the
// locker (y grows south, so a positive y is just below it). Each crate holds one weapon and is taken once.
export const weaponCrates = [
  { weaponId: "knife", offset: { x: -40, y: 50 } },
  { weaponId: "smg", offset: { x: 0, y: 50 } },
  { weaponId: "shotgun", offset: { x: 40, y: 50 } },
  { weaponId: "remote_bomb", ammo: 3, offset: { x: 0, y: 78 } },
  { weaponId: "smoke_bomb", ammo: 3, offset: { x: 40, y: 78 } },
];
