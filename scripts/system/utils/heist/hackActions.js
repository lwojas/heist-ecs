import { registerHack } from "./hacks.js";
import { hacking } from "../../../data/heist/Hacking.js";
import { PowerReason } from "../../../data/heist/Power.js";
import { TargetAction, performTargetAction, canPerform } from "./targetActions.js";
import { isPowered, switchGroups } from "./power.js";
import { startOverload, isOverloading } from "./overload.js";
import { isAlive } from "./world.js";

// The hacks. Each does its effect through an existing ECS operation and touches nothing else: no lights, no power
// groups, no health. Adding one is a registerHack here plus its id on the targets that support it.

registerHack({
  id: "disable_power",
  name: "Disable Power",
  description: "Cut power to connected buildings",
  appliesTo: (target) => canPerform(target, TargetAction.DISABLE_POWER),
  isAvailable(target) {
    if (target.getComponent("PowerSwitchComponent")?.destroyed) return "WRECKED";
    return switchGroups(target).every((g) => !isPowered(g)) ? "POWER DISABLED" : null;
  },
  execute: (target, { hacker }) =>
    performTargetAction(target, TargetAction.DISABLE_POWER, {
      reason: PowerReason.HACKED,
      duration: hacking.hacks.disable_power.duration ?? undefined,
      sourceId: hacker.id,
    }),
});

registerHack({
  id: "overload_phone",
  name: "Overload Phone",
  description: "Kill target remotely",
  lineOfSight: true,
  appliesTo: (target) => isAlive(target) && !isOverloading(target) && !!target.getComponent("ActorComponent")?.phone,
  isAvailable: () => null,
  // The phone cooks them for a moment (the fried frame), then OverloadSystem kills them unattributed: no shooter,
  // no crime event, no sound. The body is found like any other.
  execute: (target) => startOverload(target),
});
