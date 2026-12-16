// Gameplay lighting: lights as entities, power groups, shooting a lamp, and the illumination query.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { disablePowerGroup, restorePowerGroup } = await import("../scripts/system/utils/heist/power.js");
const { PowerReason } = await import("../scripts/data/heist/Power.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { lighting } = await import("../scripts/data/heist/Lighting.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");

const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const lamps = (world) => world.entityManager.world.filter((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp");
const light = (world) => world.illumination ?? world.systems.lighting.illumination;
const comp = (e) => e.getComponent("LightSourceComponent");
const store = (world) => world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

// Fires one real hitscan ray from the player's feet at a point
function shootAt(world, target) {
  const player = world.player;
  const pp = player.getComponent("Position");
  pp.x = target.x - 80;
  pp.y = target.y;
  const aim = player.getComponent("AimComponent");
  world.systems.firearm.trace(player, pp.x, pp.y, 0, { ...weapons.pistol, range: 400 }, aim);
}

test("every lamp in the layout is a light entity, and each shop has its own lights", () => {
  const world = boot();
  assert.equal(lamps(world).length, world.layout.lamps.length);
  const mine = world.entityManager.world.filter((e) => comp(e)?.groups.includes("corner_store"));
  assert.ok(mine.length >= 3, "interior, door spill and window spill");
  assert.ok(mine.every((e) => comp(e).lit));
});

test("light level is bright under a lamp, ambient far from any light, and always 0..1", () => {
  const world = boot();
  const i = light(world);
  const lamp = comp(lamps(world)[0]);
  assert.ok(i.levelAt(lamp.x, lamp.y) > 0.9);
  assert.equal(i.levelAt(-50, -50), lighting.ambient.outdoor);
  for (const l of i.level) assert.ok(l >= 0 && l <= 1);
});

test("a shop's lights do not leak through its walls", () => {
  const world = boot();
  const i = light(world);
  const c = centre(store(world));
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  assert.ok(i.levelAt(c.x, c.y) < 0.05, `blackout level ${i.levelAt(c.x, c.y)}`);
});

test("shooting a streetlamp puts it out and darkens only its own pool", () => {
  const world = boot();
  const i = light(world);
  const a = lamps(world)[0];
  const b = lamps(world).find((o) => Math.hypot(comp(o).x - comp(a).x, comp(o).y - comp(a).y) > 500);
  const pa = comp(a);
  const pb = comp(b);
  const beforeA = i.levelAt(pa.x, pa.y);
  const beforeB = i.levelAt(pb.x, pb.y);
  shootAt(world, a.getComponent("Position"));
  assert.equal(pa.destroyed, true);
  assert.equal(pa.lit, false);
  const afterA = i.levelAt(pa.x, pa.y);
  assert.ok(afterA < beforeA - 0.3, "the pool goes dark straight away (a neighbouring lamp may overlap it)");
  assert.equal(i.levelAt(pb.x, pb.y), beforeB, "an unrelated lamp is untouched");
  assert.equal(pb.lit, true);
});

test("a shot-out lamp stays out when its group is switched back on, and no longer stops bullets", () => {
  const world = boot();
  const i = light(world);
  const lamp = lamps(world)[0];
  shootAt(world, lamp.getComponent("Position"));
  disablePowerGroup("street", undefined, PowerReason.SCRIPTED);
  restorePowerGroup("street");
  assert.equal(comp(lamp).lit, false);
  assert.ok(lamps(world).slice(1).every((l) => comp(l).lit), "the rest come back");
  const hits = [];
  world.systems.firearm.applyHit = (shooter, target) => hits.push(target.id);
  shootAt(world, lamp.getComponent("Position"));
  assert.ok(!hits.includes(lamp.id), "the bullet passes a dead lamp");
});

test("cutting a power group darkens the whole shop, restoring it brings the light back", () => {
  const world = boot();
  const i = light(world);
  const c = centre(store(world));
  const lit = i.levelAt(c.x, c.y);
  assert.ok(lit > 0.6, `lit shop ${lit}`);
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  assert.ok(i.levelAt(c.x, c.y) < 0.05);
  restorePowerGroup("corner_store");
  assert.equal(i.levelAt(c.x, c.y), lit);
});

test("a shop's blackout leaves the street lit, and a light can be switched on its own", () => {
  const world = boot();
  const i = light(world);
  const l = comp(lamps(world)[0]);
  const street = i.levelAt(l.x, l.y);
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  assert.equal(i.levelAt(l.x, l.y), street);
  const e = lamps(world)[0];
  i.setEnabled(e, false);
  assert.ok(i.levelAt(l.x, l.y) < street);
  i.setEnabled(e, true);
  assert.equal(i.levelAt(l.x, l.y), street);
});

test("the breaker interaction flips a power group", () => {
  const world = boot();
  const i = light(world);
  const breaker = { getComponent: () => ({ data: { groupId: "corner_store" } }) };
  interactionActions.toggle_power(world.player, breaker);
  assert.equal(i.groupOn("corner_store"), false);
  interactionActions.toggle_power(world.player, breaker);
  assert.equal(i.groupOn("corner_store"), true);
});

test("a change recomputes only the cells that light reaches", () => {
  const world = boot();
  const i = light(world);
  i.flush();
  const e = lamps(world)[0];
  i.setEnabled(e, false);
  const reach = i.lights.get(e.id).cells.length;
  assert.equal(i.dirty.size, reach);
  assert.ok(reach < i.level.length / 20, "a small part of the map");
});

test("a drawn beam is stopped by a wall, so it never reaches a roof, and runs its full length in the open", async () => {
  const { beamReach } = await import("../scripts/system/utils/heist/beamClip.js");
  const world = boot();
  const b = world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
  // from just inside the west wall, pointing west through it
  const wall = beamReach(b.x + 30, b.y + b.h / 2, Math.PI, 200, 0.25);
  assert.ok(wall < 60, `stopped at the wall (${wall})`);
  const nav = world.nav;
  let open = null;
  for (let cy = 6; cy < nav.rows - 6 && !open; cy++) for (let cx = 6; cx < nav.cols - 20 && !open; cx++) if (nav.lineClear(nav.centerOf(cx), nav.centerOf(cy), nav.centerOf(cx) + 200, nav.centerOf(cy)) && nav.lineClear(nav.centerOf(cx), nav.centerOf(cy) - 60, nav.centerOf(cx) + 200, nav.centerOf(cy) + 60)) open = { x: nav.centerOf(cx), y: nav.centerOf(cy) };
  assert.equal(beamReach(open.x, open.y, 0, 128, 0.25), 128);
});

test("an unlit room is painted nearly black, a lit one not at all, and night vision sees through it", async () => {
  const { blackoutAlpha } = await import("../scripts/system/utils/heist/blackout.js");
  const world = boot();
  const i = light(world);
  const c = centre(store(world));
  const lit = blackoutAlpha(i.levelAt(c.x, c.y));
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  const dark = blackoutAlpha(i.levelAt(c.x, c.y));
  assert.equal(lit, 0, "lit: no wash");
  assert.ok(dark >= 0.85, `unlit: ${dark}`);
  const goggles = blackoutAlpha(i.levelAt(c.x, c.y), 0.8);
  assert.ok(goggles < dark * 0.3 && goggles > 0, `with goggles: ${goggles}`);
  assert.ok(blackoutAlpha(0.25) > 0 && blackoutAlpha(0.25) < dark, "in between is in between");
});

test("a beam under an opaque roof is not drawn, and one shone in at a door stops at the roof", async () => {
  const { beamReach } = await import("../scripts/system/utils/heist/beamClip.js");
  const world = boot();
  const b = store(world);
  const c = centre(b);
  const player = world.player.getComponent("Position");
  Object.assign(player, { x: b.x - 200, y: b.y - 200 }); // outside, so the roof stays down
  for (let i = 0; i < 60; i++) world.step(1 / 30);
  assert.equal(beamReach(c.x, c.y, 0, 80, 0.25), 0, "a torch inside, seen from outside, shows nothing");
  Object.assign(player, { x: c.x, y: c.y }); // the player goes in: the roof lifts
  for (let i = 0; i < 60; i++) world.step(1 / 30);
  assert.ok(beamReach(c.x, c.y, 0, 80, 0.25) > 40, "and shows once the player is inside with them");
});
