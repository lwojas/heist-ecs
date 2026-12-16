// Every number behind non-lethal play, in one place. Weapons.js, Police.js and Crimes.js read from here;
// the rules themselves live in utils/heist/nonlethal.js and UnconsciousSystem.
//
// The idea: knocking someone out is not a crime scene by itself. A body lying where it *belongs* (asleep
// at home) is nothing; one lying where it does not (a pavement, behind a till) is a local incident that
// police wake up and tidy away. It never makes a manhunt on its own.
export const nonLethal = {
  // Silent ranged tool. One kind of dart, limited ammunition, no sound at all.
  dart: {
    magSize: 4,
    ammo: 8, // magazine + reserve when one is picked up
    range: 420,
    cooldown: 0.9,
    reload: 1.4,
    spread: 0.02,
    noise: 0, // nothing propagates: no gunshot, no heard fact
    seconds: [70, 100], // how long the target stays out
    // A hit anywhere puts them down; a glancing one (hands, legs) does it for a shorter time
    regionScale: { head: 1, torso: 1, legs: 0.7, hands: 0.5 },
    witnessSeverity: 0.45, // what someone who sees it happen makes of it (see Crimes.js `assault`)
    alarmRadius: 0, // seeing it does not make anyone panic
  },
  // Close, loud, confrontational. It announces itself.
  taser: {
    magSize: 2,
    ammo: 4,
    range: 140,
    cooldown: 1.6,
    reload: 1.8,
    spread: 0.03,
    noise: 320, // the crackle carries this far (muffled by walls): it attracts attention, it is not a gunshot
    seconds: [25, 40], // the effect duration: shorter than a dart
    regionScale: { head: 1, torso: 1, legs: 1, hands: 0.6 },
    witnessSeverity: 0.7,
    alarmRadius: 260, // anyone who sees it within this range is alarmed, like seeing violence
  },

  // Factions whose people let go of their weapon (and its ammunition) when they go down, as a pickup for whoever is there
  dropWeaponFactions: ["police"],

  // The unconscious state itself: normal -> unconscious -> recovering -> normal
  recovery: {
    seconds: [80, 110], // when nothing woke them (a knock-out without a stated duration)
    recoveringSeconds: 4, // the dazed moment after waking: they stand and do not react yet
  },

  // Discovery: was this body found somewhere their condition is anomalous?
  // Context is where they lie. `suspicious` contexts become a report; the others are no incident.
  contexts: {
    private: { suspicious: false }, // someone asleep in their own home
    public: { suspicious: true }, // a street, a pavement, a yard
    commercial: { suspicious: true }, // a shop floor, behind a till, a back room
    restricted: { suspicious: true }, // a vault, a security area
  },
  // Which context each kind of building gives (Establishments.js `kind`). Anything not listed is commercial.
  kindContext: { residential: "private", bank: "restricted" },
  // A template may mark rooms with `zones: [{ x, y, w, h, context }]` (relative to the building) to override this.
  // Several bodies together are suspicious wherever they are: this many within `groupRadius` of each other.
  multiple: { radius: 220, suspiciousAt: 2, extraSeverity: 0.1 },
  discoverySeverity: 0.75, // how serious a suspicious find is to whoever finds it (before the extras above)
  policeVictimSeverity: 0.95, // a downed officer found

  // What police do about it. They respond like to any local incident (Police.js tiers); these are the extras.
  police: {
    dispatchDelay: 4, // seconds on top of normal call handling before anyone is sent
    attendRange: 130, // an assigned officer this close is "at" the body
    investigateSeconds: 6, // time an officer spends there before waking them
    lingerSeconds: 75, // police stay in the area this long after the last one is woken
    perExtraBodyThreat: 1, // each body beyond the first adds this to the incident's threat (several bodies send more units)
  },
};
