export class LootComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "cash"; // cash | valuable
    this.name = data.name ?? "LOOT";
    this.amount = data.amount ?? 0;
    this.capacity = data.capacity ?? this.amount; // what a full recovery brings it back to
    this.renewable = data.renewable ?? "cash"; // cash | stock | unique (unique never comes back); see data/heist/Recovery.js
    this.taken = false;
    this.takeTime = data.takeTime ?? 1.5;
    this.noise = data.noise ?? 0;
    this.guard = data.guard ?? "staff"; // staff: blocked while attentive staff can see you
    this.establishmentId = data.establishmentId ?? null;
  }
}
