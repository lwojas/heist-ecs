// Timed status effects on actors, as data. A status is applied with applyStatus() (utils/heist/status.js), stored on the
// target's StatusComponent and removed by StatusSystem when its time is up. What a status *does* is up to the system
// that reads it (berserk: BerserkSystem); expiry has no recovery logic, the normal simulation simply takes over.
export const statuses = {
  berserk: {
    // Their acts count as offences even in uniform (law.js), so they get an offender record if they have none: police
    // are then dealt with like any suspect (PoliceWatchSystem). The record stays; nothing here clears it.
    offender: true,
    seconds: 60, // a new hit while it lasts resets the clock to this (it never stacks)
    // Factions that fight with the firearm they already carry. Everyone else swings `meleeWeapon`: a blunt instrument
    // they are assumed to have picked up (there is no pickup system for it), so it is a weapons entry, not an item.
    firearmFactions: ["police"],
    meleeWeapon: "berserk_club",
    retargetSeconds: 0.4, // how often the target is re-chosen (the current one gets `stickiness` as a bonus)
    seekRange: 420, // nobody further than this is a target
    stickiness: 0.25,
    holdRange: 200, // a firearm user stops this far from the target and shoots; a melee one closes in
    fireAfter: 0.6, // seconds from choosing a target to the first shot (like staff in BehaviourSystem.fight)
    // Target priority, firearm users only (melee users take the nearest). Higher wins; the tiers are a whole point
    // apart and distance only adds up to `closeness`, so a closer civilian never beats a farther real threat.
    priority: { player: 3, active: 2, armed: 1, other: 0 },
    closeness: 0.9,
    activeSeconds: 6, // fought or fired within this long: an active attacker
  },
};
