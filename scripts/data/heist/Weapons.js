// Weapon definitions. Anything that can hold a weapon (player, guard, police)
// shares these through WeaponHolderComponent.weaponId.
export const weapons = {
  pistol: {
    name: "PISTOL",
    damage: 22,
    pellets: 1,
    cooldown: 0.28,
    auto: false,
    magSize: 7,
    spread: 0.035,
    range: 560,
    noise: 620,
    reload: 1.1,
  },
  shotgun: {
    name: "SHOTGUN",
    damage: 13,
    pellets: 6,
    cooldown: 0.8,
    auto: false,
    magSize: 5,
    spread: 0.16,
    range: 340,
    noise: 760,
    reload: 1.8,
  },
  smg: {
    name: "SMG",
    damage: 11,
    pellets: 1,
    cooldown: 0.085,
    auto: true,
    magSize: 25,
    spread: 0.09,
    range: 480,
    noise: 560,
    reload: 1.5,
  },
};

export const SILENCER_NOISE_FACTOR = 0.25;

// Hit regions: damage multiplier plus the status effect each one applies
export const bodyRegions = {
  head: { mult: 5, label: "HEAD" },
  torso: { mult: 1, label: "TORSO" },
  hands: { mult: 0.4, label: "HANDS", disarmAt: 12 },
  legs: { mult: 0.7, label: "LEGS", limpAt: 15 },
};

// Chance for a free-aim hit to land on each region
export const freeAimRegionOdds = [
  { region: "torso", weight: 62 },
  { region: "legs", weight: 14 },
  { region: "hands", weight: 12 },
  { region: "head", weight: 12 },
];
