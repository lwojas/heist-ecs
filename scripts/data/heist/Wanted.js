// Escalation table. A report starts at level 1; heat from identification,
// shooting and killing pushes the level up. This sets how a squad is equipped
// and how it behaves (weapon, speed, officers per car, whether it shoots, search
// radius). How many officers an incident gets is police command's call: see Police.js.
export const wantedLevels = [
  { level: 0, heat: 0 },
  { level: 1, heat: 20, officers: 2, weapon: "pistol", speed: 1.0, searchRadius: 180, shoot: false },
  { level: 2, heat: 50, officers: 2, weapon: "pistol", speed: 1.15, searchRadius: 260, shoot: true },
  { level: 3, heat: 85, officers: 3, weapon: "shotgun", speed: 1.3, searchRadius: 360, shoot: true },
  { level: 4, heat: 125, officers: 3, weapon: "smg", speed: 1.45, searchRadius: 480, shoot: true },
];

// Heat an offence adds to whoever committed it. Anything a person can do wrong is here, so a
// civilian who robs a shop is wanted in exactly the way the player is.
export const offenceHeat = {
  robbery: 20,
  burglary: 12,
  theft_vehicle: 10,
  violence: 8,
  assault: 5, // knocking someone out: a real offence, but nowhere near a killing
  shooting: 8,
  murder: 20,
  armed_person: 0,
  policeVictim: 25, // extra when the victim was an officer (killing one adds the murder heat too)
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
  urgentWaitScale: 0.5, // search points are checked this much faster at full urgency
  buildingMargin: 70, // a lead this close to a building's walls counts as being at that building
  trailAhead: [0.8, 1.4], // search points projected along the carnage trail, in multiples of the radius
  sweepRadiusFactor: 0.7, // lose-mode sweeps cover this fraction of the level's search radius
};

export const wantedConfig = {
  heatDecayPerSecond: 2.2, // while no officer has seen the player
  decayDelay: 18, // seconds unseen before heat starts to drain
  };
