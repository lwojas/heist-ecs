export class HealthComponent {
  constructor(entity, data) {
    this.entity = entity;
    this.health = data.health;
    this.maxHealth = data.maxHealth ?? data.health;
  }
}
