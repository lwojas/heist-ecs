// What a hacking tool may do to this entity: the ids of hacks (utils/heist/hacks.js) it supports. The tool asks
// the target "what can be done to you?" and never "what are you?", so a new kind of target is a list here.
export class HackableComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.hacks = [...(data.hacks ?? [])];
    this.label = data.label ?? null; // what the hack panel calls it, if its ActorComponent name is not enough
  }
}
