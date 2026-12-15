// How far things can be seen. An observer's effective range is its SightComponent.range (the base,
// set per prefab) times a visibility multiplier. Each cause of poor visibility is its own factor and
// they multiply (see utils/heist/visibility.js): lighting now; smoke and equipment as they arrive.
export const visibility = {
  // Lighting factor, from the illumination level (0..1) at the observer:
  //   level <= darkness          -> 0, cannot see at all
  //   level >= fullLight         -> 1, normal range
  //   in between                 -> eases up with `falloff` (< 1 keeps dim places usable, > 1 makes them poor)
  // `minRadius` (px) is the shortest range anyone has while there is any light above `darkness`.
  lighting: {
    darkness: 0.03,
    fullLight: 0.6,
    falloff: 0.7,
    minRadius: 40,
  },

  // What the player sees of the world. The player has a SightComponent like anyone, and while `enabled` the
  // screen darkens beyond how far they can effectively see (VisionMaskSystem), so a dark street, a blackout or
  // smoke closes in on them as it does on an NPC. Off by default: darkness and smoke only affect NPCs, and night
  // vision is just the camera treatment. Turn it on by setting `enabled` to true, opening the game with
  // ?playerVision=on, or pressing F3 (which toggles it while playing).
  player: {
    enabled: false,
    range: 720, // base: wider than the screen, so a lit place is never darkened
    minRadius: 34, // the mask never closes in tighter than this (you can always see yourself)
    outsideAlpha: 0.9, // how dark it is beyond the edge: 1 would be black
    easing: 6, // how fast the edge follows changes, per second
  },

  // Below this multiplier an observer counts as unable to see at all (and is treated as exactly 0)
  blindBelow: 0.04,

  // What happens to someone who cannot see at all: a startled moment, then they stand blind until they can
  // see again for `recoverDelay` seconds (so a flickering light does not have them stuttering).
  blindness: {
    startleTime: 0.8,
    recoverDelay: 0.6,
  },

  // Temporary volumes of bad air. Each is its own factor in an observer's multiplier, separate from lighting.
  volumes: {
    smoke: {
      radius: 130, // px at full size
      bloomTime: 1.5, // seconds to spread out
      duration: 40, // total seconds before it is gone
      dissipateTime: 16, // the last seconds, thinning out
      reduction: 1, // 1 = blinds anyone in the core, 0.5 = halves their sight
      core: 0.5, // inner fraction of the radius at full density
      opacityPerPx: 1 / 160, // a line through this much full-strength smoke cannot be seen along
    },
  },
};
