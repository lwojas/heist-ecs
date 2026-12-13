// Event names used on the "game" EventSystem by the heist systems.
export const HeistEvents = {
  // loudness is the propagation radius in world px (before wall muffling). Anything
  // that draws or reasons about how far a sound carries must read it from here.
  NOISE: "G_NOISE", // { x, y, loudness, kind, sourceId, establishmentId }
  CRIME: "G_CRIME", // { type, x, y, perpetratorId, victimId, establishmentId, severity }
  SHOT: "G_SHOT_FIRED", // { shooterId, x, y, angle, weaponId }
  AUDIO: "G_AUDIO", // { sound, x, y, sourceId }: a cue for the audio layer; never heard by the simulation
  HIT: "G_ACTOR_HIT", // { targetId, shooterId, region, damage }
  KILLED: "G_ACTOR_KILLED", // { targetId, shooterId }
  REPORT_CREATED: "G_REPORT_CREATED",
  REPORT_UPDATED: "G_REPORT_UPDATED",
  LOG: "G_LOG", // { text, kind }
  EXPLOSION: "G_EXPLOSION", // { x, y, radius, byId, bombId }: a blast went off (the visuals read this)
  BOMB_PLANTED: "G_BOMB_PLANTED", // { bombId, ownerId, x, y }
  BUILDING_DAMAGED: "G_BUILDING_DAMAGED", // { id, severity, x, y, first }: x, y is the blast it came from
  BUILDING_RECOVERED: "G_BUILDING_RECOVERED", // { id }
  AFTERMATH_CLEARED: "G_AFTERMATH_CLEARED", // { x, y, radius }: the clean-up crews finished (bodies gone)
  GAME_OVER: "G_GAME_OVER", // { reason }
};
