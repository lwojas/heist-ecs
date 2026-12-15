// The power box outside a jewellery store: found, wired to the store, switched with the E interaction.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { establishmentTemplates } = await import("../scripts/data/heist/Establishments.js");

const DT = 1 / 30;
const boot = (map = "prototype") => createHeistWorld({ headless: true, seed: 7, map });
const boxes = (w) => w.entityManager.world.filter((e) => e.hasComponent("PowerSwitchComponent"));
const light = (w) => w.systems.lighting.illumination;
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const bounds = (w, id) => w.entityManager.getEntityById(id).getComponent("EstablishmentComponent").bounds;

// Stands the player at a point and holds E for `seconds`
function holdE(world, at, seconds) {
  Object.assign(world.player.getComponent("Position"), at);
  const interactor = world.player.getComponent("InteractorComponent");
  interactor.holding = true;
  for (let i = 0; i < seconds / DT; i++) {
    interactor.holding = true;
    world.step(DT);
  }
  interactor.holding = false;
  world.step(DT);
}

test("the Carat & Co store has a transformer outside it, wired to its power group", () => {
  const world = boot();
  const [box] = boxes(world);
  assert.equal(boxes(world).length, 1);
  assert.equal(box.getComponent("PowerSwitchComponent").groupId, "jewellers");
  assert.equal(box.getComponent("PowerSwitchComponent").label, "CARAT & CO");
  const inter = box.getComponent("InteractableComponent");
  assert.equal(inter.action, "toggle_power");
  assert.equal(inter.data.groupId, "jewellers");
  assert.match(inter.prompt, /CUT POWER · CARAT & CO/);
  const b = bounds(world, "jewellers");
  const p = box.getComponent("Position");
  assert.ok(p.y < b.y, "outside the building, north of the front wall");
  assert.ok(p.x > b.x && p.x < b.x + b.w, "along its front");
});

test("holding E at the transformer cuts the store's power, and again restores it", () => {
  const world = boot();
  const [box] = boxes(world);
  const at = box.getComponent("Position");
  const inside = centre(bounds(world, "jewellers"));
  const stand = { x: at.x, y: at.y + 26 }; // the walkway between it and the wall
  assert.ok(light(world).levelAt(inside.x, inside.y) > 0.6, "lit to begin with");

  holdE(world, stand, 0.4);
  assert.equal(light(world).groupOn("jewellers"), true, "a quick tap is not enough: it takes a moment");

  holdE(world, stand, 2);
  assert.equal(light(world).groupOn("jewellers"), false);
  assert.ok(light(world).levelAt(inside.x, inside.y) < 0.05, "the store is dark");
  assert.match(box.getComponent("InteractableComponent").prompt, /^RESTORE POWER/);

  holdE(world, stand, 2);
  assert.equal(light(world).groupOn("jewellers"), true);
  assert.ok(light(world).levelAt(inside.x, inside.y) > 0.6, "and lit again");
  assert.match(box.getComponent("InteractableComponent").prompt, /^CUT POWER/);
});

test("cutting it leaves other lights alone", () => {
  const world = boot();
  const [box] = boxes(world);
  const lamp = world.entityManager.world.find((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp");
  const l = lamp.getComponent("LightSourceComponent");
  const before = light(world).levelAt(l.x, l.y);
  const at = box.getComponent("Position");
  holdE(world, { x: at.x, y: at.y + 26 }, 2);
  assert.equal(light(world).groupOn("jewellers"), false);
  assert.equal(light(world).levelAt(l.x, l.y), before);
});

test("on every map each jewellery store has a box that is clear of the lamps and leaves a way past", () => {
  for (const map of ["prototype", "downtown", "uptown", "docks"]) {
    const world = boot(map);
    const stores = world.layout.establishments.filter((e) => establishmentTemplates[e.template]?.transformer || e.template === "jewellery_store");
    const mine = boxes(world);
    assert.equal(mine.length, stores.filter((e) => e.template === "jewellery_store").length, `${map}: one box per jewellery store`);
    for (const box of mine) {
      const p = box.getComponent("Position");
      assert.ok(world.layout.lamps.every((l) => Math.hypot(l.x - p.x, l.y - p.y) >= 40), `${map}: ${box.id} is not on a lamp`);
      assert.equal(world.nav.circleBlocked(p.x, p.y + 20, 8), false, `${map}: ${box.id} leaves the walkway in front of it open`);
      assert.equal(world.nav.circleBlocked(p.x, p.y, 8), true, `${map}: ${box.id} itself is in the way`);
    }
  }
});

test("other shop types and the bank and electronics variants have none", () => {
  const world = boot("downtown");
  const ids = new Set(boxes(world).map((b) => b.getComponent("PowerSwitchComponent").groupId));
  for (const inst of world.layout.establishments) {
    const wants = inst.template === "jewellery_store";
    assert.equal(ids.has(inst.id), wants, `${inst.id} (${inst.template})`);
  }
});
