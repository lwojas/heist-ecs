import { System } from "../System.js";
import { bodyRegions } from "../../data/heist/Weapons.js";
import { now, getPlayer, isAlive, nav, svc, entityManager } from "../utils/heist/world.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { dist, angleTo } from "../utils/heist/geometry.js";

const REGION_COLORS = { head: 0xff4b4b, torso: 0xe8edf2, hands: 0xf2a33a, legs: 0x4aa3ff };

// Optional slow-motion precision mode. Time slows, visible NPCs get a subtle
// silhouette, and hovering a target shows body-region hotspots. A shot at a
// chosen region lands there (head: severe, hands: disarm, legs: slow, torso:
// normal). Normal free-aim shooting is untouched when this is off.
export class PrecisionSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PrecisionComponent", "AimComponent"]);
    this.gfx = game.add.graphics(0, 0);
    spriteLayers.debug.add(this.gfx);
    this.label = game.add.text(0, 0, "", { font: "bold 11px Menlo, monospace", fill: "#e8edf2", stroke: "#05070a", strokeThickness: 3 });
    this.label.anchor.setTo(0.5, 1);
    spriteLayers.debug.add(this.label);
    this.region = "torso";
    this.keys = game.input.keyboard.addKeys({ h: Phaser.KeyCode.ONE, t: Phaser.KeyCode.TWO, a: Phaser.KeyCode.THREE, l: Phaser.KeyCode.FOUR });
  }

  update(realDt) {
    const player = getPlayer();
    const prec = player?.getComponent("PrecisionComponent");
    if (!prec) return;
    const aim = player.getComponent("AimComponent");
    this.gfx.clear();
    this.label.visible = false;
    const clock = svc("Clock");

    if (prec.active && !isAlive(player)) prec.active = false;
    if (prec.active) {
      prec.energy -= realDt * 0.17;
      if (prec.energy <= 0) {
        prec.energy = 0;
        prec.active = false;
      }
    } else {
      prec.energy = Math.min(1, prec.energy + realDt * 0.07);
    }
    if (!player.getComponent("HackerComponent")?.active) clock.scale = prec.active ? 0.2 : 1; // Hack Mode owns the clock while it is on
    if (!prec.active) {
      aim.forcedTargetId = null;
      aim.forcedRegion = null;
      return;
    }

    const pp = player.getComponent("Position");
    const pointer = game.input.activePointer;
    let selected = null;
    let selectedD = 60;
    for (const e of entityManager().world) {
      const actor = e.getComponent("ActorComponent");
      if (!actor || actor.faction === "player" || !isAlive(e)) continue;
      const ep = e.getComponent("Position");
      if (dist(pp.x, pp.y, ep.x, ep.y) > 560 || !nav().lineClear(pp.x, pp.y, ep.x, ep.y)) continue;
      const move = e.getComponent("MoveComponent");
      // Subtle silhouette: shoulders + head, oriented like the NPC
      const f = move?.facing ?? 0;
      this.gfx.lineStyle(1.5, 0x8fd3ff, 0.4);
      this.gfx.drawCircle(ep.x, ep.y, 32);
      this.gfx.lineStyle(1, 0x8fd3ff, 0.22);
      this.gfx.drawCircle(ep.x + Math.cos(f) * 3, ep.y + Math.sin(f) * 3, 18);
      const d = dist(pointer.worldX, pointer.worldY, ep.x, ep.y);
      if (d < selectedD) {
        selectedD = d;
        selected = e;
      }
    }

    if (!selected) {
      aim.forcedTargetId = null;
      aim.forcedRegion = null;
      return;
    }
    const sp = selected.getComponent("Position");
    const spots = {
      head: { x: sp.x, y: sp.y - 30 },
      torso: { x: sp.x, y: sp.y },
      handsL: { x: sp.x - 30, y: sp.y + 4, region: "hands" },
      handsR: { x: sp.x + 30, y: sp.y + 4, region: "hands" },
      legs: { x: sp.x, y: sp.y + 30 },
    };
    if (this.keys.h.isDown) this.region = "head";
    if (this.keys.t.isDown) this.region = "torso";
    if (this.keys.a.isDown) this.region = "hands";
    if (this.keys.l.isDown) this.region = "legs";
    for (const [name, s] of Object.entries(spots)) {
      const region = s.region ?? name;
      if (dist(pointer.worldX, pointer.worldY, s.x, s.y) < 13) this.region = region;
    }
    for (const [name, s] of Object.entries(spots)) {
      const region = s.region ?? name;
      const on = region === this.region;
      this.gfx.lineStyle(on ? 2.5 : 1.5, REGION_COLORS[region], on ? 1 : 0.6);
      this.gfx.beginFill(REGION_COLORS[region], on ? 0.45 : 0.1);
      this.gfx.drawCircle(s.x, s.y, on ? 17 : 13);
      this.gfx.endFill();
    }
    const holder = selected.getComponent("WeaponHolderComponent");
    const armed = holder?.weaponId ? " · ARMED" : "";
    const hint = this.region === "hands" && holder?.weaponId ? " (DISARM)" : this.region === "legs" ? " (SLOW)" : this.region === "head" ? " (LETHAL)" : "";
    this.label.setText(`${bodyRegions[this.region].label}${hint}${armed}`);
    this.label.position.setTo(sp.x, sp.y - 44);
    this.label.visible = true;

    aim.forcedTargetId = selected.id;
    aim.forcedRegion = this.region;
    aim.angle = angleTo(pp.x, pp.y, sp.x, sp.y);
    player.getComponent("MoveComponent").facing = aim.angle;
    void now;
  }
}
