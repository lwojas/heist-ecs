import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { emit, entityManager, now, spawn } from "../utils/heist/world.js";
import { powerGroup, powerGroupEntityId } from "../utils/heist/power.js";

// Owns the state of the electrical infrastructure (PowerGroupComponent) and is the only thing that tells
// Illumination a group went on or off. It listens for DISABLE_POWER / RESTORE_POWER and does not know who
// sends them: transformers, tools, hacks and scripts all arrive as the same event. Outages end by their own
// clock.now deadline (the game's usual `...Until` convention), so a pause stretches them rather than eating them.
export class PowerSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PowerGroupComponent"]);
    this.illumination = ServiceLocator.resolve("game", "Illumination");
    for (const e of entityManager().world) for (const g of e.getComponent("LightSourceComponent")?.groups ?? []) this.ensure(g);
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.DISABLE_POWER, (ev) => this.disable(ev));
    events.on(HeistEvents.RESTORE_POWER, (ev) => this.restore(ev.groupId));
  }

  // The group's component, created on first mention so any id can be cut, even one with no lights yet
  ensure(groupId) {
    return powerGroup(groupId) ?? this.create(groupId);
  }

  create(groupId) {
    spawn("power_group", { PowerGroupComponent: { groupId } }, powerGroupEntityId(groupId));
    return powerGroup(groupId);
  }

  // Overlapping outages: the group stays dark until the latest deadline, and the newest reason is the one kept
  disable({ groupId, duration, reason = null, sourceId = null }) {
    if (groupId == null) return;
    if (duration != null && !(duration > 0)) return; // a zero or negative outage is no outage
    const p = this.ensure(groupId);
    const until = duration == null ? Infinity : now() + duration;
    p.disabledUntil = p.enabled ? until : Math.max(p.disabledUntil, until);
    p.reason = reason;
    p.sourceId = sourceId;
    this.apply(p, false);
  }

  restore(groupId) {
    const p = powerGroup(groupId);
    if (p && !p.enabled) this.apply(p, true);
  }

  apply(p, enabled) {
    const changed = p.enabled !== enabled;
    p.enabled = enabled;
    if (enabled) {
      p.disabledUntil = null;
      p.reason = null;
      p.sourceId = null;
    }
    this.illumination.setGroupPower(p.groupId, enabled);
    if (changed) emit(HeistEvents.POWER_CHANGED, { groupId: p.groupId, enabled, reason: p.reason, until: p.disabledUntil });
  }

  update() {
    const t = now();
    for (const e of this.entities) {
      const p = e.getComponent("PowerGroupComponent");
      if (!p.enabled && t >= p.disabledUntil) this.restore(p.groupId);
    }
  }
}
