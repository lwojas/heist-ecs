// Dispersal: a temporary patch of ground that people don't want to stand on. Pure data. Any source (an item,
// a hazard, a script) makes a zone with `spawnDispersalZone` and names one of these; nothing in the AI
// knows what made it.
export const dispersal = {
  zones: {
    // A stink canister: lasts `duration` seconds and is large enough to clear a street corner
    stink: { radius: 225, duration: 16, fadeTime: 4, color: 0xb6c95a },
  },

  // How actors keep out of a zone (DispersalAvoidanceSystem)
  avoidance: {
    clearance: 24, // an escape spot must be at least this far outside every zone
    rays: 16, // directions tried round a zone's edge for a spot to move to
    rings: [1, 1.5], // distance of those spots from the centre, as a multiple of (radius + clearance)
    maxPath: 700, // a spot further than this to walk is not "nearby": it is not used
    maxTries: 6, // spots tested with a path search per decision
    retryInterval: 2, // seconds before an actor with nowhere to go looks again
    // Actors committed to something urgent or held in place carry on as they are (see Behaviour: states)
    exemptStates: ["comply", "freeze", "custody", "answer", "flee", "hide", "fight"],
  },
};
