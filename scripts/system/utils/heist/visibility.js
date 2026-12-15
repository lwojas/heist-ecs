import { visibility } from "../../../data/heist/Visibility.js";
import { lighting } from "../../../data/heist/Lighting.js";
import { svc } from "./world.js";
import { visionModifier } from "./equipment.js";

// The lighting factor for an illumination level: 0 in the dark, 1 in full light, continuous between.
// `base` is the observer's unmodified range, needed for the minimum-radius floor.
export function lightingMultiplier(level, base, cfg = visibility.lighting) {
  if (level <= cfg.darkness) return 0;
  const t = Math.min(1, (level - cfg.darkness) / (cfg.fullLight - cfg.darkness));
  const curve = t ** cfg.falloff;
  return Math.max(curve, base > 0 ? Math.min(1, cfg.minRadius / base) : 0);
}

// Everything that limits what this observer can see right now. Perception reads the result from the
// SightComponent (written each tick by VisionSystem) rather than recomputing it per query.
// Each cause is its own factor (lighting, smoke, and equipment next), multiplied here.
export function visionOf(observer) {
  const sight = observer.getComponent("SightComponent");
  const pos = observer.getComponent("Position");
  const level = svc("Illumination").levelAt(pos.x, pos.y, observer.id); // their own torch is not ambient light
  // What they wear can help against the dark (night vision) and, if the item says so, smoke. Only the wearer.
  const helped = level + visionModifier(observer, "darkness") * (1 - level);
  const light = lightingMultiplier(helped, sight.range);
  const rawSmoke = svc("VisibilityVolumes").multiplierAt(pos.x, pos.y);
  const smoke = rawSmoke + visionModifier(observer, "smoke") * (1 - rawSmoke);
  const product = light * smoke;
  const multiplier = product < visibility.blindBelow ? 0 : product;
  // A lit torch lets them see a limited way along its beam whatever the light, but not through smoke
  const torch = observer.getComponent("FlashlightComponent")?.on ? lighting.flashlight : null;
  const beamRange = torch && smoke >= visibility.blindBelow ? torch.sightRange * smoke : 0;
  const blind = multiplier === 0 && beamRange <= 0;
  return { level, light, smoke, multiplier, range: sight.range * multiplier, beamRange, beamHalf: torch ? torch.cone / 2 : 0, blind };
}
