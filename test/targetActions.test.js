// Target / action / mechanism: a tool or a hack asks a target to perform an action; none of them touches a light.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { PowerReason, power } = await import("../scripts/data/heist/Power.js");
const { TargetAction, performTargetAction, availableActions, canPerform } = await import("../scripts/system/utils/heist/targetActions.js");
const { powerGroup, isPowered } = await import("../scripts/system/utils/heist/power.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const box = (w) => w.entityManager.world.find((e) => e.hasComponent("PowerSwitchComponent"));

test("a transformer offers DISABLE_POWER, and ordinary entities offer nothing", () => {
  const w = boot();
  assert.deepEqual(availableActions(box(w)), [TargetAction.DISABLE_POWER]);
  assert.equal(canPerform(box(w), TargetAction.DISABLE_POWER), true);
  assert.deepEqual(availableActions(w.player), []);
  assert.equal(performTargetAction(w.player, TargetAction.DISABLE_POWER, { reason: PowerReason.HACKED }), false);
  assert.equal(isPowered("jewellers"), true);
});

test("a tool and a hack perform the same action on the same target, with their own reason and outage length", () => {
  for (const reason of [PowerReason.MANUAL_TOOL, PowerReason.HACKED]) {
    const w = boot();
    assert.equal(performTargetAction(box(w), TargetAction.DISABLE_POWER, { reason, sourceId: "player" }), true);
    const p = powerGroup("jewellers");
    assert.equal(p.enabled, false);
    assert.equal(p.reason, reason);
    assert.equal(p.sourceId, "player");
    assert.equal(p.disabledUntil, w.clock.now + power.outageSeconds[reason], "length comes from configuration");
    assert.equal(box(w).getComponent("PowerSwitchComponent").destroyed, false, "the box is not destroyed");
    for (let i = 0; i < (power.outageSeconds[reason] + 1) / DT; i++) w.step(DT);
    assert.equal(isPowered("jewellers"), true, `${reason} outage ends`);
  }
});

test("a mechanism may choose its own duration", () => {
  const w = boot();
  performTargetAction(box(w), TargetAction.DISABLE_POWER, { reason: PowerReason.SCRIPTED, duration: 7 });
  assert.equal(powerGroup("jewellers").disabledUntil, w.clock.now + 7);
});

test("a wrecked transformer cannot be worked, and an action it does not offer is refused", () => {
  const w = boot();
  box(w).getComponent("PowerSwitchComponent").destroyed = true;
  assert.equal(performTargetAction(box(w), TargetAction.DISABLE_POWER, { reason: PowerReason.HACKED }), false);
  assert.equal(isPowered("jewellers"), true);
  assert.equal(performTargetAction(box(w), "UNLOCK", {}), false);
});
