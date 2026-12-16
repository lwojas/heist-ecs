import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { power, PowerReason } from "../../../data/heist/Power.js";
import { emit, entityManager, log } from "./world.js";

// The API every mechanism uses to change power: a transformer shot out, a tool, a hack, a script. They ask,
// PowerSystem decides, and the lighting follows. Nothing here (or in a mechanism) may touch a light.

// Cut a group's power. `duration` is seconds of outage; omit it to stay off until restorePowerGroup.
export function disablePowerGroup(groupId, duration, reason, sourceId = null) {
  emit(HeistEvents.DISABLE_POWER, { groupId, duration, reason, sourceId });
}

export function restorePowerGroup(groupId) {
  emit(HeistEvents.RESTORE_POWER, { groupId });
}

export const powerGroupEntityId = (groupId) => `power_${groupId}`;

// The PowerGroupComponent of a group, or undefined if nothing has registered it
export function powerGroup(groupId) {
  return entityManager().getEntityById(powerGroupEntityId(groupId))?.getComponent("PowerGroupComponent");
}

export const isPowered = (groupId) => powerGroup(groupId)?.enabled !== false;

// The groups a power box feeds (its PowerSwitchComponent, or the interactable's data for a hand-made breaker)
export function switchGroups(entity) {
  const groups = entity.getComponent("PowerSwitchComponent")?.groupIds;
  return groups?.length ? groups : [entity.getComponent("InteractableComponent")?.data.groupId].filter((g) => g != null);
}

// Damage to a power box (a bullet). Wrecking it is a fact about the box; the outage that follows is asked
// for like any other, so the lighting never learns a transformer was involved.
export function damageTransformer(box, damage, sourceId = null) {
  const sw = box.getComponent("PowerSwitchComponent");
  const health = box.getComponent("HealthComponent");
  if (!sw || !health || sw.destroyed) return;
  health.health -= damage;
  if (health.health > 0) return;
  sw.destroyed = true;
  const inter = box.getComponent("InteractableComponent");
  if (inter) inter.enabled = false; // a wreck cannot be worked
  const seconds = power.outageSeconds[PowerReason.TRANSFORMER_DESTROYED];
  for (const g of switchGroups(box)) disablePowerGroup(g, seconds, PowerReason.TRANSFORMER_DESTROYED, sourceId ?? box.id);
  log("Transformer destroyed", "combat");
}
