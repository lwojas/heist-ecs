// An unsolved crime with a face to it. Filed when police recover footage of an actor committing a
// crime (see PoliceSystem.reviewCCTV). It outlives the incident it came from: when that closes, the
// description is forgotten but this stays, so police who later *see* the person recognise them.
// Nothing here is about the player; `suspectId` is whichever actor was filmed.
export class CaseFileComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.suspectId = data.suspectId ?? null; // the actor in the footage
    this.crimeType = data.crimeType ?? "unknown";
    this.location = data.location ?? null; // where the crime happened
    this.establishmentId = data.establishmentId ?? null;
    this.severity = data.severity ?? 0.5;
    this.tags = [...(data.tags ?? [])]; // what they looked like on the footage
    this.weaponId = data.weaponId ?? null;
    this.vehicleId = data.vehicleId ?? null;
    this.dangerous = data.dangerous ?? false; // seen armed on the footage
    this.filedAt = data.filedAt ?? 0;
    this.expiresAt = data.expiresAt ?? 0;
    this.spent = false; // it has already led to a manhunt: new footage is needed to file another
  }
}
