export class PickupItemComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.item = structuredClone(data.item ?? { kind: "cash", amount: 0 });
  }
}
