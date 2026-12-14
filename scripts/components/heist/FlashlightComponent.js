// A shoulder torch's switching state. The light itself is the entity's LightSourceComponent (kind
// "flashlight", mobile); numbers are in data/heist/Lighting.js. FlashlightSystem owns `on`.
export class FlashlightComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.enabled = data.enabled ?? true; // can this one ever switch itself on
    this.on = false;
    this.wantsSince = null; // when the opposite state started being wanted (the switching delay)
  }
}
