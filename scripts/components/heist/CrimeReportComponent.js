export class CrimeReportComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.id = data.id ?? "report";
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
    this.identified = false; // police radio: suspect positively identified
    this.lastDispatchAt = 0;
    this.searchPoints = [];
    this.nextPoint = 0;
    this.questioned = []; // witness ids already interviewed
    this.cctvReviewed = false;
    this.closedAt = null;
    this.round = 0;
    // Team posture, owned by PoliceSystem.setPosture: scene | hunt | pursue | stand_down
    this.posture = "scene";
    this.postureSince = 0;
    this.hostileAt = 0; // last time an officer was hit/killed or non-police gunfire was heard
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
    this.knownOfficersDown = []; // { x, y } downed officers police know about
    this.downedOfficerIds = []; // officers of this incident who were shot or killed
    this.searchedOut = false; // every search point has been checked
    this.searchedAt = 0;
    this.demand = 0; // officers the director currently wants here (for debugging)
    this.nextReleaseAt = 0;
  }
}
