import { nonLethal } from "./NonLethal.js";

// Police command tuning. Response is a plan chosen by how dangerous an incident is: the nearest
// cars and the nearest officers on foot (see `tiers`). A "car" is a patrol car and its crew, which
// get out at the scene.
export const policeConfig = {
  // Officers fire the same weapons as everyone, but trained for control rather than killing: a weapon listed
  // here does this share of its normal damage when police fire it (a shotgun that drops an officer in one
  // blast must not do the same to the player). Weapons not listed are unchanged.
  firepower: { shotgun: 0.35 },
  // Police that exist before any crime, so response time comes from where they stand
  baseline: {
    patrolCars: 2,
    officersPerCar: 2,
    footPatrols: 4,
    stationOfficers: 0,
    weapon: "pistol",
    carPatrolSpeed: 130, // cruising cap in px/s
    footRadius: 220, // how far a foot patrol wanders from its beat
  },
  // The station holds the cars that are not out yet. A car physically leaves the garage and
  // physically returns (and goes back in the pool) when it is recalled.
  station: {
    cars: 6, // baseline 2 + 6 = the 8 cars the force can field
    restockSeconds: 45,
    dispatchInterval: 4, // minimum gap between any two station dispatches
    serviceBelow: 0.4, // a patrol car below this share of its health goes back to be replaced
  },
  // How much force an incident gets depends on how dangerous it is (`threat`), which is worked out from
  // what is known: not from who did it. Tiers are checked from the top; a plan of "rest" means every
  // unit that is not committed elsewhere (minus a reserve so lesser incidents are not left with nobody).
  threat: {
    base: 1, // any incident
    homicide: 3, // a death is known
    identified: 1, // police know who they are looking for
    dangerous: 1, // they have killed, shot at police or been seen armed
    perOfficerDown: 4,
    perKill: 1.5, // people the suspect is known to have killed
    perPoliceKill: 3,
  },
  tiers: [
    { minThreat: 9, cars: "rest", foot: "rest" }, // a killing spree, a dead officer
    { minThreat: 3, cars: 2, foot: 2 }, // a homicide
    { minThreat: 0, cars: 1, foot: 1 }, // a disturbance, a petty thief
  ],
  reserve: { cars: 1, foot: 1 }, // kept back for each other open incident that has nothing yet
  // A unit in contact with a suspect (it can see them, or they have just shot at it) is committed
  // for this long after the last contact: a heavier incident may not take it away mid-fight
  engage: { seconds: 6 },
  // An unidentified incident is folded into a manhunt when its evidence fits the suspect
  merge: { radius: 700, seconds: 180 },
  response: {
    callHandlingSeconds: 2, // report -> first assignment
    footSpeed: 80,
    carSpeed: 150,
    pathFactor: 1.35, // roads are longer than the crow flies
  },
  // How many cars are out on the map, beyond the baseline two
  deployment: {
    afterFirstHomicide: 1, // one more patrol car once the first homicide has been investigated
    perAdditionalHomicide: 2, // two more for each different homicide reported
    perOfficerDown: 1, // and one for each officer killed in a manhunt
    maxCars: 8, // the most that are ever on patrol or investigating
    calmSeconds: 300, // with nothing open for this long the extra cars go home
    recallInterval: 10,
  },
  // What officers and car crews count as having witnessed
  witness: {
    nearRadius: 260, // a death this close, with a clear line, is noticed even if not looking at it
    carSightRange: 420,
    carFov: 3.4, // a crew looks all round, mostly ahead
  },
  // How a suspect is recognised. Seeing someone commit a crime identifies them at once;
  // otherwise it takes a few seconds of looking, depending on what the police already know.
  recognition: {
    armedSeconds: 0.8, // weapon raised, or having just fired
    vehicleSeconds: 1.2, // driving the vehicle the suspect was seen in
    trackSeconds: 1.5, // inside the area where an identified suspect was last seen
    descriptionSeconds: 3, // matches at least `minDescriptionTags` of the description
    minDescriptionTags: 2, // one tag ("male") matches half the city
    trackRadius: 350,
    offenceMemorySeconds: 600, // someone who offended this recently can be recognised, however cool their heat has gone
    range: 330, // sightings further than this count for less
  },
  // Footage that names a face outlives the incident it came from. Police only act on it by seeing the person.
  caseFile: {
    photoSeconds: 2, // time to recognise someone on file, whatever they are wearing now
    expireSeconds: 900, // a case file lapses this long after the footage was last added to
  },
  // Incident lifecycle, measured from the last lead (sighting, report, evidence)
  incident: {
    freshSeconds: 25, // heavy concentration
    staleAfter: 60, // no new leads: units start being released
    resolveAfter: 140, // nothing for this long: incident closes
    releaseInterval: 8, // one unit released this often while demand falls
    minDemandScale: 0.25, // demand never falls below this share before closing
  },
  // What police believe about where the suspect is
  track: {
    tau: 30, // confidence = exp(-age / tau)
    locatedConfidence: 0.35, // above this the suspect counts as "located"
    minConfidence: 0.1,
    maxProjectSeconds: 12, // how far ahead of the last sighting a heading is extrapolated
    minHeadingSpeed: 15,
    pursuitCars: 2, // cars kept on a suspect who is driving, whatever else is on the incident
    vehicleChaseSeconds: 30, // cars keep chasing a suspect seen driving for this long
    interceptAhead: 3, // seconds the second car aims ahead of the first
    carSightRange: 380,
    carFov: 2.8,
    retargetSeconds: 1.2,
  },
  // How cars choose roads. A moving car may not U-turn on a road narrower than uTurnMinWidth (arterials and
  // the ring are wider than streets and lanes); on a wider one a U-turn costs uTurnPenalty px of route.
  routing: { uTurnMinWidth: 110, uTurnPenalty: 500 },
  // Officers and cars are not tied together: any officer may drive any police car. In a hunt or pursuit an
  // officer on foot takes a parked, empty car if driving there and on beats running (see PoliceMountSystem).
  mounting: {
    capacity: 4, // officers a car will take: more can climb in, so crews form by themselves
    maxWalk: 180, // a car further than this from the officer is not considered
    minSuspectDistance: 260, // closer than this the suspect is run down on foot
    advantage: 0.75, // drive when the trip by car takes at most this share of the trip on foot
    boardRange: 52,
    boardWait: 3, // seconds a car loaded for a pursuit waits for the others heading to it before it drives off
    returnWait: 20, // a crew returning from a scene: how long the car waits for the rest of them
    lockSeconds: 6, // after getting out an officer does not mount again for this long, so a suspect swapping between car and foot cannot flip them
    standDownRange: 500, // a car other than their own that an officer returning from a scene will walk to
  },
  // A suspect in a vehicle faster than people can run is not chased on foot: officers hold a perimeter
  cordon: {
    outpacedSpeed: 105, // px/s: faster than this a driving suspect cannot be caught on foot
    reactRadius: 500, // they move to a new spot only when the suspect is seen within this of where they hold
    retargetDistance: 250,
    retargetSeconds: 5,
    radius: [70, 180], // each officer's own distance from the point they cover
  },
  hunt: {
    huntSeconds: 32, // contact lost this long: the manhunt is called off
    loseAction: "stand_down", // "stand_down": the incident closes and everyone goes back to their cars; "scene": fall back to a scene search until it goes cold
    vehicleBonus: 25, // extra when the suspect was last seen driving away
    interceptDistance: 260, // how far ahead of the heading a unit tries to cut off
    coneHalfAngle: 1.0, // search cone around the heading, radians
  },
  // Police dealing with a body (BodyScenesSystem): an officer on the scene this close, with a clear line, for this long
  // replaces it with a chalk outline. An aftermath incident (utils/heist/incidents.js isAftermath) closes `lingerSeconds`
  // after its last body is dealt with. Any body an officer on the scene can see within `findRange` is theirs to deal with
  // too, known to the incident or not (a body left by a lawful police killing is in no report); `bloodRadius` is how far
  // round it the stains are cleaned.
  bodyScene: { attendRange: 130, processSeconds: 6, lingerSeconds: 20, findRange: 300, bloodRadius: 34 },
  // Incident types with special handling
  incidentTypes: {
    explosion: { anonymous: true, scoreBonus: 0.3 }, // about the event, not the player
    // Someone found out cold where they should not be: a local incident with no suspect. Police wake them,
    // stay a while and leave (UnconsciousSystem); `dispatchDelay` is extra time before anyone is sent.
    unconscious: { anonymous: true, local: true, dispatchDelay: nonLethal.police.dispatchDelay },
    // Someone seen being put to sleep, with no suspect: the same kind of local incident once everyone is up
    assault: { local: true },
  },
};
