// Timed effects on an actor: { [name]: { until, since, byId } }. Data only: the names and numbers are in
// data/heist/Status.js, applying one is utils/heist/status.js, and StatusSystem removes it when `until` passes.
// A status that needs scratch state (a chosen target, say) keeps it on its own entry.
export class StatusComponent {
  constructor(entity) {
    this.entity = entity;
    this.effects = {};
  }
}
