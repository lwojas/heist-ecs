// Police command tuning. Everything the director weighs lives here so response
// is a resource model, not "if wanted level 3 spawn 5 cops". Units of demand and
// supply are *officers*; a car carries several.
export const policeConfig = {
  // Police that exist before any crime, so response time comes from where they stand
  baseline: {
    patrolCars: 2,
    officersPerCar: 2,
    footPatrols: 3,
    stationOfficers: 2, // loiter around the station
    weapon: "pistol",
    carPatrolSpeed: 130, // cruising cap in px/s
    footRadius: 220, // how far a foot patrol wanders from its beat
  },
  // The station is a pool of extra cars. A car physically leaves the garage to
  // answer a request and physically returns (and is restocked) when released.
  station: {
    cars: 4,
    restockSeconds: 45, // one car back in the pool this often, up to `cars`
    dispatchInterval: 4, // minimum gap between any two station dispatches
    incidentCooldown: 7, // gap between station dispatches for one incident
    maxCarsOnRoad: 8,
    serviceBelow: 0.4, // a patrol car below this share of its health goes back to be replaced
  },
  coverage: {
    minFreeOfficers: 3, // keep this many unassigned before asking the station for more
    emergencyMinFree: 1, // allowed to dip this low for a major incident
    surplusFree: 3, // free officers above the floor before spare station cars are recalled
    recallInterval: 10,
  },
  response: {
    callHandlingSeconds: 3, // report -> first assignment
    maxEtaSeconds: 50, // a patrol further than this is not worth sending; ask the station
    footSpeed: 80,
    carSpeed: 150,
    pathFactor: 1.35, // roads are longer than the crow flies
    pursuitJoinRange: 1100, // units within this of an active pursuit are pulled onto it
    stealMargin: 8, // priority gap needed to take a unit from another incident
  },
  // How serious an incident is, and so how many officers it wants
  demand: {
    casualtyWeight: 0.35,
    casualtyCap: 8,
    officerDownWeight: 0.8,
    identifiedWeight: 0.5,
    urgencyWeight: 0, // repeat calls sharpen the search; they do not call for more officers
    perScore: 2, // officers wanted per point of score
    min: 1,
    max: 10,
    activeScore: 1.2, // score where an incident counts as significant (ACTIVE INCIDENT)
    highAlertScore: 2.2, // score where it counts as major (HIGH ALERT)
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
  hunt: {
    huntSeconds: 32, // contact lost this long: the team falls back to a scene search
    vehicleBonus: 25, // extra when the suspect was last seen driving away
    interceptDistance: 260, // how far ahead of the heading a unit tries to cut off
    coneHalfAngle: 1.0, // search cone around the heading, radians
  },
  // Incident types with special handling
  incidentTypes: {
    explosion: { anonymous: true, scoreBonus: 0.3 }, // about the event, not the player
  },
};
