// What blindness does to people, and the police shoulder torch.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { disablePowerGroup, restorePowerGroup } = await import("../scripts/system/utils/heist/power.js");
const { PowerReason } = await import("../scripts/data/heist/Power.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { lighting } = await import("../scripts/data/heist/Lighting.js");
const { canSeePoint } = await import("../scripts/system/utils/heist/perception.js");
const { spawn, svc } = await import("../scripts/system/utils/heist/world.js");
const { releaseSmoke } = await import("../scripts/system/utils/heist/smoke.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const illum = (world) => world.systems.lighting.illumination;
const sightOf = (e) => e.getComponent("SightComponent");
const pos = (e) => e.getComponent("Position");
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
// Just the perception chain, for tests that don't want the rest of the city acting on the people in them
const tick = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) {
    world.clock.now += DT;
    world.systems.volumes.update(DT);
    world.systems.lighting.update();
    world.systems.flashlight.update();
    world.systems.vision.update();
    world.systems.blindness.update();
  }
};
const store = (world) => world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
function darkSpot(world, len = 220) {
  const nav = world.nav;
  const i = illum(world);
  for (let cy = 6; cy < nav.rows - 6; cy++) {
    for (let cx = 6; cx < nav.cols - len / 20 - 6; cx++) {
      const x = nav.centerOf(cx);
      const y = nav.centerOf(cy);
      if (Math.abs(i.levelAt(x, y) - 0.1) < 1e-4 && Math.abs(i.levelAt(x + len, y) - 0.1) < 1e-4 && nav.lineClear(x - 40, y, x + len, y)) return { x, y };
    }
  }
  throw new Error("no dark spot");
}
const officer = (world, x, y, facing = 0) => {
  const o = spawn("officer", { Position: { x, y }, MoveComponent: { facing } });
  o.getComponent("MoveComponent").facing = facing;
  return o;
};
// A civilian in the shop pacing along a stretch of floor with nothing in the way
function walker(world) {
  const b = store(world);
  const free = (x, y) => !world.nav.circleBlocked(x, y, 10);
  let spot = null;
  for (let y = b.y + 40; y < b.y + b.h - 40 && !spot; y += 20) {
    for (let x = b.x + 40; x < b.x + b.w - 160 && !spot; x += 20) {
      let ok = true;
      for (let d = 0; d <= 120; d += 20) ok &&= free(x + d, y);
      if (ok) spot = { a: { x, y }, to: { x: x + 120, y } };
    }
  }
  assert.ok(spot, "somewhere to walk in the shop");
  const npc = spawn("npc", { Position: { ...spot.a }, MindComponent: { routine: "walk", home: spot.a, route: [spot.a, spot.to] } });
  npc.getComponent("PathFollowComponent").arrived = true;
  return { npc, to: spot.to };
}

test("a blackout takes someone from normal to startled to blinded, and they stop moving", () => {
  const world = boot();
  const { npc, to } = walker(world);
  run(world, 1);
  assert.equal(sightOf(npc).status, "normal");
  assert.ok(pos(npc).x > to.x - 120 + 2, "lit: they walk");

  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  run(world, 0.2);
  assert.equal(sightOf(npc).status, "startled");
  run(world, visibility.blindness.startleTime + 0.3);
  assert.equal(sightOf(npc).status, "blinded");
  const at = { ...pos(npc) };
  run(world, 2);
  assert.ok(Math.hypot(pos(npc).x - at.x, pos(npc).y - at.y) < 6, "stays where they were blinded");
  assert.equal(npc.getComponent("LabelComponent").text, "BLINDED");
});

test("once the lights are back and they can see for a moment, they carry on", () => {
  const world = boot();
  const { npc, to } = walker(world);
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  run(world, 2);
  assert.equal(sightOf(npc).status, "blinded");
  restorePowerGroup("corner_store");
  run(world, 0.2);
  assert.equal(sightOf(npc).status, "blinded", "not instantly: they need a moment");
  run(world, visibility.blindness.recoverDelay + 0.2);
  assert.equal(sightOf(npc).status, "normal");
  const before = { ...pos(npc) };
  run(world, 2);
  assert.ok(Math.hypot(pos(npc).x - before.x, pos(npc).y - before.y) > 5, "walking again");
});

// An armed shopkeeper in "fight" with the player a few steps away, in a lit or a blacked-out shop
function standoff(lit) {
  const world = boot();
  const c = centre(store(world));
  const npc = spawn("npc", { Position: { x: c.x - 60, y: c.y }, WeaponHolderComponent: { weaponId: "pistol", mag: 7, reserve: 7 } });
  npc.getComponent("MindComponent").state = "fight";
  npc.getComponent("KnowledgeComponent").lastSeen.player = { x: c.x + 100, y: c.y, t: 0 };
  Object.assign(pos(world.player), { x: c.x + 60, y: c.y });
  if (!lit) disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  run(world, 1.5);
  const at = { ...pos(npc) };
  let fired = false;
  for (let i = 0; i < 60; i++) {
    world.step(DT);
    fired ||= npc.getComponent("AimComponent").wantsFire;
    npc.getComponent("MindComponent").state = "fight"; // keep the reaction system from calming them
  }
  return { fired, moved: Math.hypot(pos(npc).x - at.x, pos(npc).y - at.y), seen: npc.getComponent("KnowledgeComponent").lastSeen.player.t };
}

test("a blind armed NPC neither shoots nor heads for where they last saw the player", () => {
  const sighted = standoff(true);
  assert.ok(sighted.fired || sighted.moved > 3, "control: with the lights on they act");
  assert.ok(sighted.seen > 1, "control: and they keep seeing the player");
  const blind = standoff(false);
  assert.equal(blind.fired, false, "no shots while blind");
  assert.ok(blind.moved < 3, "and no moving towards the old sighting");
  assert.ok(blind.seen < 1, "nothing new learnt about the player while blind");
});

test("the police torch comes on in the dark, not in a lit pool, and does not flicker", () => {
  const world = boot();
  const dark = darkSpot(world);
  const o = officer(world, dark.x, dark.y);
  tick(world, 0.2);
  assert.equal(o.getComponent("FlashlightComponent").on, false, "not before the switch delay");
  tick(world, lighting.flashlight.switchDelay + 0.2);
  assert.equal(o.getComponent("FlashlightComponent").on, true);
  assert.equal(o.getComponent("LightSourceComponent").lit, true);
  let toggles = 0;
  let last = true;
  for (let i = 0; i < 150; i++) {
    tick(world, DT);
    const on = o.getComponent("FlashlightComponent").on;
    if (on !== last) toggles++;
    last = on;
  }
  assert.equal(toggles, 0, "its own light does not turn it off");
  assert.ok(Math.abs(sightOf(o).level - 0.1) < 1e-4, "an officer measures the dark without their own torch");

  const lamp = world.entityManager.world.find((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp").getComponent("LightSourceComponent");
  const lit = officer(world, lamp.x, lamp.y);
  tick(world, 1);
  assert.equal(lit.getComponent("FlashlightComponent").on, false, "enough light already");
});

test("a torch lights a cone ahead for everyone, but only that cone", () => {
  const world = boot();
  const dark = darkSpot(world);
  const i = illum(world);
  const probes = { ahead: [50, 0], behind: [-80, 0], side: [80, 90], far: [400, 0], here: [0, 0] };
  const before = Object.fromEntries(Object.entries(probes).map(([k, [dx, dy]]) => [k, i.levelAt(dark.x + dx, dark.y + dy)]));
  const o = officer(world, dark.x, dark.y, 0);
  tick(world, 1);
  const now = (k) => i.levelAt(dark.x + probes[k][0], dark.y + probes[k][1]);
  assert.ok(now("ahead") > before.ahead + 0.2, "lit ahead");
  assert.equal(now("behind"), before.behind, "not behind");
  assert.equal(now("side"), before.side, "not far off to the side");
  assert.equal(now("far"), before.far, "not beyond its reach");
  assert.equal(i.levelAt(dark.x, dark.y, o.id), before.here, "excluding the torch gives the light without it");
});

test("a torch gives limited sight along its beam, not normal sight", () => {
  const world = boot();
  const c = centre(store(world));
  const o = officer(world, c.x - 20, c.y, 0);
  tick(world, 0.1);
  assert.equal(sightOf(o).blind, false, "the lit shop");
  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  tick(world, 0.2);
  assert.equal(sightOf(o).blind, true, "the blackout blinds an officer too");
  assert.equal(sightOf(o).status, "startled");
  tick(world, lighting.flashlight.switchDelay + 0.3);
  assert.equal(o.getComponent("FlashlightComponent").on, true, "the torch comes on");
  assert.equal(sightOf(o).blind, false, "and they can see again, along the beam");
  assert.equal(sightOf(o).multiplier, 0, "the room is still pitch dark to them");
  assert.equal(canSeePoint(o, c.x + 40, c.y), true, "ahead, in the beam");
  assert.equal(canSeePoint(o, c.x - 80, c.y), false, "behind");
  assert.ok(sightOf(o).beamRange < o.getComponent("SightComponent").range, "far less than their normal range");
  tick(world, visibility.blindness.recoverDelay + 0.3);
  assert.equal(sightOf(o).status, "normal");
});

test("a torch does not help in smoke", () => {
  const world = boot();
  const dark = darkSpot(world);
  const o = officer(world, dark.x, dark.y);
  releaseSmoke(dark.x, dark.y);
  tick(world, 2.5);
  assert.equal(o.getComponent("FlashlightComponent").on, true);
  assert.equal(sightOf(o).blind, true);
  assert.equal(sightOf(o).status, "blinded");
});

test("the torch is held out to the officer's right, whichever way they face", () => {
  const world = boot();
  const cfg = lighting.flashlight;
  for (const facing of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
    const o = officer(world, 500, 500, facing);
    tick(world, DT);
    const l = o.getComponent("LightSourceComponent");
    const dx = l.x - 500;
    const dy = l.y - 500;
    const fwd = dx * Math.cos(facing) + dy * Math.sin(facing);
    const right = -dx * Math.sin(facing) + dy * Math.cos(facing);
    assert.ok(Math.abs(fwd - cfg.forward) < 1e-6 && Math.abs(right - cfg.lateral) < 1e-6, `facing ${facing}: ${fwd}, ${right}`);
  }
});

test("a torch also lights a little all round the officer, not only along its beam", () => {
  const world = boot();
  const dark = darkSpot(world);
  const i = illum(world);
  const near = [-20, 0]; // behind them, inside the spill
  const far = [-lighting.flashlight.spill.radius - 30, 0]; // behind them, outside it
  const before = [near, far].map(([dx, dy]) => i.levelAt(dark.x + dx, dark.y + dy));
  const o = officer(world, dark.x, dark.y, 0);
  tick(world, 1);
  assert.ok(i.levelAt(dark.x + near[0], dark.y) > before[0] + 0.1, "lit just behind them");
  assert.equal(i.levelAt(dark.x + far[0], dark.y), before[1], "but only close by");
  assert.equal(i.levelAt(dark.x, dark.y, o.id), i.levelAt(dark.x, dark.y, o.id));
  const cone = o.getComponent("LightSourceComponent");
  assert.ok(cone.spill.radius < cone.radius, "a small circle against a longer beam");
});
