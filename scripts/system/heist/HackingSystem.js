import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { hacking } from "../../data/heist/Hacking.js";
import { emit, entityManager, nav, now, isAlive, log } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";
import { isWorn } from "../utils/heist/equipment.js";
import { hackDef, hackCooldown } from "../utils/heist/hacks.js";
import "../utils/heist/hackActions.js"; // registers the hacks

export const TOOL_ID = "hacking_tool";

// The hacking tool. While it is worn it finds the hackable entity under the cursor and in range, asks it which
// hacks it supports (HackableComponent), works out which of those can be used right now, and runs the one the
// player picks. It knows nothing about what any hack does: it does targeting, availability, cooldowns and
// dispatch, and a hack is whatever the registry (utils/heist/hacks.js) holds under its id.
// Hacking is silent: nothing here emits a sound or a crime.
export class HackingSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["HackerComponent", "EquipmentComponent", "Position"]); // who carries the tool
    // the manager swaps in a fresh list on the holder whenever entities change, so read `.entities` each time
    this.targetList = { name: "HackingTargets" };
    this.entityManager.registerSystem(this.targetList, ["HackableComponent", "Position"]);
  }

  update() {
    for (const hacker of this.entities) this.tick(hacker);
  }

  tick(entity) {
    const h = entity.getComponent("HackerComponent");
    const pending = h.use;
    h.use = null;
    const active = isWorn(entity, TOOL_ID) && isAlive(entity) && !entity.getComponent("PlayerComponent")?.inVehicle;
    const target = active ? this.pick(entity, h) : null;
    h.targetId = target?.id ?? null;
    h.options = target ? this.optionsFor(entity, h, target) : [];
    if (pending == null) return;
    const option = h.options[pending];
    if (option?.available) this.run(entity, h, target, option);
  }

  // The hackable nearest the cursor within pickRadius, and within range of the hacker
  pick(entity, h) {
    const at = entity.getComponent("Position");
    let best = null;
    let bestD = hacking.pickRadius;
    for (const e of this.targetList.entities) {
      if (e === entity) continue;
      const p = e.getComponent("Position");
      const d = dist(h.aimX, h.aimY, p.x, p.y);
      if (d > bestD || dist(at.x, at.y, p.x, p.y) > hacking.range) continue;
      if (e.getComponent("ActorComponent") && !isAlive(e)) continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  // Not applicable hacks are left out; applicable ones are listed, each with why it cannot be used right now
  optionsFor(entity, h, target) {
    const t = now();
    const out = [];
    for (const id of target.getComponent("HackableComponent").hacks) {
      const def = hackDef(id);
      if (!def || (def.appliesTo && !def.appliesTo(target))) continue;
      const left = Math.max(0, (h.cooldowns[id] ?? 0) - t);
      const ctx = { hacker: entity, now: t };
      let reason = null;
      if (left > 0) reason = `COOLDOWN ${Math.ceil(left)}s`;
      else if (def.lineOfSight && !this.hasLine(entity, target)) reason = "NO LINE OF SIGHT";
      else reason = def.isAvailable?.(target, ctx) ?? null;
      out.push({ id, name: def.name, description: def.description ?? "", available: reason === null, reason, cooldownLeft: left });
    }
    return out;
  }

  hasLine(entity, target) {
    const a = entity.getComponent("Position");
    const b = target.getComponent("Position");
    return nav().lineClear(a.x, a.y, b.x, b.y);
  }

  run(entity, h, target, option) {
    const def = hackDef(option.id);
    if (!def.execute(target, { hacker: entity, now: now() })) return;
    h.cooldowns[option.id] = now() + hackCooldown(def);
    emit(HeistEvents.HACK_PERFORMED, { hackId: option.id, targetId: target.id, hackerId: entity.id });
    log(`Hack: ${def.name}`, "info");
    h.options = this.optionsFor(entity, h, entityManager().getEntityById(target.id) ?? target); // show the cooldown at once
  }
}
