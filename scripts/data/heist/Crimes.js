// How serious each kind of observation is. NPCs compare this with their own
// call-the-police threshold, and reports are labelled with the worst one.
export const crimeSeverity = {
  armed_person: 0.45,
  threat: 0.55,
  gunshot: 0.6,
  shooting: 0.85,
  violence: 0.85,
  assault: 0.6, // a non-lethal attack (dart, taser): each weapon sets its own in NonLethal.js
  unconscious: 0.75, // found someone out cold where they should not be (NonLethal.js)
  theft_vehicle: 0.6,
  burglary: 0.7,
  murder: 1,
  robbery: 1,
  alarm: 0.8,
  body: 0.85, // found a dead body
  officer_down: 0.95, // found a dead officer or an abandoned police car
  explosion: 1,
};

export const crimeLabels = {
  armed_person: "ARMED PERSON",
  threat: "ARMED THREAT",
  gunshot: "SHOTS FIRED",
  shooting: "SHOOTING",
  violence: "ASSAULT",
  assault: "ASSAULT",
  unconscious: "PERSON DOWN",
  theft_vehicle: "VEHICLE THEFT",
  burglary: "BURGLARY",
  murder: "HOMICIDE",
  robbery: "ARMED ROBBERY",
  alarm: "ALARM ACTIVATION",
  body: "BODY FOUND",
  officer_down: "OFFICER DOWN",
  explosion: "EXPLOSION",
};
