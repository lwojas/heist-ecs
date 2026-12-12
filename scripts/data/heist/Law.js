// What counts as a crime, as data.
export const law = {
  // Factions whose violence is lawful: police shooting a suspect is not an offence
  lawfulFactions: ["police"],
  // Harming someone who has offended in the last this many seconds is self-defence (a shopkeeper
  // shooting a robber), not a crime of its own
  selfDefenceSeconds: 60,
};
