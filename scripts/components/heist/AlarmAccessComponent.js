export class AlarmAccessComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? null; // button | radio | null (phone comes from ActorComponent)
    this.alarmId = data.alarmId ?? null;
    this.reach = data.reach ?? 70;
  }
}
