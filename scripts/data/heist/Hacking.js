// Hacking tool tuning. All placeholders to be balanced. Times are seconds of game time.
export const hacking = {
  range: 260, // px from the player to a target
  pickRadius: 40, // px from the cursor to a target's position, to count as pointed at
  timeScale: 0.15, // game speed while Hack Mode is on (1 = normal, precision mode uses 0.2)
  // The action list shown beside the pointed-at target (world px)
  // Sized for the monospace text in HackViewSystem: a 12px name over a 9px description or reason, about 7.2 and 5.4 px a
  // character, and Phaser text boxes run about 1.3x taller than their font size plus the outline. A longer hack description needs a wider `width` (hacking.test.js checks the registered ones fit).
  panel: { width: 224, header: 28, row: 50, pad: 12 },
  // Per hack, by id (utils/heist/hackActions.js). `cooldown` is how long that hack alone is unavailable after use.
  hacks: {
    // duration: null leaves the outage length to power.outageSeconds.HACKED (data/heist/Power.js)
    disable_power: { cooldown: 30, duration: null },
    // fryTime: seconds the victim is cooked, convulsing where they stand, before they die
    overload_phone: { cooldown: 120, fryTime: 0.45 },
  },
};
