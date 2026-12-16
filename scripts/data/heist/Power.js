// Why a power group lost power. Mechanisms pick one when they ask for an outage (see utils/heist/power.js);
// the lighting never reads it. It is kept on the group for debugging and for future per-reason behaviour.
export const PowerReason = Object.freeze({
  TRANSFORMER_DESTROYED: "TRANSFORMER_DESTROYED",
  MANUAL_TOOL: "MANUAL_TOOL",
  HACKED: "HACKED",
  SCRIPTED: "SCRIPTED",
  DEV_SWITCH: "DEV_SWITCH", // the hold-E test interaction on a transformer
});

// Power tuning, to be balanced. Outage lengths are per cause, in seconds of game time (clock.now), so a
// hack, a tool and a wrecked transformer can differ without the lighting knowing. The transformer values
// are a first guess.
export const power = {
  outageSeconds: {
    [PowerReason.TRANSFORMER_DESTROYED]: 90,
    [PowerReason.MANUAL_TOOL]: 60, // placeholders for when those mechanisms exist
    [PowerReason.HACKED]: 30,
  },
  transformer: {
    health: 60, // a few pistol rounds
    hitRadius: 12, // how big a target the box is for hitscan
  },
};
