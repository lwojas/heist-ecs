import { power } from "../../../data/heist/Power.js";
import { disablePowerGroup, switchGroups } from "./power.js";

// The seam between a target, what can be done to it, and whatever the player does it with.
//   target     an entity with TargetActionsComponent listing the actions it offers (a transformer: DISABLE_POWER)
//   action     a name in TargetAction, turned here into the ECS-level request for it (DISABLE_POWER -> DisablePowerGroup)
//   mechanism  a tool, a hack, a button: it calls performTargetAction and nothing else. It never touches the
//              state the action changes, so it cannot get that wrong and needs no change when an action is added.
// A new action is one name here, one handler, and an entry on the targets that offer it.
export const TargetAction = Object.freeze({
  DISABLE_POWER: "DISABLE_POWER",
});

// Each handler gets the target and { reason, duration, sourceId } and returns whether it did anything.
// `duration` falls back to the outage length configured for the reason (data/heist/Power.js).
const handlers = {
  [TargetAction.DISABLE_POWER](target, { reason, duration, sourceId }) {
    if (target.getComponent("PowerSwitchComponent")?.destroyed) return false; // a wreck: nothing left to work
    const groups = switchGroups(target);
    if (!groups.length) return false;
    const seconds = duration ?? power.outageSeconds[reason];
    for (const g of groups) disablePowerGroup(g, seconds, reason, sourceId ?? target.id);
    return true;
  },
};

export const availableActions = (target) => target.getComponent("TargetActionsComponent")?.actions ?? [];

export const canPerform = (target, action) => availableActions(target).includes(action);

// Ask for `action` on `target`. `reason` is the PowerReason (or the reason of whatever the action concerns) of
// the mechanism asking. Returns false if the target does not offer it or it cannot be done now.
export function performTargetAction(target, action, ctx = {}) {
  if (!canPerform(target, action)) return false;
  return handlers[action]?.(target, ctx) ?? false;
}
