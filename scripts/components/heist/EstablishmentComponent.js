export class EstablishmentComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.id = data.id ?? "est";
    this.template = data.template ?? "";
    this.kind = data.kind ?? "shop";
    this.name = data.name ?? "BUILDING";
    this.bounds = data.bounds ? { ...data.bounds } : { x: 0, y: 0, w: 0, h: 0 };
    this.exits = structuredClone(data.exits ?? []);
    this.staffIds = [];
    this.alarmIds = [];
    this.cctvIds = [];
    this.playerInside = false;
  }
}
