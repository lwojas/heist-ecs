import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, nav, emit, entityManager, isAlive } from "../utils/heist/world.js";
import { applyDamage } from "../utils/heist/combat.js";
import { heldDef } from "../utils/heist/loadout.js";
import { berserkMelee } from "../utils/heist/berserk.js";
import { weapons } from "../../data/heist/Weapons.js";

// Close combat for everyone: whoever sets AimComponent.wantsMelee swings what they hold (bare hands when
// they hold nothing). A swing hits whoever is in a small box in front of the attacker at the moment the
// blade or fist lands. Melee makes no NOISE, so nothing hears it; it only emits AUDIO cues (for the
// audio layer); the swing is drawn as character frames (meleePose.js). Harm done is a crime like any other (applyDamage).
export class MeleeSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["WeaponHolderComponent", "AimComponent", "Position", "ActorComponent"]);
  }

  update(dt) {
    const t = now();
    for (const attacker of this.entities) {
      const holder = attacker.getComponent("WeaponHolderComponent");
      const aim = attacker.getComponent("AimComponent");
      if (holder.melee && !isAlive(attacker)) holder.melee = null;
      if (holder.melee) {
        this.advance(attacker, holder, aim, dt);
        continue;
      }
      const def = berserkMelee(attacker) ? weapons[berserkMelee(attacker)] : heldDef(holder); // a berserk swinger uses the blunt instrument, whatever is in hand
      if (!aim.wantsMelee || !def?.melee || !isAlive(attacker) || holder.cooldown > 0) continue;
      if (attacker.getComponent("BodyComponent")?.handsDisabled) continue;
      this.begin(attacker, holder, aim, def, t);
    }
  }

  begin(attacker, holder, aim, def, t) {
    holder.melee = { weaponId: berserkMelee(attacker) ?? holder.weaponId ?? "fists", t: 0, swing: -1, hit: Array(def.swings).fill(false) };
    holder.cooldown = def.swings * def.swingTime + def.cooldown;
    holder.raised = true;
    holder.raisedUntil = t + def.swings * def.swingTime + 0.6;
    const body = attacker.getComponent("BodyComponent");
    if (body) body.lastCombatAt = t;
    this.advance(attacker, holder, aim, 0);
  }

  advance(attacker, holder, aim, dt) {
    const state = holder.melee;
    const def = heldDef({ weaponId: state.weaponId === "fists" ? null : state.weaponId });
    state.t += dt;
    const pos = attacker.getComponent("Position");
    const swing = Math.min(def.swings - 1, Math.floor(state.t / def.swingTime));
    if (swing > state.swing) {
      state.swing = swing;
      emit(HeistEvents.AUDIO, { sound: def.sounds?.swing, x: pos.x, y: pos.y, sourceId: attacker.id });
    }
    const landed = (state.t - swing * def.swingTime) / def.swingTime >= def.hitAt;
    if (landed && !state.hit[swing]) {
      state.hit[swing] = true;
      this.strike(attacker, aim, def);
    }
    if (state.t >= def.swings * def.swingTime) holder.melee = null;
  }

  // Everyone alive inside the hitbox, with nothing solid between them and the attacker
  strike(attacker, aim, def) {
    const pos = attacker.getComponent("Position");
    const dx = Math.cos(aim.angle);
    const dy = Math.sin(aim.angle);
    for (const target of [...entityManager().world]) {
      if (target === attacker || !target.hasComponent("ActorComponent") || !isAlive(target)) continue;
      const tp = target.getComponent("Position");
      const radius = target.getComponent("ActorComponent").radius;
      const rx = tp.x - pos.x;
      const ry = tp.y - pos.y;
      const along = rx * dx + ry * dy;
      const across = Math.abs(rx * -dy + ry * dx);
      if (along < 0 || along > def.reach + radius || across > def.halfWidth + radius * 0.5) continue;
      if (!nav().lineClear(pos.x, pos.y, tp.x, tp.y)) continue;
      const faction = target.getComponent("ActorComponent").faction;
      applyDamage(target, attacker, "torso", def.damageVs?.[faction] ?? def.damage);
      emit(HeistEvents.AUDIO, { sound: def.sounds?.hit, x: tp.x, y: tp.y, sourceId: attacker.id });
    }
  }
}
