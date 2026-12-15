// A fixed cache of one item (Items.js), taken once with the open_item_crate interaction
export class ItemCrateComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.itemId = data.itemId ?? null;
    this.taken = false;
  }
}
