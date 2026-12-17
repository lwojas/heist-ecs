import { statuses } from "../../../data/heist/Status.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { OffenderComponent } from "../../../components/heist/OffenderComponent.js";
import { now, emit, isAlive } from "./world.js";

// Timed status effects (data/heist/Status.js). Applying one never changes what the target "is": the systems that
// read a status override behaviour while it lasts, and when it is gone the normal simulation carries on.

export const statusOf = (entity, name) => {
  const s = entity.getComponent("StatusComponent")?.effects[name];
  return s && s.until > now() ? s : null;
};

// Active and in a state to act on: dead or out cold means the status is irrelevant, not that it ended
export const isActive = (entity, name) => !!statusOf(entity, name) && isAlive(entity);

// Starts a status, or resets it to full length if the target already has it. The player is never affected
// (AGENTS.md balance rule); neither is anyone dead or out cold. Returns whether it took.
export function applyStatus(target, name, byId = null, seconds = statuses[name]?.seconds) {
  const comp = target.getComponent("StatusComponent");
  if (!comp || !seconds || !isAlive(target) || target.hasComponent("PlayerComponent") || target.hasComponent("InputComponent")) return false;
  if (statuses[name].offender && !target.hasComponent("OffenderComponent")) target.addComponent(new OffenderComponent(target), {});
  const t = now();
  const current = comp.effects[name];
  if (current && current.until > t) {
    current.until = t + seconds;
    current.byId = byId;
  } else comp.effects[name] = { since: t, until: t + seconds, byId };
  emit(HeistEvents.STATUS_APPLIED, { targetId: target.id, byId, status: name, until: t + seconds });
  return true;
}

export function clearStatus(target, name) {
  const comp = target.getComponent("StatusComponent");
  if (comp?.effects[name]) delete comp.effects[name];
}
