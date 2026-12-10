// How long NPCs stay afraid, and how they react to bodies. Pure data.
export const panicConfig = {
  violenceMemory: 30, // seconds a witnessed shooting/killing keeps adding to danger (fades linearly)
  resetAfter: 60, // seconds with no gunshot, brandished gun or injury before panic resets
  resetAfterWithPolice: 12, // the same, when police are close by
  policeRange: 280, // officers this close (and in sight) reassure civilians
  policeCalm: 0.6, // how much full police presence scales danger down
  policeCalmWhenAimed: 0.2, // much less reassuring while a gun is pointed at you
  gawkRange: [130, 220], // distance at which NPCs hover around a body
  gawkSeconds: [45, 90],
  gawkCourageWeight: 0.5, // timid NPCs are less keen to look
};
