// How a depleted location recovers. Pure data: RecoverySystem reads it, nothing in a system names a kind.
//
// A location (an establishment) is depleted once the player has taken from it or removed its occupants.
// Recovery only runs while the player is far away; the clock below is *time away*, not world time.
export const recovery = {
  // The player counts as gone once this far from the building's footprint (px), and as back once inside
  // `returnDistance`. The gap between the two stops a brief step across the line from flickering the state.
  // The screen is 1280x720, so nothing recovers within sight of the building.
  abandonDistance: 1000,
  returnDistance: 800,

  // Time away -> fraction of renewable value back: [seconds, fraction], linear between points.
  // The last point is the full recovery time.
  curves: {
    standard: [
      [0, 0],
      [60, 0.1],
      [120, 0.25],
      [300, 0.5],
      [600, 0.75],
      [900, 1],
    ],
    // Houses refill slowly at first, then catch up
    home: [
      [0, 0],
      [300, 0.25],
      [900, 0.6],
      [1200, 1],
    ],
    // Worth more, so it takes longer to build back up
    vault: [
      [0, 0],
      [300, 0.05],
      [1200, 0.4],
      [2400, 0.75],
      [3600, 1],
    ],
  },

  // Per template kind (EstablishmentComponent.kind). `occupants` and `containers` are the time away at
  // which people are replaced and searched containers restocked; omitted, they wait for full recovery.
  profiles: {
    default: { curve: "standard" },
    shop: { curve: "standard" },
    petrol: { curve: "standard" },
    residential: { curve: "home" },
    jewellery: { curve: "vault" },
  },
};

// What each kind of loot (LootComponent.renewable) does when its location recovers
//   cash:   comes back in step with the curve
//   stock:  ordinary goods; comes back in step with the curve
//   unique: never comes back
export const renewableKinds = { cash: true, stock: true, unique: false };

// A loot entry that doesn't say defaults by its kind
export const defaultRenewable = { cash: "cash", valuable: "stock" };

export function profileFor(kind) {
  const p = recovery.profiles[kind] ?? recovery.profiles.default;
  const curve = recovery.curves[p.curve] ?? recovery.curves.standard;
  const duration = curve[curve.length - 1][0];
  return { curve, duration, occupants: p.occupants ?? duration, containers: p.containers ?? duration };
}

// Fraction of renewable value back after `away` seconds away
export function recoveredFraction(curve, away) {
  if (away <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [t1, f1] = curve[i];
    if (away > t1) continue;
    const [t0, f0] = curve[i - 1];
    return f0 + ((f1 - f0) * (away - t0)) / (t1 - t0);
  }
  return curve[curve.length - 1][1];
}
