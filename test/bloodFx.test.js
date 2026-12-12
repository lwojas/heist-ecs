// The numbers behind the blood effects (the emitter itself needs Phaser and a browser).
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { sprayFor, killBurst, speedBox, stainBlobs } = await import("../scripts/system/utils/heist/bloodFx.js");
const { bloodFx } = await import("../scripts/data/heist/VisualStyle.js");

const rnd = () => 0.5;

test("a hit sprays away from the shooter, in a cone", () => {
  const s = sprayFor("torso", 30, { x: 0, y: 0 }, { x: 100, y: 0 }, rnd);
  assert.ok(Math.abs(s.angle) < 1e-9, "shot from the west sprays east");
  assert.equal(s.spread, bloodFx.hit.torso.spread);
  const box = speedBox(s);
  assert.ok(box.x[0] >= 0 && box.x[1] > bloodFx.hit.torso.speed[1] * 0.9, "mostly forwards");
  assert.ok(box.y[0] < 0 && box.y[1] > 0, "with a sideways spread");
  const south = speedBox(sprayFor("torso", 30, { x: 0, y: 0 }, { x: 0, y: 100 }, rnd));
  assert.ok(south.y[0] >= 0 && south.x[0] < 0 && south.x[1] > 0);
});

test("with no known shooter the spray goes every way", () => {
  assert.equal(sprayFor("torso", 30, null, { x: 5, y: 5 }, rnd).spread, Math.PI);
});

test("head shots bleed more than torso hits, and torso more than limbs, but it stays modest", () => {
  const count = (region, dmg = 30) => sprayFor(region, dmg, { x: 0, y: 0 }, { x: 10, y: 0 }, rnd).count;
  assert.ok(count("head") > count("torso") && count("torso") > count("legs") && count("legs") >= count("hands"));
  assert.ok(count("head", 200) <= 24, "even a heavy head shot is a spray, not a fountain");
  assert.ok(count("hands", 1) >= 3, "even a graze shows");
  assert.ok(count("torso", 60) > count("torso", 10), "heavier hits spray more");
});

test("dying adds a wide burst and a pool that does not change shape as it grows", () => {
  const burst = killBurst({ x: 0, y: 0 }, { x: 10, y: 0 }, rnd);
  assert.equal(burst.spread, Math.PI);
  const a = stainBlobs(42, 20);
  assert.deepEqual(a, stainBlobs(42, 20));
  assert.ok(a.length >= 3 && a[0].r === 20, "an irregular pool of several blobs");
  assert.notDeepEqual(a.map((b) => b.dx), stainBlobs(43, 20).map((b) => b.dx));
  assert.ok(a.every((b) => Math.hypot(b.dx, b.dy) <= 20 * 0.6), "blobs stay close to the centre");
});

test("tuning is restrained", () => {
  for (const def of Object.values(bloodFx.hit)) assert.ok(def.count <= 20 && def.life[1] <= 800 && def.speed[1] <= 240);
  assert.ok(bloodFx.pool.radius[1] <= 30 && bloodFx.maxStains <= 120);
});
