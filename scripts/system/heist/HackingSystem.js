import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { hacking } from "../../data/heist/Hacking.js";
import { emit, clock, entityManager, nav, now, isAlive, log } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";
import { owns } from "../utils/heist/equipment.js";
import { hackDef, hackCooldown } from "../utils/heist/hacks.js";
import { panelLayout, panelContains, rowAt } from "../utils/heist/hackPanel.js";
import "../utils/heist/hackActions.js"; // registers the hacks

export const TOOL_ID = "hacking_tool";

// Hack Mode: a temporary input context entered with H by anyone who has the hacking tool. Time slows
// (`hacking.timeScale`), every hackable in range is marked, and the one under the cursor shows its hacks. A click
// on one of them uses it and ends the mode; H, Escape or the secondary button leaves without doing anything.
// While it is on, the primary button belongs to the mode and never reaches the weapon, and for as long as the
// click that ended it stays down. Movement is untouched.
//
// This system does targeting, availability, cooldowns and dispatch, and knows nothing about what any hack does:
// it asks each target for its hacks (HackableComponent) and runs whatever the registry holds under that id.
// Hacking is silent: nothing here emits a sound or a crime. It runs after input and before anything that acts on
// the weapon intents it clears.
export class HackingSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["HackerComponent", "EquipmentComponent", "Position", "AimComponent"]); // who carries the tool
    // the manager swaps in a fresh list on the holder whenever entities change, so read `.entities` each time
    this.targetList = { name: "HackingTargets" };
    this.entityManager.registerSystem(this.targetList, ["HackableComponent", "Position"]);
  }

  update() {
    for (const hacker of this.entities) this.tick(hacker);
  }

  tick(entity) {
    const h = entity.getComponent("HackerComponent");
    const toggle = h.wantsToggle;
    const cancel = h.wantsCancel;
    h.wantsToggle = h.wantsCancel = false;
    const click = h.pointerDown && !h.prevDown;
    h.prevDown = h.pointerDown;

    const able = isAlive(entity) && !entity.getComponent("PlayerComponent")?.inVehicle;
    if (h.active && (!able || toggle || cancel)) this.leave(entity, h);
    else if (!h.active && toggle) this.enter(entity, h, able);
    if (h.fireLocked && !h.pointerDown) h.fireLocked = false;

    if (!h.active) {
      if (h.fireLocked) this.holdFire(entity);
      return;
    }
    clock().scale = hacking.timeScale; // held every tick: the mode owns the speed of time while it lasts
    this.holdFire(entity);
    const row = this.aim(entity, h);
    if (click) this.click(entity, h, row);
  }

  enter(entity, h, able) {
    if (!owns(entity, TOOL_ID)) {
      log("You don't have the hacking tool", "info");
      return;
    }
    if (!able) return;
    const precision = entity.getComponent("PrecisionComponent");
    if (precision) precision.active = false; // one slow-motion mode at a time
    h.active = true;
    h.targetId = null;
    h.hoverOption = null;
    h.feedback = null;
  }

  leave(entity, h) {
    h.active = false;
    h.fireLocked = h.pointerDown; // a click still held must not fire
    h.candidates = [];
    h.targetId = null;
    h.options = [];
    h.hoverOption = null;
    h.feedback = null;
    clock().scale = 1;
  }

  // The primary button belongs to the mode, not the weapon
  holdFire(entity) {
    const aim = entity.getComponent("AimComponent");
    const holder = entity.getComponent("WeaponHolderComponent");
    aim.wantsFire = false;
    aim.wantsMelee = false;
    if (holder) {
      holder.raised = false;
      holder.raisedUntil = Math.min(holder.raisedUntil ?? 0, now());
    }
  }

  // What is hackable around the player, and which of it the cursor is on. Returns the row of the action list the
  // cursor is over, if it is over one.
  aim(entity, h) {
    const at = entity.getComponent("Position");
    h.candidates = [];
    for (const e of this.targetList.entities) {
      if (e === entity) continue;
      const p = e.getComponent("Position");
      if (dist(at.x, at.y, p.x, p.y) > hacking.range) continue;
      if (e.getComponent("ActorComponent") && !isAlive(e)) continue;
      const options = this.optionsFor(entity, h, e);
      if (options.length) h.candidates.push({ id: e.id, options });
    }
    // The target nearest the cursor, within reach of it
    let nearest = null;
    let nearestD = hacking.pickRadius;
    for (const c of h.candidates) {
      const p = entityManager().getEntityById(c.id).getComponent("Position");
      const d = dist(h.aimX, h.aimY, p.x, p.y);
      if (d <= nearestD) {
        nearest = c;
        nearestD = d;
      }
    }
    let hover = nearest;
    let row = null;
    // The cursor on the list beside the target it already had keeps that target, so the list can be reached,
    // unless the cursor is right on top of some other target
    const previous = h.candidates.find((c) => c.id === h.targetId);
    if (previous && !(nearest && nearest !== previous && nearestD < hacking.pickRadius / 2)) {
      const layout = panelLayout(entityManager().getEntityById(previous.id).getComponent("Position"), previous.options.length);
      if (panelContains(layout, h.aimX, h.aimY)) {
        hover = previous;
        row = rowAt(layout, h.aimX, h.aimY);
      }
    }
    if ((hover?.id ?? null) !== h.targetId) h.feedback = null;
    h.targetId = hover?.id ?? null;
    h.options = hover?.options ?? [];
    h.hoverOption = row ?? (hover?.options.length === 1 ? 0 : null);
    return row;
  }

  // A click uses the hack under it: a row of the list, or the target itself when it has just the one
  click(entity, h, row) {
    const target = h.targetId ? entityManager().getEntityById(h.targetId) : null;
    if (!target) return;
    const option = row != null ? h.options[row] : h.options.length === 1 ? h.options[0] : null;
    if (!option) return;
    if (!option.available) {
      h.feedback = option.reason;
      return;
    }
    const def = hackDef(option.id);
    if (!def.execute(target, { hacker: entity, now: now() })) {
      h.feedback = "FAILED";
      return;
    }
    h.cooldowns[option.id] = now() + hackCooldown(def);
    emit(HeistEvents.HACK_PERFORMED, { hackId: option.id, targetId: target.id, hackerId: entity.id });
    log(`Hack: ${def.name}`, "info");
    this.leave(entity, h);
  }

  // Not applicable hacks are left out; applicable ones are listed, each with why it cannot be used right now
  optionsFor(entity, h, target) {
    const t = now();
    const out = [];
    for (const id of target.getComponent("HackableComponent").hacks) {
      const def = hackDef(id);
      if (!def || (def.appliesTo && !def.appliesTo(target))) continue;
      const left = Math.max(0, (h.cooldowns[id] ?? 0) - t);
      let reason = null;
      if (left > 0) reason = `COOLDOWN ${Math.ceil(left)}s`;
      else if (def.lineOfSight && !this.hasLine(entity, target)) reason = "NO LINE OF SIGHT";
      else reason = def.isAvailable?.(target, { hacker: entity, now: t }) ?? null;
      out.push({ id, name: def.name, description: def.description ?? "", available: reason === null, reason, cooldownLeft: left });
    }
    return out;
  }

  hasLine(entity, target) {
    const a = entity.getComponent("Position");
    const b = target.getComponent("Position");
    return nav().lineClear(a.x, a.y, b.x, b.y);
  }
}
