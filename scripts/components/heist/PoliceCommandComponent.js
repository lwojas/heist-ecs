// Police command's operational state, owned by PoliceDirectorSystem.
// PEACEFUL | INVESTIGATING | ACTIVE_INCIDENT | ACTIVE_PURSUIT | HIGH_ALERT
export class PoliceCommandComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.state = "PEACEFUL";
    this.since = 0;
    this.primaryId = null; // incident the force is concentrated on
    this.stats = { incidents: 0, assigned: 0, free: 0, carsOnRoad: 0, stationCars: 0 };
  }
}
