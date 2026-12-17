import { System } from "../System.js";
import { statuses } from "../../data/heist/Status.js";
import { weapons } from "../../data/heist/Weapons.js";
import { now, isAlive, entityManager, nav } from "../utils/heist/world.js";
import { statusOf } from "../utils/heist/status.js";
import { usesFirearm, pickTarget } from "../utils/heist/berserk.js";
import { setGoal, stopMoving, faceToward } from "../utils/heist/pathing.js";
import { dist, angleTo } from "../utils/heist/geometry.js";

const cfg = statuses.berserk;

// What a berserk actor does (the `berserk` status, applied by the berserk dart; data/heist/Status.js). While it lasts
// this is the only thing steering them: ReactionSystem, BehaviourSystem and PoliceSystem skip them, so panic, calls,
// investigation and patrol cannot take over, and none of their own state is touched (mind.state, police mode and
// report stay as they were). When the status ends those systems simply resume. Nothing is remembered or recovered.
//   firearm users (officers) stand off and shoot, melee users close in and swing the blunt instrument (MeleeSystem
//   swaps it in; see utils/heist/berserk.js). It runs just before PathFollowSystem so its goals are walked this tick.
export class BerserkSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["StatusComponent", "ActorComponent", "Position", "WeaponHolderComponent", "AimComponent", "MoveComponent", "PathFollowComponent"]);
  }

  update() {
    const t = now();
    for (const e of this.entities) {
      const status = statusOf(e, "berserk");
      if (!status || !isAlive(e)) continue; // dead or out cold: nothing to drive
      this.drive(e, status, t);
    }
  }

  drive(e, status, t) {
    const holder = e.getComponent("WeaponHolderComponent");
    const aim = e.getComponent("AimComponent");
    const mind = e.getComponent("MindComponent");
    const shooter = usesFirearm(e);
    aim.wantsFire = false;
    aim.wantsMelee = false;
    holder.raised = shooter;
    if (mind) mind.handsUp = false;
    const label = e.getComponent("LabelComponent");
    if (label) label.text = "BERSERK";

    if (t >= (status.retargetAt ?? 0)) {
      const was = status.targetId;
      status.targetId = pickTarget(e, was, shooter)?.id ?? null;
      status.retargetAt = t + cfg.retargetSeconds;
      if (status.targetId !== was) status.targetSince = t;
    }
    const target = status.targetId ? entityManager().getEntityById(status.targetId) : null;
    if (!target || !isAlive(target)) {
      status.targetId = null;
      status.retargetAt = 0; // look again next tick
      stopMoving(e);
      return;
    }

    const pos = e.getComponent("Position");
    const tp = target.getComponent("Position");
    const d = dist(pos.x, pos.y, tp.x, tp.y);
    const angle = angleTo(pos.x, pos.y, tp.x, tp.y);
    aim.angle = angle;
    faceToward(e, tp.x, tp.y);

    if (shooter) {
      const range = weapons[holder.weaponId].range;
      if (t - status.targetSince > cfg.fireAfter && d < range * 0.85 && nav().lineClear(pos.x, pos.y, tp.x, tp.y)) aim.wantsFire = true;
      if (d > cfg.holdRange) setGoal(e, tp.x, tp.y, true);
      else stopMoving(e);
      return;
    }
    const club = weapons[cfg.meleeWeapon];
    const radius = target.getComponent("ActorComponent").radius;
    if (d < club.reach + radius - 4) {
      aim.wantsMelee = true;
      stopMoving(e);
    } else setGoal(e, tp.x, tp.y, true);
  }
}
