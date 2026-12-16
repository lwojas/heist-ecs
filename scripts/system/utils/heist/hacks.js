import { hacking } from "../../../data/heist/Hacking.js";

// The hack registry. A hack is an object:
//   id, name, description
//   lineOfSight          needs a clear line from the hacker to the target (default false)
//   appliesTo(target)    false hides it entirely (it is not something this target can do right now)
//   isAvailable(target, ctx)  null if usable, or a short reason string if not ("POWER DISABLED")
//   execute(target, ctx)      does the effect through an ECS operation, and returns false if nothing happened
//   cooldown             default seconds, overridden by data/heist/Hacking.js `hacks[id].cooldown`
// ctx is { hacker, now }. Hacks never decide targeting, range, cooldown or display: HackingSystem does that for all.
const registry = new Map();

export function registerHack(def) {
  if (!def?.id || typeof def.execute !== "function") throw new Error("a hack needs an id and an execute()");
  registry.set(def.id, def);
  return def;
}

export const hackDef = (id) => registry.get(id) ?? null;
export const hackCooldown = (def) => hacking.hacks[def.id]?.cooldown ?? def.cooldown ?? 0;
