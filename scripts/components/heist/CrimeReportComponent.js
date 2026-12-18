export class CrimeReportComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.id = data.id ?? "report";
    this.processed = {}; // casualty id -> when police dealt with the body (BodyScenesSystem)
    this.casualties = {}; // known dead, by id (or place): the berserk actor each belongs to, or null (see incidents.js isAftermath)
    this.crimeType = data.crimeType ?? "unknown";
    this.location = data.location ?? null; // where the caller says it happened
    this.lastKnown = data.lastKnown ?? null; // { x, y, t } best guess at the suspect
    this.suspectTags = [...(data.suspectTags ?? [])];
    this.weaponId = data.weaponId ?? null;
    this.vehicleId = data.vehicleId ?? null;
    this.establishmentId = data.establishmentId ?? null;
    this.source = data.source ?? "witness";
    this.createdAt = data.createdAt ?? 0;
    this.updatedAt = data.createdAt ?? 0;
    this.status = "open"; // open | closed
    this.searchRadius = data.searchRadius ?? 180;
    this.unitsSent = 0;
    this.nextDispatchAt = data.nextDispatchAt ?? 0;
    this.severity = data.severity ?? 0.5;
    this.suspectId = null; // the entity police have identified as responsible (null: unknown)
    this.lastDispatchAt = 0;
    this.searchPoints = [];
    this.nextPoint = 0;
    this.questioned = []; // witness ids already interviewed
    this.cctvReviewed = false;
    this.closedAt = null;
    this.round = 0;
    // Team posture, owned by PoliceSystem.setPosture: scene | hunt | pursue | stand_down
    this.posture = "scene";
    this.postureSince = -1; // (before time 0, so a first event at time 0 still counts as newer)
    this.hostileAt = -999; // last time an officer was hit/killed or non-police gunfire was heard
    this.lastContactAt = -999; // last time any officer had line of sight on the player
    this.corroborations = 0; // repeat calls that added nothing new
    this.urgency = 0; // 0..1, rises with corroboration; units on scene zero in faster
    this.leads = []; // { x, y, t, kind } evidence of where the carnage moved
    this.pointsFor = -1; // lead time the current search points were built from
    this.searchedInteriors = []; // establishment ids whose interior points were already queued
    // Incident state. Knowledge (crime / described / identified / located) is derived, never stored
    this.track = null; // { x, y, t, vx, vy, speed, heading, vehicleId, inVehicle } best intel on the suspect
    this.phase = "fresh"; // fresh | investigating | stale | resolved, owned by PoliceDirectorSystem
    this.knownBodies = []; // { x, y } casualties police know about
    this.knownUnconscious = []; // { id, x, y, wokenAt } people found out cold; several raise the threat, all woken lets it close
    this.knownOfficersDown = []; // { x, y } downed officers police know about
    this.downedOfficerIds = []; // officers of this incident who were shot or killed
    this.homicide = false; // a death is known (set once, never cleared)
    this.dangerous = false; // the suspect has killed, shot at police or been seen armed: officers may shoot
    this.mergedInto = null; // the manhunt this incident was folded into
    this.searchedOut = false; // every search point has been checked
    this.searchedAt = 0;
    this.demand = 0; // officers the director currently wants here (for debugging)
    this.nextReleaseAt = 0;
  }

  // Police know who they are looking for. Derived, so it can never disagree with `suspectId`.
  get identified() {
    return this.suspectId !== null;
  }
}
