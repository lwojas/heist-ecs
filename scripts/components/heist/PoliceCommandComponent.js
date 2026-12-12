// Police command's operational state, owned by PoliceDirectorSystem.
// PEACEFUL | INVESTIGATING | ACTIVE_INCIDENT | ACTIVE_PURSUIT | HIGH_ALERT
export class PoliceCommandComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.state = "PEACEFUL";
    this.since = 0;
    this.primaryId = null; // incident the force is concentrated on
    // Deployment bookkeeping: why more cars are out than the baseline
    this.homicideIds = []; // incidents that have become homicides, in order
    this.firstInvestigated = false; // the first homicide's investigation has ended
    this.extraCars = 0; // cars beyond the baseline that command has called out
    this.downCounted = 0; // officers killed so far that have already been answered with a car
    this.targetCars = 0; // cars command wants out on the map right now
    this.calmSince = null;
    this.stats = { incidents: 0, assigned: 0, free: 0, carsOnRoad: 0, stationCars: 0 };
  }
}
