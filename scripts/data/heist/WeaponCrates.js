// Test weapon caches, set out relative to the first stash locker on every map. `offset` is from the
// locker (y grows south, so a positive y is just below it). Each crate holds one weapon and is taken once.
// Item caches, set out the same way. Each holds one item from Items.js and is taken once.
export const itemCrates = [{ itemId: "night_vision", offset: { x: -80, y: 78 } },
  { itemId: "hacking_tool", offset: { x: -80, y: 50 } },
];

import { nonLethal } from "./NonLethal.js";

export const weaponCrates = [
  { weaponId: "knife", offset: { x: -40, y: 50 } },
  { weaponId: "smg", offset: { x: 0, y: 50 } },
  { weaponId: "shotgun", offset: { x: 40, y: 50 } },
  { weaponId: "dart_gun", ammo: nonLethal.dart.ammo, offset: { x: -40, y: 78 } },
  { weaponId: "berserk_dart_gun", ammo: nonLethal.dart.ammo, offset: { x: 0, y: 22 } },
  { weaponId: "taser", ammo: nonLethal.taser.ammo, offset: { x: -40, y: 22 } },
  { weaponId: "remote_bomb", ammo: 3, offset: { x: 0, y: 78 } },
  { weaponId: "smoke_bomb", ammo: 3, offset: { x: 40, y: 78 } },
  { weaponId: "stink_canister", ammo: 3, offset: { x: 40, y: 22 } },
];
