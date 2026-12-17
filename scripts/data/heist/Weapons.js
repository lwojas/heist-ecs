import { nonLethal } from "./NonLethal.js";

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
    noise: 520,
    reload: 1.1,
  },
  shotgun: {
    name: "SHOTGUN",
    damage: 28, // two torso pellets kill a 40 hp officer; 8 pellets at 0.12 rad kill one in a single blast out to ~200px
    pellets: 8,
    cooldown: 0.8,
    auto: false,
    magSize: 5,
    spread: 0.12,
    range: 340,
    noise: 650,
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
    noise: 480,
    reload: 1.5,
  },

  // Non-lethal tools: fired by FirearmSystem like any gun, but a hit puts the target to sleep instead of
  // hurting them (utils/heist/nonlethal.js). `nonlethal` names the entry in NonLethal.js with the numbers; the
  // tool is never "raised" (it does not read as a drawn weapon) and makes no gunshot noise.
  dart_gun: {
    name: "DART GUN",
    nonlethal: "dart",
    damage: 0,
    pellets: 1,
    auto: false,
    magSize: nonLethal.dart.magSize,
    cooldown: nonLethal.dart.cooldown,
    spread: nonLethal.dart.spread,
    range: nonLethal.dart.range,
    noise: nonLethal.dart.noise,
    muzzle: { forward: 14, side: 5 }, // where the dart leaves the device in the right hand: px ahead of and to the right of the body centre (the held frame in characterArt.js is drawn to match)
    reload: nonLethal.dart.reload,
  },
  // The dart gun's twin: same silent dart, but a hit applies a timed status (data/heist/Status.js) instead of
  // putting the target to sleep. `status` names it; everything else about the tool is `nonlethal: "dart"`.
  berserk_dart_gun: {
    name: "BERSERK DART GUN",
    nonlethal: "dart",
    status: "berserk",
    damage: 0,
    pellets: 1,
    auto: false,
    magSize: nonLethal.dart.magSize,
    cooldown: nonLethal.dart.cooldown,
    spread: nonLethal.dart.spread,
    range: nonLethal.dart.range,
    noise: nonLethal.dart.noise,
    muzzle: { forward: 14, side: 5 },
    reload: nonLethal.dart.reload,
  },
  taser: {
    name: "TASER",
    nonlethal: "taser",
    damage: 0,
    pellets: 1,
    auto: false,
    magSize: nonLethal.taser.magSize,
    cooldown: nonLethal.taser.cooldown,
    spread: nonLethal.taser.spread,
    range: nonLethal.taser.range,
    noise: nonLethal.taser.noise,
    muzzle: { forward: 14, side: 5 },
    noiseKind: "taser", // the crackle is its own sound: it is not heard as a gunshot
    spendOnHit: true, // a cartridge is used up only when it puts someone out (a miss costs nothing but the cooldown)
    reload: nonLethal.taser.reload,
  },

  // Planted, not fired: a click sets it down, and with it in hand (and one planted) a click sets it off.
  // BombSystem runs it; the blast itself is data/heist/Blast.js.
  remote_bomb: {
    name: "REMOTE BOMB",
    placed: true,
    magSize: 3, // carried at once
    cooldown: 0.5,
    range: 0,
    noise: 0,
    reload: 0,
  },

  // Same plant-then-trigger flow as the remote bomb, but what it sets off is a cloud of smoke
  // (data/heist/Visibility.js `volumes.smoke`). `payload` picks what triggering does; the default is a blast.
  smoke_bomb: {
    name: "SMOKE BOMB",
    placed: true,
    payload: "smoke",
    magSize: 3,
    cooldown: 0.5,
    range: 0,
    noise: 0,
    reload: 0,
  },

  // Thrown, not planted: a click sends it up to `range` along the aim (short of any wall) and it goes off where it lands.
  // What it sets off is a dispersal zone (data/heist/Dispersal.js). No damage, no alarm: it only clears people from the spot.
  stink_canister: {
    name: "STINK CANISTER",
    placed: true,
    thrown: true,
    payload: "dispersal",
    magSize: 3,
    cooldown: 0.8,
    range: 240,
    // The throw: arm back for `windup`, then it leaves the hand and flies at `speed` px/s (arcing `arc` px high at the
    // top) and goes off where it lands. The arm stays out for `followThrough` more seconds.
    throwing: { windup: 0.2, followThrough: 0.2, speed: 300, arc: 36, minFlight: 0.3 },
    noise: 0,
    reload: 0,
  },

  fists: {
    name: "FISTS",
    melee: true,
    damage: 10,
    reach: 30,
    halfWidth: 13,
    swings: 1,
    swingTime: 0.18,
    hitAt: 0.45,
    cooldown: 0.2,
    range: 30,
    noise: 0,
    poses: [["jabwind", "jab"]],
    sounds: { swing: "punch_swing", hit: "punch_hit" },
  },
  // What a berserk civilian swings (StatusSystem/BerserkSystem; data/heist/Status.js `meleeWeapon`). Nobody owns it:
  // it is never in a loadout, a crate or a shop, only the swing a berserk actor makes in place of their fists.
  berserk_club: {
    name: "BLUNT INSTRUMENT",
    melee: true,
    damage: 30, // three times the fists: two hits put down a civilian or an officer
    reach: 34,
    halfWidth: 16,
    swings: 1,
    swingTime: 0.3,
    hitAt: 0.5,
    cooldown: 0.5,
    range: 34,
    noise: 0,
    poses: [["slashwind", "slash"]],
    sounds: { swing: "punch_swing", hit: "punch_hit" },
  },
  knife: {
    name: "KNIFE",
    melee: true,
    damage: 40, // one hit kills anyone with up to 40 health
    damageVs: { police: 20 }, // officers are trained and vested: two hits
    reach: 36,
    halfWidth: 15,
    swings: 2,
    swingTime: 0.15,
    hitAt: 0.5,
    cooldown: 0.35,
    range: 36,
    noise: 0,
    poses: [["stabwind", "stab"], ["slashwind", "slash"]], // a thrust, then a backhand slash
    heldPose: "knifeready",
    sounds: { swing: "knife_swing", hit: "knife_hit" },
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
