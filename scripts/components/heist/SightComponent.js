import { random } from "../../system/utils/heist/rng.js";

export class SightComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.range = data.range ?? 360;
    this.fov = data.fov ?? 2.3;
    this.enabled = data.enabled ?? true;
    // Derived each tick by VisionSystem; `range` stays the base. Effective range = range * multiplier
    this.level = 1; // illumination at the observer
    this.light = 1; // the lighting factor alone
    this.smoke = 1; // the factor from smoke and other volumes
    this.multiplier = 1; // everything that limits sight, multiplied (see utils/heist/visibility.js)
    this.beamRange = 0; // a torch lets them see this far along its beam even when the multiplier says less
    this.beamHalf = 0; // half the beam's width, radians
    this.status = "normal"; // normal | startled | blinded (BlindnessSystem)
    this.statusSince = 0;
    this.clearSince = null; // when they could see again, while still startled or blinded
    this.blind = false; // multiplier is 0: cannot see anything
    this.scanTimer = data.scanTimer ?? random() * 0.3; // staggers NPC scans; passing one keeps the seeded random sequence untouched
  }
}
