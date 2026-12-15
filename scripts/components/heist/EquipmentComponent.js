// What an actor owns and wears (items from Items.js). `worn` maps a slot to the item in it.
// Change it through utils/heist/equipment.js, which keeps one item per slot.
export class EquipmentComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.owned = [...(data.owned ?? [])];
    this.worn = { ...(data.worn ?? {}) };
  }
}
