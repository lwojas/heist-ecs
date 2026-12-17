import { weapons } from "../../../data/heist/Weapons.js";

// Which character frame a holder shows for melee: the stage of the swing in progress (each swing has a
// wind-up frame until the blow lands, then a strike frame, listed in the weapon's `poses`), or the
// weapon's `heldPose` while it is just carried. Null means no melee frame: use the normal pose.
export function meleePose(holder) {
  const def = weapons[holder.melee?.weaponId ?? holder.weaponId ?? "fists"];
  if (!def?.melee) return null;
  const swing = holder.melee;
  if (!swing || !def.poses) return def.heldPose ?? null;
  const i = Math.min(def.poses.length - 1, Math.max(0, swing.swing));
  const progress = (swing.t - i * def.swingTime) / def.swingTime;
  const [wind, strike] = def.poses[i];
  return progress < def.hitAt ? wind : strike;
}
