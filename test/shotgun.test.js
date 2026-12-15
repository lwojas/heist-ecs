// The shotgun is one weapon: lethal for the player, but police fire it at reduced damage.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { policeConfig } = await import("../scripts/data/heist/Police.js");

test("police fire the same shotgun at a fraction of the player's damage", () => {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  const fp = world.systems.firearm;
  const officer = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.faction === "police");
  const hold = (e) => (e.getComponent("WeaponHolderComponent").weaponId = "shotgun");
  hold(officer);
  hold(world.player);
  assert.equal(fp.firepower(world.player), 1);
  assert.equal(fp.firepower(officer), policeConfig.firepower.shotgun);
  const d = weapons.shotgun.damage;
  assert.ok(d * 2 >= 40, "two pellets kill an officer");
  assert.ok(d * fp.firepower(officer) * 8 < 100, "a full police blast does not kill a full-health player outright");
  officer.getComponent("WeaponHolderComponent").weaponId = "pistol";
  assert.equal(fp.firepower(officer), 1, "other weapons are unchanged");
});
