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
  KNOCKED_OUT: "G_ACTOR_KNOCKED_OUT", // { targetId, shooterId, cause: "dart" | "taser" }: put to sleep, not hurt
  BODY_PROCESSED: "G_BODY_PROCESSED", // { x, y }: police replaced a body with a chalk outline (the blood under it is cleaned up)
  STATUS_APPLIED: "G_STATUS_APPLIED", // { targetId, byId, status, until }: a timed status began, or was reset to full length
  STATUS_ENDED: "G_STATUS_ENDED", // { targetId, status }: it ran out
  WOKE: "G_ACTOR_WOKE", // { targetId, byId }: came round (byId is who woke them, null if on their own)
  REPORT_CREATED: "G_REPORT_CREATED",
  REPORT_UPDATED: "G_REPORT_UPDATED",
  EQUIPMENT_CHANGED: "G_EQUIPMENT_CHANGED", // { entityId, itemId, worn }
  LOG: "G_LOG", // { text, kind }
  EXPLOSION: "G_EXPLOSION", // { x, y, radius, byId, bombId }: a blast went off (the visuals read this)
  BOMB_PLANTED: "G_BOMB_PLANTED", // { bombId, ownerId, x, y }
  BUILDING_DAMAGED: "G_BUILDING_DAMAGED", // { id, severity, x, y, first }: x, y is the blast it came from
  BUILDING_RECOVERED: "G_BUILDING_RECOVERED", // { id }
  LOCATION_DEPLETED: "G_LOCATION_DEPLETED", // { id }: something was taken from, or someone removed from, a location
  LOCATION_RECOVERED: "G_LOCATION_RECOVERED", // { id }: it is fully back in business (never shown to the player)
  AFTERMATH_CLEARED: "G_AFTERMATH_CLEARED", // { x, y, radius }: the clean-up crews finished (bodies gone)
  // Facts the economy reports; the mission system decides what they mean
  MONEY_STOLEN: "G_MONEY_STOLEN", // { actorId, amount, source }: cash came into an actor's hands from loot
  MONEY_SPENT: "G_MONEY_SPENT", // { actorId, amount, source }: cash left an actor's hands on something bought
  // Mission lifecycle (emitted by the mission manager, observed by HUD / progression)
  MISSION_STARTED: "G_MISSION_STARTED", // { id, category, giver }
  OBJECTIVE_STARTED: "G_OBJECTIVE_STARTED", // { missionId, objectiveId }
  OBJECTIVE_PROGRESS: "G_OBJECTIVE_PROGRESS", // { missionId, objectiveId, current, target }
  OBJECTIVE_COMPLETED: "G_OBJECTIVE_COMPLETED", // { missionId, objectiveId }
  MISSION_COMPLETED: "G_MISSION_COMPLETED", // { id, category, giver }
  MISSION_FAILED: "G_MISSION_FAILED", // { id, category, giver }
  MISSION_CANCELLED: "G_MISSION_CANCELLED", // { id, category, giver }
  // Narrative presentation: requests in, dismissals out. Presentation never touches mission state.
  NARRATIVE_MESSAGE: "G_NARRATIVE_MESSAGE_REQUESTED", // { id, speaker, text, icon, duration, dismiss, queue }
  NARRATIVE_CARD: "G_NARRATIVE_CARD_REQUESTED", // { id, image, title, text, speaker, dismiss, duration }
  NARRATIVE_DISMISSED: "G_NARRATIVE_DISMISSED", // { id, kind: "message" | "card", reason }
  // Power: mechanisms request, PowerSystem answers. Lighting only ever reads the resulting state.
  DISABLE_POWER: "G_DISABLE_POWER", // { groupId, duration, reason, sourceId }: duration in seconds, omitted = until restored
  RESTORE_POWER: "G_RESTORE_POWER", // { groupId }
  POWER_CHANGED: "G_POWER_CHANGED", // { groupId, enabled, reason, until }: after a group actually went on or off
  HACK_PERFORMED: "G_HACK_PERFORMED", // { hackId, targetId, hackerId }: a hack ran. Carries no position: hacking makes no sound
  GAME_OVER: "G_GAME_OVER", // { reason }
};
