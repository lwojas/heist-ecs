// Hacking tool tuning. All placeholders to be balanced. Times are seconds of game time.
export const hacking = {
  range: 260, // px from the player to the target
  pickRadius: 28, // px from the cursor to a target's position, to count as aimed at
  // Per hack, by id (utils/heist/hackActions.js). `cooldown` is how long that hack alone is unavailable after use.
  hacks: {
    // duration: null leaves the outage length to power.outageSeconds.HACKED (data/heist/Power.js)
    disable_power: { cooldown: 30, duration: null },
    overload_phone: { cooldown: 120 },
  },
};
