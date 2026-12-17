import { statuses } from "../../../data/heist/Status.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { law } from "../../../data/heist/Law.js";
import { now, nav, isAlive, entityManager } from "./world.js";
import { isActive } from "./status.js";
import { dist } from "./geometry.js";

const cfg = statuses.berserk;

// Someone in custody is not driven any more: the arrest wins
export const isBerserk = (entity) => isActive(entity, "berserk") && entity.getComponent("OffenderComponent")?.arrestedAt == null;

// Do they fight with the gun in their hands? Data decides who (Status.js `firearmFactions`); someone of that kind
// who has lost their gun or its ammunition falls back to the blunt instrument like everyone else.
export function usesFirearm(entity) {
  const holder = entity.getComponent("WeaponHolderComponent");
  const def = weapons[holder?.weaponId];
  if (!def || def.melee || def.placed || def.nonlethal) return false;
  if (!cfg.firearmFactions.includes(entity.getComponent("ActorComponent")?.faction)) return false;
  return !entity.getComponent("BodyComponent")?.handsDisabled && holder.mag + holder.reserve > 0;
}

// The weapon a berserk actor swings in place of whatever they hold, or null if they are not berserk or shoot
export const berserkMelee = (entity) => (isBerserk(entity) && !usesFirearm(entity) ? cfg.meleeWeapon : null);

// How much of a threat is this actor to a berserk shooter: the tiers in Status.js `priority`. The player first;
// then anyone fighting or with a weapon up (or berserk themselves); then anyone merely armed or recently
// offending; then everyone else. Only what could be seen: weapons on show, fights, behaviour.
function threatTier(target, t) {
  if (target.hasComponent("PlayerComponent") || target.hasComponent("InputComponent")) return cfg.priority.player;
  const holder = target.getComponent("WeaponHolderComponent");
  const body = target.getComponent("BodyComponent");
  const def = weapons[holder?.weaponId];
  const toolOnly = !def || def.nonlethal || def.placed;
  if (t - (body?.lastCombatAt ?? -999) < cfg.activeSeconds || isBerserk(target) || target.getComponent("MindComponent")?.state === "fight" || (holder?.raised && !toolOnly)) {
    return cfg.priority.active;
  }
  const offender = target.getComponent("OffenderComponent");
  if (!toolOnly || (offender && t - offender.lastOffenceAt < law.selfDefenceSeconds)) return cfg.priority.armed;
  return cfg.priority.other;
}

// Who a berserk actor goes for: the best-scoring actor they can reach with a clear line (all-round: a frenzy has
// no field of view, but walls still hide people). A shooter prefers real threats over bystanders, so a closer
// civilian never outranks a farther threat; a swinger just takes the nearest. Fellow officers are fair game. `currentId` is the one they are on now, who gets a little stickiness.
export function pickTarget(self, currentId, shooter) {
  const t = now();
  const pos = self.getComponent("Position");
  let best = null;
  let bestScore = -Infinity;
  for (const e of entityManager().world) {
    if (e === self || !e.hasComponent("ActorComponent") || !isAlive(e)) continue;
    if (e.getComponent("PlayerComponent")?.inVehicle || e.getComponent("OffenderComponent")?.arrestedAt != null) continue;
    const p = e.getComponent("Position");
    const d = dist(pos.x, pos.y, p.x, p.y);
    if (d > cfg.seekRange || !nav().lineClear(pos.x, pos.y, p.x, p.y)) continue;
    const score = (shooter ? threatTier(e, t) : 0) + cfg.closeness * (1 - d / cfg.seekRange) + (e.id === currentId ? cfg.stickiness : 0);
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}
