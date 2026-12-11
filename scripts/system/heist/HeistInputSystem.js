import { System } from "../System.js";
import { now, svc, isAlive, nav } from "../utils/heist/world.js";
import { angleTo } from "../utils/heist/geometry.js";
import { weapons } from "../../data/heist/Weapons.js";

// Keyboard + mouse twin-stick style control for the entity tagged InputComponent.
//   WASD move · Shift run · mouse aim · LMB shoot · RMB raise weapon
//   E interact/enter/exit (hold) · R reload · Q precision mode · F2 debug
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
      region1: K.ONE,
      region2: K.TWO,
      region3: K.THREE,
      region4: K.FOUR,
    });
    game.input.mouse.capture = true;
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
      holder.raised = !!holder.weaponId && (rmb || lmb || t < holder.raisedUntil || precision.active);
      aim.wantsFire = lmb && !!holder.weaponId;
      if (lmb && holder.weaponId) holder.raisedUntil = t + 1.2;

      if (this.reloadPressed && weapons[holder.weaponId]) svc("FirearmSystem").startReload(holder);
      if (!k.interact.isDown) this.waitForRelease = false;
      interactor.holding = k.interact.isDown && !this.waitForRelease;
      if (this.precisionPressed) {
        if (precision.active) precision.active = false;
        else if (precision.energy > 0.15) precision.active = true;
      }
      this.precisionPressed = false;
      this.reloadPressed = false;
      this.interactPressed = false;
      void nav;
    }
  }
}
