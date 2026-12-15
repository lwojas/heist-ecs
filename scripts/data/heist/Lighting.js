// Light tuning. Two separate things per light, both read from the same component state:
//   - gameplay: `radius`, `intensity`, `falloff` give the usable illumination perception queries
//   - visual:   `pools` are the additive glows LightFxSystem draws (they used to be baked into the city bitmap)
// A light's gameplay contribution at distance d is intensity * (1 - d / radius) ** falloff.
// Lower falloff = lighter edges (rooms stay evenly lit); higher = a tight pool under the lamp.
export const lighting = {
  // Light with no source at all: a dim night outdoors, none indoors (so a blackout really is dark)
  ambient: { outdoor: 0.1, indoor: 0 },

  // Logical power groups every light of a kind belongs to (an establishment's lights also join its own id)
  groups: { street: "street" },

  streetlamp: {
    radius: 220, // gameplay reach in px
    intensity: 1,
    falloff: 1.4,
    hitRadius: 10, // how big a target the post is for hitscan
    pool: { radius: 200, alpha: 0.34, color: "255,170,80" }, // on the ground towards the road
    head: { radius: 24, alpha: 0.5, color: "255,190,100" }, // the glow at the lamp head
  },

  interior: {
    reach: 1.5, // gameplay radius = the visual pool's radius * reach, so the whole room is lit
    intensity: 0.95,
    falloff: 0.5,
    pool: { scale: 0.62, alpha: 0.2 }, // visual radius = scale * the longer side
    strip: { radius: 70, alpha: 0.14, spacing: 190 }, // strip lights along the back wall
  },

  doorSpill: { radius: 90, intensity: 0.45, falloff: 1.2, pool: { radius: 70, alpha: 0.16, offset: 36 } },
  windowSpill: { radius: 110, intensity: 0.3, falloff: 1.2, pool: { scale: 0.42, alpha: 0.1, drop: 14 } },

  // The shoulder flashlight police carry. It switches itself on when the light at the officer (not counting
  // their own torch) falls below `threshold`, and off again once it is `hysteresis` above it, each after
  // `switchDelay` seconds so it does not flicker. It is a small, narrow light: it lights a cone ahead of
  // the officer for everyone, and gives the officer sight along that cone out to `sightRange`, not normal range.
  flashlight: {
    threshold: 0.3,
    hysteresis: 0.08,
    switchDelay: 0.4,
    forward: 4, // px ahead of the officer's centre: at the right hand (drawn about 2px ahead of centre, 8px out), not past it
    lateral: 8, // px to the officer's right, so it looks held in the right hand
    radius: 77, // gameplay reach in px
    intensity: 0.8,
    falloff: 1,
    cone: 0.99, // full width of the beam, radians
    sightRange: 77, // how far the officer can see along the beam, however dark
    color: "255,255,255", // pure white
    beam: { reach: 77, alpha: 0.4, width: 0.55, texture: "torch_cone" }, // what it looks like
    // A little light all round the officer as well as the beam: it lights the ground at their feet, and in a
    // dark room it lifts the blackout wash around them (see BlackoutFxSystem). `glow` is its drawn strength.
    spill: { radius: 48, intensity: 0.45, falloff: 1, glow: 0.22 },
  },

  // How dark a room looks when its lights are out. The baked floor and furniture are only ambient-dimmed, which
  // is still quite readable, so an unlit room also gets a black wash over everything in it (people included):
  // `alpha` at no light at all, easing to nothing by `litAt` (the illumination level at the room's centre).
  // Night vision lifts it by the goggles' darkness compensation, so only the wearer sees into the dark.
  blackout: { alpha: 0.9, litAt: 0.5, fade: 5 },

  fade: 12, // how quickly a switched light's glow follows its state (per second)
};
