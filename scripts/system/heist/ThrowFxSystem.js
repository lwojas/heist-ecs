import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";

const CAN_LENGTH = 9;
const CAN_WIDTH = 4;
const SPIN = 14; // radians per second

// What a thrown canister looks like in the air: the can itself, lifted by its arc and spinning, and its shadow on the
// ground below. Pure presentation.
export class ThrowFxSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["ThrownComponent", "Position"]);
    this.gfx = game.add.graphics(0, 0);
    spriteLayers.fg4.add(this.gfx);
  }

  update() {
    const g = this.gfx;
    g.clear();
    for (const e of this.entities) {
      const th = e.getComponent("ThrownComponent");
      const at = e.getComponent("Position");
      const lift = th.height;
      g.beginFill(0x000000, 0.25 * (1 - Math.min(0.7, lift / (th.arc * 2))));
      g.drawEllipse(at.x, at.y, CAN_LENGTH, CAN_WIDTH * 0.8);
      g.endFill();
      const a = th.age * SPIN;
      const dx = Math.cos(a) * CAN_LENGTH * 0.5;
      const dy = Math.sin(a) * CAN_LENGTH * 0.5;
      g.lineStyle(CAN_WIDTH, 0x2f3a2a, 1);
      g.moveTo(at.x - dx, at.y - lift - dy);
      g.lineTo(at.x + dx, at.y - lift + dy);
      g.lineStyle(CAN_WIDTH - 1.5, 0xb6c95a, 1);
      g.moveTo(at.x - dx * 0.6, at.y - lift - dy * 0.6);
      g.lineTo(at.x + dx * 0.6, at.y - lift + dy * 0.6);
    }
  }
}
