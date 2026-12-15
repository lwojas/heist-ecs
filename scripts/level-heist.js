import { ServiceLocator } from "./services/ServiceLocator.js";
import { initialiseSpriteLayers } from "./system/utils/spriteLayers.js";
import { resolveMap } from "./data/heist/maps/index.js";
import { createHeistWorld } from "./heist-world.js";
import { visibility } from "./data/heist/Visibility.js";

// The HEIST prototype level. Same shape as level-whiteroom.js (create/update/
// shutdown), but all wiring lives in heist-world.js so it can also run headless.
export class Heist {
  create() {
    game.stage.backgroundColor = "#07090c";
    const params = new URLSearchParams(window.location.search);
    const map = resolveMap(params.get("map") ?? undefined);
    game.world.setBounds(0, 0, map.width, map.height);
    initialiseSpriteLayers();
    this.ready = false;
    if (params.has("playerVision")) visibility.player.enabled = /^(on|1|true)$/.test(params.get("playerVision"));
    const seed = params.has("seed") ? Number(params.get("seed")) : undefined;
    this.heist = createHeistWorld({ seed, map });
    BasicGame.heist = this.heist; // handy in the browser console
    BasicGame.service = ServiceLocator;
    const sprite = this.heist.player.getComponent("SpriteComponent").sprite;
    game.camera.follow(sprite, Phaser.Camera.FOLLOW_LOCKON, 0.14, 0.14);
    this.restartKey = game.input.keyboard.addKey(Phaser.KeyCode.R);
    this.ready = true;
  }

  update() {
    if (!this.ready) return;
    const real = Math.min(game.time.elapsed / 1000, 0.05);
    this.heist.step(real);
    if (this.heist.run().status !== "playing" && this.restartKey.isDown) {
      this.ready = false;
      game.state.start("Heist");
    }
  }

  shutdown() {
    ServiceLocator.shutDown();
  }
}
