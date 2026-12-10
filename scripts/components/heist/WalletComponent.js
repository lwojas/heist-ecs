export class WalletComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.cash = data.cash ?? 0;
    this.banked = data.banked ?? 0;
  }
}
