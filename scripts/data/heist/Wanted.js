// Escalation table. A report starts at level 1; heat from identification,
// shooting and killing pushes the level up. Every response parameter lives
// here so escalation is data, not code.
export const wantedLevels = [
  { level: 0, heat: 0 },
  { level: 1, heat: 20, units: 1, officers: 2, weapon: "pistol", speed: 1.0, searchRadius: 180, dispatchDelay: 9, shoot: false, reinforce: 0 },
  { level: 2, heat: 50, units: 2, officers: 2, weapon: "pistol", speed: 1.15, searchRadius: 260, dispatchDelay: 6, shoot: true, reinforce: 30 },
  { level: 3, heat: 85, units: 2, officers: 3, weapon: "shotgun", speed: 1.3, searchRadius: 360, dispatchDelay: 4, shoot: true, reinforce: 20 },
  { level: 4, heat: 125, units: 3, officers: 3, weapon: "smg", speed: 1.45, searchRadius: 480, dispatchDelay: 3, shoot: true, reinforce: 14 },
];

export const heatGain = {
  report: 20,
  identified: 15,
  shotAtPolice: 25,
  killedCivilian: 20,
  killedPolice: 45,
  perReinforcementReport: 6,
};

// Pressure after carnage: how fast replacement squads follow it and how widely they search.
export const pressureConfig = {
  redispatchDelay: 7, // seconds after the last responder dies before another squad is sent
  leadMemory: 120, // seconds a lead (officer down, body, shots) shapes the search
  maxLeads: 6,
  searchGrowthPerSecond: 4, // search radius grows as the suspect could have moved since the lead
  maxSearchGrowth: 160, // evidence like bodies and shots stays put, so the area only grows so far
  noveltyDistance: 90, // a call about evidence this close to what police already know adds nothing new
  urgencyPerCall: 0.34, // each corroborating call raises the report's urgency (0..1) instead of the wanted level
  urgentSkipQuestioningAt: 0.5, // at this urgency units stop interviewing and go straight for the area
  urgentSuspicion: 1.2, // extra identification suspicion near the scene at full urgency
  urgentWaitScale: 0.5, // search points are checked this much faster at full urgency
  buildingMargin: 70, // a lead this close to a building's walls counts as being at that building
  trailAhead: [0.8, 1.4], // search points projected along the carnage trail, in multiples of the radius
  sweepRadiusFactor: 0.7, // lose-mode sweeps cover this fraction of the level's search radius
};

export const wantedConfig = {
  heatDecayPerSecond: 2.2, // while no officer has seen the player
  decayDelay: 18, // seconds unseen before heat starts to drain
  identifyRange: 330,
  identifySeconds: 2.2, // at point-blank with a matching description
  searchTimeoutSeconds: 150, // an open report is closed this long after its last lead or sighting
  standDownSeconds: 45, // an open investigation closes after this long without leads
  lostSearchSeconds: 32,
};
