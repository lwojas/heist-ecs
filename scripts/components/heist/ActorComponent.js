export class ActorComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.role = data.role ?? "customer";
    this.faction = data.faction ?? "civilian"; // player | civilian | police
    this.name = data.name ?? "NPC";
    this.radius = data.radius ?? 9;
    this.staff = data.staff ?? false;
    this.phone = data.phone ?? false;
  }
}
