import { traders } from "../../data/heist/Traders.js";

// A trader's shelf. `stock` is what is left of each offer (by offer id), full unless told otherwise; the rest of
// the numbers are in data/heist/Traders.js. `restockAt` is the sim time everything comes back, or null while the
// shelf is full.
export class TraderComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.traderId = data.traderId ?? "black_market";
    this.stock = structuredClone(data.stock ?? Object.fromEntries(traders[this.traderId].offers.map((o) => [o.id, o.stock])));
    this.restockAt = data.restockAt ?? null;
    this.home = data.home ? { ...data.home } : null; // where they stand, and where a replacement will
    this.vacantFor = 0; // sim seconds this trader has been down while the player was away
  }
}
