// A bomb going off. Everything tunable about the blast, what it does to buildings, and how long the
// aftermath lasts. The look of it (colours, frame counts) is `blastFx` in VisualStyle.js.
export const blast = {
  // Fixed in world px, not read from the window: 70% of the 720px design height of the screen.
  radius: 504,
  damage: 120, // to a person at the centre, before the player's own damage scale (RunConfig.js)
  core: 0.12, // fraction of the radius that takes full damage
  falloff: 1.6, // damage = damage * (1 - t) ^ falloff, t = distance past the core / the rest of the radius
  knock: 420, // px/s shove at the centre, fading with the damage (MoveComponent.knockX/Y)
  vehicleMult: 2, // vehicles take this much more than people
  loudness: 1400, // how far the bang carries (NOISE radius)

  buildings: {
    minSeverity: 0.25, // a building at the very edge of the blast still shows some damage
  },

  // After the blast the area is closed off. When the timer runs out the buildings reopen and the
  // bodies in the blast zone are gone (an ambulance service can take this over later).
  recovery: { seconds: 90 },
};

// Bodies are not kept forever: once one is this old and nobody can see it, it is cleared away.
export const corpses = { offscreenSeconds: 180 };
