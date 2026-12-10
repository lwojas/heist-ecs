export class PersonalityComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.courage = data.courage ?? 0.4;
    this.aggression = data.aggression ?? 0.2;
    this.compliance = data.compliance ?? 0.5;
    this.civic = data.civic ?? 0.5; // how likely they are to call the police
    this.weights = { ...(data.weights || {}) }; // role multipliers per reaction
  }
}
