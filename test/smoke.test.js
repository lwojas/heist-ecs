// Smoke: a remote device that releases a visibility volume, and how perception treats it.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { canSeePoint } = await import("../scripts/system/utils/heist/perception.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");
const { grantWeapon } = await import("../scripts/system/utils/heist/loadout.js");
const { plantedBombs, inTriggerMode, REMOTE_BOMB } = await import("../scripts/system/utils/heist/bombs.js");
const { releaseSmoke } = await import("../scripts/system/utils/heist/smoke.js");

const DT = 1 / 30;
const cfg = visibility.volumes.smoke;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const clouds = (world) => world.entityManager.world.filter((e) => e.hasComponent("VisibilityVolumeComponent"));
const sightOf = (e) => e.getComponent("SightComponent");
const tick = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) {
    world.systems.volumes.update(DT);
  }
  world.systems.vision.update();
};

// An open outdoor spot with room for a 2*reach line either side of it, away from walls
function openSpot(world, reach = 260) {
  const nav = world.nav;
  for (let cy = 6; cy < nav.rows - 6; cy++) {
    for (let cx = Math.ceil(reach / 20) + 2; cx < nav.cols - reach / 20 - 2; cx++) {
      const x = nav.centerOf(cx);
      const y = nav.centerOf(cy);
      if (nav.lineClear(x - reach, y, x + reach, y) && nav.lineClear(x, y - reach, x, y + reach) && nav.lineClear(x - 150, y + 250, x + 150, y + 250)) return { x, y };
    }
  }
  throw new Error("no open spot");
}
// Open ground that no light reaches, so only ambient night is there
function darkSpot(world) {
  const nav = world.nav;
  const i = world.systems.lighting.illumination;
  for (let cy = 6; cy < nav.rows - 6; cy++) {
    for (let cx = 6; cx < nav.cols - 6; cx++) {
      const x = nav.centerOf(cx);
      const y = nav.centerOf(cy);
      if (Math.abs(i.levelAt(x, y) - 0.1) < 1e-4 && nav.lineClear(x - 140, y, x + 140, y)) return { x, y };
    }
  }
  throw new Error("no dark spot");
}
function observer(world, x, y, angle = 0) {
  const e = spawn("npc", { Position: { x, y }, MoveComponent: { facing: angle } });
  e.getComponent("MoveComponent").facing = angle;
  world.systems.vision.update();
  return e;
}
const light = (world, x, y) => {
  // Floods the area with light so tests of smoke are not also tests of darkness
  const e = spawn("light", { Position: { x, y }, LightSourceComponent: { x, y, radius: 600, intensity: 1, falloff: 0, groups: [] } });
  world.systems.lighting.update();
  return e;
};

test("a smoke volume spreads, holds, thins and then is gone", () => {
  const world = boot();
  const spot = openSpot(world);
  const cloud = releaseSmoke(spot.x, spot.y);
  const v = cloud.getComponent("VisibilityVolumeComponent");
  tick(world, 0.2);
  assert.ok(v.currentRadius > 0 && v.currentRadius < cfg.radius, "still spreading");
  tick(world, cfg.bloomTime);
  assert.equal(v.currentRadius, cfg.radius);
  assert.equal(v.density, 1);
  tick(world, cfg.duration - cfg.dissipateTime - cfg.bloomTime - 0.2 + cfg.dissipateTime / 2);
  assert.ok(v.density > 0.3 && v.density < 0.7, `halfway through thinning: ${v.density}`);
  tick(world, cfg.duration);
  assert.equal(clouds(world).length, 0, "gone");
});

test("in clear air and bright light smoke is the only thing that limits sight", () => {
  const world = boot();
  const spot = openSpot(world);
  light(world, spot.x, spot.y);
  const npc = observer(world, spot.x, spot.y + 150);
  assert.equal(sightOf(npc).multiplier, 1, "bright and clear");
  releaseSmoke(spot.x, spot.y + 150);
  tick(world, cfg.bloomTime + 0.1);
  assert.equal(sightOf(npc).light, 1, "lighting factor unchanged");
  assert.equal(sightOf(npc).smoke, 0, "centre of the cloud: no sight left");
  assert.equal(sightOf(npc).blind, true);
  assert.equal(sightOf(npc).range, 360, "base range untouched");
  tick(world, cfg.duration);
  assert.equal(sightOf(npc).multiplier, 1, "and back to normal when it clears");
  assert.equal(sightOf(npc).blind, false);
});

test("sight thins towards the edge of a cloud, and the lighting and smoke factors multiply", () => {
  const world = boot();
  const spot = openSpot(world);
  light(world, spot.x, spot.y);
  releaseSmoke(spot.x, spot.y);
  tick(world, cfg.bloomTime + 0.1);
  const at = (d) => sightOf(observer(world, spot.x + d, spot.y)).smoke;
  assert.equal(at(0), 0);
  assert.ok(at(cfg.radius * 0.8) > 0 && at(cfg.radius * 0.8) < 1, "in the thin edge");
  assert.equal(at(cfg.radius * 1.2), 1, "outside");
  const edge = observer(world, spot.x + cfg.radius * 0.8, spot.y);
  assert.equal(sightOf(edge).multiplier, sightOf(edge).light * sightOf(edge).smoke);
});

test("smoke between an observer and what they look at hides it, a cloud off to the side does not", () => {
  const world = boot();
  const spot = openSpot(world);
  light(world, spot.x, spot.y);
  const npc = observer(world, spot.x - 150, spot.y, 0);
  assert.equal(canSeePoint(npc, spot.x + 150, spot.y), true, "clear");
  releaseSmoke(spot.x, spot.y);
  tick(world, cfg.bloomTime + 0.1);
  assert.equal(canSeePoint(npc, spot.x + 150, spot.y), false, "cloud in the way");
  assert.equal(canSeePoint(npc, spot.x - 80, spot.y), true, "this side of it is still visible");
  const aside = observer(world, spot.x - 150, spot.y + 250, 0);
  assert.equal(canSeePoint(aside, spot.x + 150, spot.y + 250), true, "a line well clear of it");
  tick(world, cfg.duration);
  assert.equal(canSeePoint(npc, spot.x + 150, spot.y), true, "visible again once it is gone");
});

test("smoke weakens in the dark exactly as it does in the light, and darkness stays separate", () => {
  const world = boot();
  const spot = darkSpot(world);
  const npc = observer(world, spot.x, spot.y);
  const dim = sightOf(npc).light;
  assert.ok(dim < 1, "ambient night is dim");
  releaseSmoke(spot.x, spot.y);
  tick(world, cfg.bloomTime + 0.1);
  assert.equal(sightOf(npc).light, dim);
  assert.equal(sightOf(npc).blind, true);
});

test("a cloud does not blind someone behind a wall from it", () => {
  const world = boot();
  const b = world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
  const inside = observer(world, b.x + b.w / 2, b.y + b.h / 2);
  const before = sightOf(inside).smoke;
  releaseSmoke(b.x + b.w / 2, b.y - 40); // just outside the north wall
  tick(world, cfg.bloomTime + 0.1);
  assert.equal(sightOf(inside).smoke, before);
});

test("the smoke bomb plants, then a second click releases the cloud, and only its own kind triggers", () => {
  const world = boot();
  const player = world.player;
  const p = player.getComponent("Position");
  Object.assign(p, openSpot(world));
  grantWeapon(player, REMOTE_BOMB, 2);
  grantWeapon(player, "smoke_bomb", 2);
  world.step(DT * 10); // drawing takes a moment
  const holder = player.getComponent("WeaponHolderComponent");
  assert.equal(holder.weaponId, "smoke_bomb", "the last granted weapon is in hand");

  const click = () => {
    const aim = player.getComponent("AimComponent");
    aim.wantsFire = true;
    world.step(DT);
    aim.wantsFire = false;
    world.step(DT * 20);
  };
  click(); // plants
  assert.equal(plantedBombs(player.id, "smoke_bomb").length, 1);
  assert.equal(inTriggerMode(player), true);
  assert.equal(clouds(world).length, 0, "planting releases nothing");

  const far = openSpot(world);
  spawn("bomb", { Position: far, BombComponent: { ownerId: player.id, weaponId: REMOTE_BOMB } });

  click(); // triggers the smoke bomb in hand, not the blast bomb planted elsewhere
  assert.equal(plantedBombs(player.id, "smoke_bomb").length, 0);
  assert.equal(plantedBombs(player.id, REMOTE_BOMB).length, 1, "the blast bomb is still planted");
  assert.equal(clouds(world).length, 1);
});

test("a smoke bomb crate is on the map and gives the player smoke bombs", () => {
  const world = boot();
  const crate = world.entityManager.world.find((e) => e.getComponent("WeaponCrateComponent")?.weaponId === "smoke_bomb");
  assert.ok(crate);
  assert.equal(crate.getComponent("WeaponCrateComponent").ammo, 3);
});

test("smoke drawn from a bomb inside a building stays inside it, and outside smoke stays off the building", async () => {
  const { puffRadius } = await import("../scripts/system/utils/heist/smokeClip.js");
  const world = boot();
  const b = world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  assert.equal(puffRadius(c.x, c.y, c.x + 30, c.y, 30), 30, "in the open middle of the room a puff is full size");
  assert.equal(puffRadius(c.x, c.y, b.x + b.w + 40, c.y, 30), 0, "a puff beyond the walls is not drawn");
  assert.equal(puffRadius(c.x, c.y, b.x + 10, c.y, 30), 0, "nor one inside the wall itself");
  const nearWall = puffRadius(c.x, c.y, b.x + WALL_AND_A_BIT, c.y, 30);
  assert.ok(nearWall < 30, `a puff against the wall is cut down (${nearWall})`);

  // a cloud in the street next to the building: puffs over its roof are dropped
  const street = { x: c.x, y: b.y - 60 };
  assert.equal(puffRadius(street.x, street.y, c.x, c.y, 30), 0, "none reaches across the building to its roof");
});
const WALL_AND_A_BIT = 38; // just inside the west wall (20px thick) of the room
