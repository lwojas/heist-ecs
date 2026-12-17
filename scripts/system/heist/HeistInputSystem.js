import { System } from "../System.js";
import { now, svc, isAlive, nav, log, getControlled } from "../utils/heist/world.js";
import { toggleItem } from "../utils/heist/equipment.js";
import { visibility } from "../../data/heist/Visibility.js";
import { angleTo } from "../utils/heist/geometry.js";
import { weapons } from "../../data/heist/Weapons.js";
import { heldDef, reconcile, slotAtOffset } from "../utils/heist/loadout.js";

// Keyboard + mouse twin-stick style control for the entity tagged InputComponent.
//   WASD move · Shift run · mouse aim · LMB shoot · RMB raise weapon
//   E interact/enter/exit (hold) · R reload · Q precision mode · H hack mode · N night vision · F2 debug · F3 player vision limits
//   Tab (hold) weapon wheel, aim at a slice and release · mouse wheel cycles weapons
//   Remote bomb: LMB plants it; with one planted, LMB on the bomb in hand detonates it
export class HeistInputSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "InputComponent",
      "MoveComponent",
      "AimComponent",
      "WeaponHolderComponent",
      "InteractorComponent",
      "PrecisionComponent",
    ]);
    const K = Phaser.KeyCode;
    this.keys = game.input.keyboard.addKeys({
      up: K.W,
      down: K.S,
      left: K.A,
      right: K.D,
      upA: K.UP,
      downA: K.DOWN,
      leftA: K.LEFT,
      rightA: K.RIGHT,
      run: K.SHIFT,
      interact: K.E,
      handbrake: K.SPACEBAR,
      reload: K.R,
      precision: K.Q,
      debug: K.F2,
      playerVision: K.F3,
      nightVision: K.N,
      hackTool: K.H,
      cancel: K.ESC,
      wheel: K.TAB,
      region1: K.ONE,
      region2: K.TWO,
      region3: K.THREE,
      region4: K.FOUR,
    });
    game.input.keyboard.addKeyCapture([K.TAB]); // the browser would move focus off the canvas
    game.input.mouse.capture = true;
    // Overwritten, not stacked, so a level restart leaves no stale handler
    game.input.mouse.mouseWheelCallback = (event) => {
      this.scroll += Math.sign(event.deltaY || -game.input.mouse.wheelDelta || 0);
    };
    this.scroll = 0;
    game.canvas.oncontextmenu = (e) => e.preventDefault();
    this.prev = {};
    this.precisionPressed = false;
    this.reloadPressed = false;
    this.interactPressed = false;
  }

  // Edge detection by polling, so restarting the level never leaves stale
  // signal handlers behind on the shared Phaser keys.
  edge(name) {
    const down = this.keys[name].isDown;
    const pressed = down && !this.prev[name];
    this.prev[name] = down;
    return pressed;
  }

  update() {
    const t = now();
    if (this.edge("precision")) this.precisionPressed = true;
    if (this.edge("reload")) this.reloadPressed = true;
    if (this.edge("interact")) this.interactPressed = true;
    if (this.edge("debug")) svc("Debug").enabled = !svc("Debug").enabled;
    if (this.edge("playerVision")) {
      visibility.player.enabled = !visibility.player.enabled;
      log(`Player vision limits ${visibility.player.enabled ? "on" : "off"}`, "info");
    }
    if (this.edge("nightVision")) toggleItem(getControlled(), "night_vision");
    this.hackInput();
    for (const e of this.entities) {
      const move = e.getComponent("MoveComponent");
      const aim = e.getComponent("AimComponent");
      const holder = e.getComponent("WeaponHolderComponent");
      const interactor = e.getComponent("InteractorComponent");
      const precision = e.getComponent("PrecisionComponent");
      const pos = e.getComponent("Position");
      const alive = isAlive(e);
      const k = this.keys;
      const pointer = game.input.activePointer;
      const inVehicle = e.getComponent("PlayerComponent").inVehicle;

      const left = k.left.isDown || k.leftA.isDown;
      const right = k.right.isDown || k.rightA.isDown;
      const up = k.up.isDown || k.upA.isDown;
      const down = k.down.isDown || k.downA.isDown;

      if (!alive) {
        move.intentX = move.intentY = 0;
        aim.wantsFire = false;
        aim.wantsMelee = false;
        this.closeWheel(e);
        holder.raised = false;
        continue;
      }

      if (inVehicle) {
        const car = this.entityManager.getEntityById(inVehicle);
        const v = car.getComponent("VehicleComponent");
        v.throttle = up ? 1 : down ? -1 : 0;
        v.steer = (right ? 1 : 0) - (left ? 1 : 0);
        v.handbrake = k.handbrake.isDown;
        aim.wantsFire = false;
        aim.wantsMelee = false;
        this.closeWheel(e);
        if (this.interactPressed) {
          svc("VehicleSystem").exit(e, car);
          this.waitForRelease = true; // don't let the same keypress re-enter the car
        }
        this.interactPressed = false;
        this.precisionPressed = false;
        this.reloadPressed = false;
        continue;
      }

      move.intentX = (right ? 1 : 0) - (left ? 1 : 0);
      move.intentY = (down ? 1 : 0) - (up ? 1 : 0);
      move.run = k.run.isDown;

      // Aim at the mouse (world coordinates), and always face the aim point
      aim.angle = angleTo(pos.x, pos.y, pointer.worldX, pointer.worldY);
      move.facing = aim.angle;
      move.lockFacing = true;

      const rmb = pointer.rightButton.isDown;
      const lmb = pointer.leftButton.isDown;
      const wheel = this.wheel(e, pointer);
      const melee = !!heldDef(holder)?.melee;
      // a bomb is carried, not pointed at anyone: it never reads as a drawn weapon
      // (nor is a dart gun or taser: a tool in hand is not a drawn weapon)
      holder.raised = !!holder.weaponId && !heldDef(holder)?.placed && !heldDef(holder)?.nonlethal && (rmb || lmb || t < holder.raisedUntil || precision.active);
      aim.wantsFire = lmb && !!holder.weaponId && !melee && !wheel;
      aim.wantsMelee = lmb && melee && !wheel; // bare hands count: nothing held is fists
      if (lmb && holder.weaponId && !heldDef(holder)?.placed && !heldDef(holder)?.nonlethal && !wheel) holder.raisedUntil = t + 1.2;

      if (this.reloadPressed && weapons[holder.weaponId]) svc("FirearmSystem").startReload(holder);
      if (interactor.releaseFirst) {
        this.waitForRelease = true;
        interactor.releaseFirst = false;
      }
      if (!k.interact.isDown) this.waitForRelease = false;
      interactor.holding = k.interact.isDown && !this.waitForRelease;
      if (this.precisionPressed && !e.getComponent("HackerComponent")?.active) {
        if (precision.active) precision.active = false;
        else if (precision.energy > 0.15) precision.active = true;
      }
      this.precisionPressed = false;
      this.reloadPressed = false;
      this.interactPressed = false;
      void nav;
    }
  }

  // Hack Mode (HackingSystem owns it): this only reports the cursor, the primary button and the requests to
  // enter or leave. H toggles; Escape and the secondary button cancel while the mode is on.
  hackInput() {
    const hacker = getControlled().getComponent("HackerComponent");
    const pointer = game.input.activePointer;
    const rmb = pointer.rightButton.isDown;
    const rmbPressed = rmb && !this.prevRmb;
    this.prevRmb = rmb;
    if (!hacker) return;
    hacker.aimX = pointer.worldX;
    hacker.aimY = pointer.worldY;
    hacker.pointerDown = pointer.leftButton.isDown;
    if (this.edge("hackTool")) hacker.wantsToggle = true;
    if (this.edge("cancel") || (rmbPressed && hacker.active)) hacker.wantsCancel = true;
  }

  // Weapon wheel: hold Tab, point at a slice and release to switch. The mouse wheel steps through the
  // slots. This only writes LoadoutComponent (wantsSlot and the wheel state the HUD draws).
  wheel(e, pointer) {
    const loadout = reconcile(e);
    if (!loadout) return false;
    const open = this.keys.wheel.isDown;
    const n = loadout.slots.length;
    if (open) {
      loadout.wheelHover = slotAtOffset(n, pointer.x - game.width / 2, pointer.y - game.height / 2) ?? loadout.active;
    } else if (loadout.wheelOpen && loadout.wheelHover !== null) {
      loadout.wantsSlot = loadout.wheelHover;
    }
    if (!open && this.scroll) loadout.wantsSlot = (loadout.active + Math.sign(this.scroll) + n) % n;
    this.scroll = 0;
    loadout.wheelOpen = open;
    if (!open) loadout.wheelHover = null;
    return open;
  }

  closeWheel(e) {
    const loadout = e.getComponent("LoadoutComponent");
    if (!loadout) return;
    loadout.wheelOpen = false;
    loadout.wheelHover = null;
    this.scroll = 0;
  }
}
