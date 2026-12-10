export class InteractableComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.action = data.action ?? "none";
    this.prompt = data.prompt ?? "INTERACT";
    this.range = data.range ?? 48;
    this.holdTime = data.holdTime ?? 0;
    this.enabled = data.enabled ?? true;
    this.data = structuredClone(data.data ?? {});
  }
}
