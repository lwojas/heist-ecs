// Equipment is found in the world. Each searchable names a table here.
export const lootTables = {
  dumpster: [
    { weight: 28, item: { kind: "ammo", weaponId: "pistol", amount: 7 } },
    { weight: 18, item: { kind: "medkit", amount: 35 } },
    { weight: 14, item: { kind: "cash", amount: 40 } },
    { weight: 40, item: null },
  ],
  crate: [
    { weight: 22, item: { kind: "silencer" } },
    { weight: 20, item: { kind: "ammo", weaponId: "pistol", amount: 14 } },
    { weight: 18, item: { kind: "armor", amount: 40 } },
    { weight: 12, item: { kind: "weapon", weaponId: "shotgun", ammo: 5 } },
    { weight: 12, item: { kind: "weapon", weaponId: "smg", ammo: 25 } },
    { weight: 16, item: { kind: "medkit", amount: 35 } },
  ],
  drawer: [
    { weight: 60, item: { kind: "cash", amount: 120 } },
    { weight: 20, item: { kind: "ammo", weaponId: "pistol", amount: 7 } },
    { weight: 20, item: null },
  ],
};
