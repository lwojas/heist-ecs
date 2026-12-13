// Event names used on the "game" EventSystem by the heist systems.
export const HeistEvents = {
  // loudness is the propagation radius in world px (before wall muffling). Anything
  // that draws or reasons about how far a sound carries must read it from here.
  NOISE: "G_NOISE", // { x, y, loudness, kind, sourceId, establishmentId }
  CRIME: "G_CRIME", // { type, x, y, perpetratorId, victimId, establishmentId, severity }
  SHOT: "G_SHOT_FIRED", // { shooterId, x, y, angle, weaponId }
  MELEE: "G_MELEE_SWING", // { attackerId, weaponId, x, y, angle, swing, swings, duration }: presentation only
  AUDIO: "G_AUDIO", // { sound, x, y, sourceId }: a cue for the audio layer; never heard by the simulation
  HIT: "G_ACTOR_HIT", // { targetId, shooterId, region, damage }
  KILLED: "G_ACTOR_KILLED", // { targetId, shooterId }
  REPORT_CREATED: "G_REPORT_CREATED",
  REPORT_UPDATED: "G_REPORT_UPDATED",
  LOG: "G_LOG", // { text, kind }
  GAME_OVER: "G_GAME_OVER", // { reason }
};
