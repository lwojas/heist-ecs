// Equipment: finding, wearing and asking about items, and night vision's effect on sight.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { disablePowerGroup, restorePowerGroup } = await import("../scripts/system/utils/heist/power.js");
const { PowerReason } = await import("../scripts/data/heist/Power.js");
const { items } = await import("../scripts/data/heist/Items.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { itemCrates } = await import("../scripts/data/heist/WeaponCrates.js");
const { interactionActions, interactionGuards } = await import("../scripts/system/utils/heist/interactions.js");
const { grantItem, equip, unequip, toggleItem, isWorn, owns, visionModifier, viewOf } = await import("../scripts/system/utils/heist/equipment.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");
const { releaseSmoke } = await import("../scripts/system/utils/heist/smoke.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const sightOf = (e) => e.getComponent("SightComponent");
const illum = (w) => w.systems.lighting.illumination;
const pos = (e) => e.getComponent("Position");
const store = (w) => w.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const settle = (w) => {
  w.systems.lighting.update();
  w.systems.vision.update();
};
const crate = (w) => w.entityManager.world.find((e) => e.hasComponent("ItemCrateComponent"));

test("a crate with night vision goggles is set out, and opening it gives the player them without wearing them", () => {
  const world = boot();
  const c = crate(world);
  assert.ok(c);
  assert.equal(c.getComponent("ItemCrateComponent").itemId, itemCrates[0].itemId);
  const player = world.player;
  assert.equal(owns(player, "night_vision"), false);
  assert.equal(interactionGuards.open_item_crate(player, c), null);
  interactionActions.open_item_crate(player, c);
  assert.equal(owns(player, "night_vision"), true);
  assert.equal(isWorn(player, "night_vision"), false, "picked up, not put on");
  assert.equal(interactionGuards.open_item_crate(player, c), "EMPTY");
  interactionActions.open_item_crate(player, c);
  assert.equal(player.getComponent("EquipmentComponent").owned.length, 1, "taken once");
});

test("items are worn one to a slot, and can be taken off", () => {
  const world = boot();
  const p = world.player;
  assert.equal(equip(p, "night_vision"), false, "cannot wear what you do not have");
  assert.equal(toggleItem(p, "night_vision"), false);
  grantItem(p, "night_vision");
  assert.equal(grantItem(p, "night_vision"), false, "already have it");
  assert.equal(equip(p, "night_vision"), true);
  assert.equal(isWorn(p, "night_vision"), true);
  assert.ok(viewOf(p), "wearing it brings its screen treatment");
  assert.equal(unequip(p, "night_vision"), true);
  assert.equal(viewOf(p), null);
  toggleItem(p, "night_vision");
  assert.equal(isWorn(p, "night_vision"), true);
  toggleItem(p, "night_vision");
  assert.equal(isWorn(p, "night_vision"), false);
  assert.equal(equip(spawn("npc", { Position: { x: 0, y: 0 } }), "night_vision"), false, "an actor with no equipment cannot wear anything");
});

test("modifiers come only from what is worn", () => {
  const world = boot();
  const p = world.player;
  grantItem(p, "night_vision");
  assert.equal(visionModifier(p, "darkness"), 0, "owned is not worn");
  equip(p, "night_vision");
  assert.equal(visionModifier(p, "darkness"), items.night_vision.vision.darkness);
  assert.equal(visionModifier(p, "smoke"), 0);
});

test("night vision lets the wearer see in a blackout while the NPCs in the same room are blind", () => {
  const world = boot();
  const c = centre(store(world));
  const npc = spawn("npc", { Position: { x: c.x - 40, y: c.y } });
  Object.assign(pos(world.player), { x: c.x + 40, y: c.y });
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  settle(world);
  assert.equal(sightOf(world.player).blind, true, "without goggles the player is as blind as anyone");
  assert.equal(sightOf(npc).blind, true);

  grantItem(world.player, "night_vision");
  equip(world.player, "night_vision");
  settle(world);
  assert.equal(sightOf(world.player).blind, false);
  assert.equal(sightOf(world.player).multiplier, 1, "full range, however dark");
  assert.equal(sightOf(world.player).range, visibility.player.range, "the base range is unchanged");
  assert.equal(sightOf(npc).blind, true, "the goggles help nobody else");
  assert.equal(sightOf(npc).multiplier, 0);
});

test("night vision helps in a dark street but not in smoke, by default", () => {
  const world = boot();
  const nav = world.nav;
  const i = illum(world);
  let spot = null;
  for (let cy = 6; cy < nav.rows - 6 && !spot; cy++) {
    for (let cx = 6; cx < nav.cols - 6 && !spot; cx++) {
      const x = nav.centerOf(cx);
      const y = nav.centerOf(cy);
      if (Math.abs(i.levelAt(x, y) - 0.1) < 1e-4 && nav.lineClear(x - 100, y, x + 100, y)) spot = { x, y };
    }
  }
  Object.assign(pos(world.player), spot);
  settle(world);
  const dim = sightOf(world.player).multiplier;
  assert.ok(dim > 0 && dim < 0.5, `dark street without goggles ${dim}`);
  grantItem(world.player, "night_vision");
  equip(world.player, "night_vision");
  settle(world);
  assert.ok(sightOf(world.player).multiplier > 0.95, `with goggles ${sightOf(world.player).multiplier}`);

  releaseSmoke(spot.x, spot.y);
  world.systems.volumes.update(3);
  settle(world);
  assert.equal(sightOf(world.player).smoke, 0);
  assert.equal(sightOf(world.player).blind, true, "goggles do not see through smoke");
});

test("the player is never frozen by blindness, only their view narrows", () => {
  const world = boot();
  const c = centre(store(world));
  Object.assign(pos(world.player), { x: c.x, y: c.y });
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  for (let i = 0; i < 90; i++) world.step(DT);
  assert.equal(sightOf(world.player).blind, true);
  assert.equal(sightOf(world.player).status, "normal", "no startle, no freeze");
  const move = world.player.getComponent("MoveComponent");
  move.intentX = 1;
  const x = pos(world.player).x;
  for (let i = 0; i < 30; i++) world.step(DT);
  assert.ok(pos(world.player).x > x + 5, "they can still walk");
});

test("the player's vision limit is a single switch, off by default", () => {
  assert.equal(visibility.player.enabled, false);
  assert.ok(visibility.player.range > 640, "wider than the screen's half-width, so a lit place is never darkened");
});
