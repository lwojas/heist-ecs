import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getPlayer, isAlive } from "../utils/heist/world.js";
import { runConfig } from "../../data/heist/RunConfig.js";

const NECK = { x: -6, y: 0 }; // back of the neck, from the character's centre, along its facing
const EMBER = 0.12; // faint glow between flashes so the collar never looks dead
const PEAK = 0.9;
const HALO_PEAK = 0.45;
const HALO_SCALE = 0.1;

// A status light on the player's collar. It flashes every few seconds and
// flashes more often as the timer runs down, so the bomb is felt on the
// character, not only read from the HUD. Presentation only: it reads the
// collar's timer and never changes it.
export class CollarLightSystem extends System {
  constructor() {
    super();
    this.since = 0;
    this.led = game.add.sprite(0, 0, "collar_led");
    this.led.anchor.setTo(0.5);
    this.led.blendMode = Phaser.blendModes.ADD;
    spriteLayers.lighting.add(this.led);
    this.halo = game.add.sprite(0, 0, "glow_red");
    this.halo.anchor.setTo(0.5);
    this.halo.scale.setTo(HALO_SCALE);
    this.halo.blendMode = Phaser.blendModes.ADD;
    spriteLayers.lighting.add(this.halo);
  }

  // Seconds between flashes: slow at the start of the run, quick at the end
  interval(timeLeft) {
    const { slowest, fastest, curve } = runConfig.collarBlink;
    const left = Math.max(0, Math.min(1, timeLeft / runConfig.bombSeconds));
    return fastest + (slowest - fastest) * left ** curve;
  }

  update(realDt) {
    const player = getPlayer();
    const collar = player?.getComponent("BombCollarComponent");
    const sprite = player?.getComponent("SpriteComponent")?.sprite;
    // hidden while the player is in a car (sprite alpha 0), dead, or the bomb has gone off
    const shown = collar && sprite && sprite.alpha > 0.5 && isAlive(player) && !collar.detonated;
    if (!shown) {
      this.led.alpha = 0;
      this.halo.alpha = 0;
      return;
    }
    this.since += realDt;
    const interval = this.interval(collar.timeLeft);
    if (this.since >= interval) this.since = 0;
    // sharp on, then a quick fade back to the ember
    const { flash } = runConfig.collarBlink;
    const k = Math.max(0, 1 - this.since / flash);
    const level = EMBER + (PEAK - EMBER) * k * k;
    const facing = player.getComponent("MoveComponent").facing;
    const x = sprite.x + Math.cos(facing) * NECK.x - Math.sin(facing) * NECK.y;
    const y = sprite.y + Math.sin(facing) * NECK.x + Math.cos(facing) * NECK.y;
    this.led.position.setTo(x, y);
    this.halo.position.setTo(x, y);
    this.led.alpha = level;
    this.halo.alpha = HALO_PEAK * level;
  }
}
