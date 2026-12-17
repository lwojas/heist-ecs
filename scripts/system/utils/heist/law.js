import { law } from "../../../data/heist/Law.js";
import { now } from "./world.js";
import { isActive } from "./status.js";

// Is harm done by `shooter` to `target` lawful? A crime is only emitted when it is not.
// Decided from data and component state, never from who the shooter is:
//   - no shooter (a fall, an explosion handled elsewhere) is nobody's crime
//   - factions in `law.lawfulFactions` (police) act lawfully
//   - harming someone who has offended recently is self-defence or law enforcement
export function isLawfulHarm(shooter, target) {
  if (!shooter) return true;
  if (isActive(shooter, "berserk")) return false; // a frenzy is nobody's lawful duty, even in uniform: colleagues see a suspect
  if (law.lawfulFactions.includes(shooter.getComponent("ActorComponent")?.faction)) return true;
  const offender = target.getComponent("OffenderComponent");
  return !!offender && now() - offender.lastOffenceAt < law.selfDefenceSeconds;
}
