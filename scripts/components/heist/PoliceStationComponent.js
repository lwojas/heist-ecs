// The station as a resource pool: extra cars it can send out and take back.
export class PoliceStationComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.name = data.name ?? "PRECINCT";
    this.capacity = data.capacity ?? 4;
    this.cars = data.cars ?? this.capacity; // cars available to dispatch
    this.offline = false; // the building is damaged: nothing leaves until it reopens
    this.nextRestockAt = 0;
    this.nextDispatchAt = 0;
    this.nextRecallAt = 0;
  }
}
