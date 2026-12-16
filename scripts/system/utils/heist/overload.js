import { hacking } from "../../../data/heist/Hacking.js";
import { now } from "./world.js";

// The phone overload is not instant: the phone cooks and so does the head next to it, for `fryTime` seconds, and
// then OverloadSystem finishes them through the ordinary unattributed death (combat.js killUnattributed). Until
// then the victim is alive, stands where they are, and ActorSpriteSystem shows the "fried" frame.
// Starting it is all a hack does; nothing here kills anyone.
export const isOverloading = (target) => target.getComponent("BodyComponent")?.overloadUntil != null;

// Returns false if there is nobody to cook (dead, already cooking, or the player)
export function startOverload(target, seconds = hacking.hacks.overload_phone.fryTime) {
  const body = target.getComponent("BodyComponent");
  if (!body || body.dead || isOverloading(target) || target.hasComponent("PlayerComponent")) return false;
  body.overloadUntil = now() + seconds;
  return true;
}
