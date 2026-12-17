import { nonLethal } from "./NonLethal.js";

// Trader definitions. A trader is an NPC carrying a TraderComponent that names one of these; what it sells
// and how fast it restocks is data, so a second trader is another entry here and a line in `traderSites`.
//
// An offer is `{ id, kind, price, stock }` plus what the kind needs:
//   weapon  `weaponId`, optional `ammo` (what comes with it; default one magazine). Buying one you carry is refused.
//   ammo    `weaponId`, `amount`, optional `name`. Goes to that weapon's own reserve; needs the weapon.
//   supply  `item`: anything `applyItem` in interactions.js understands.
// `stock` is how many can be bought before the trader runs dry. Prices are in the same cash the objective counts.
export const traders = {
  black_market: {
    name: "BLACK MARKET",
    role: "dealer",
    // Sim seconds from the first sale after a full shelf until everything is back to its `stock`
    refreshSeconds: 480,
    // Sim seconds a dead or knocked-out trader stays missing, counted only while the player is away, before a
    // replacement takes the spot with the same shelf
    replaceSeconds: 300,
    offers: [
      { id: "shotgun", kind: "weapon", weaponId: "shotgun", price: 800, stock: 1 },
      { id: "smg", kind: "weapon", weaponId: "smg", price: 1200, stock: 1 },
      { id: "dart_gun", kind: "weapon", weaponId: "dart_gun", ammo: nonLethal.dart.ammo, price: 700, stock: 1 },
      { id: "taser", kind: "weapon", weaponId: "taser", ammo: nonLethal.taser.ammo, price: 500, stock: 1 },
      { id: "ammo_pistol", kind: "ammo", weaponId: "pistol", amount: 14, price: 50, stock: 3 },
      { id: "ammo_shotgun", kind: "ammo", weaponId: "shotgun", amount: 10, price: 80, stock: 2 },
      { id: "ammo_smg", kind: "ammo", weaponId: "smg", amount: 50, price: 100, stock: 2 },
      { id: "ammo_dart_gun", kind: "ammo", weaponId: "dart_gun", name: "DARTS", amount: 6, price: 100, stock: 2 },
      { id: "ammo_taser", kind: "ammo", weaponId: "taser", name: "TASER CARTRIDGES", amount: 4, price: 80, stock: 2 },
      { id: "silencer", kind: "supply", name: "SILENCER", item: { kind: "silencer" }, price: 900, stock: 1 },
    ],
  },
};

// Where each trader stands. `distance` is how far from the player's start a secluded spot should be (px):
// the nearest pedestrian gap between buildings beyond it, or beside the second stash locker where a map has none.
export const traderSites = [{ trader: "black_market", distance: 900 }];

export const sectionOf = { weapon: "WEAPONS", ammo: "AMMUNITION", supply: "SUPPLIES" };
