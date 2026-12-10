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

export const wantedConfig = {
  heatDecayPerSecond: 2.2, // while no officer has seen the player
  decayDelay: 18, // seconds unseen before heat starts to drain
  identifyRange: 330,
  identifySeconds: 2.2, // at point-blank with a matching description
  searchTimeoutSeconds: 150, // an open report is closed this long after its last lead or sighting
  standDownSeconds: 45, // an open investigation closes after this long without leads
  lostSearchSeconds: 32,
};
