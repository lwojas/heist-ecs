// Stubs the browser globals the engine expects, then builds a fresh
// EventBus + EntityManager. Entities in tests must not have a SpriteComponent,
// so InitManager skips sprite/physics creation and Phaser is never touched.
globalThis.game = {};
globalThis.BasicGame = {};
// Phaser CE loads in Node with a few DOM stubs; headless tests use its Arcade
// physics classes (no renderer, no sprites).
const noop = () => {};
const el = () => ({ style: {}, getContext: () => ({}), addEventListener: noop, appendChild: noop, setAttribute: noop, getElementsByTagName: () => [], canPlayType: () => "" });
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.document = { createElement: el, documentElement: { style: {} }, addEventListener: noop, body: el(), getElementById: () => null };
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "node", platform: "", maxTouchPoints: 0, vendor: "" }, configurable: true });
globalThis.location = { href: "", search: "" };
globalThis.addEventListener = noop;
const { readFileSync } = await import("node:fs");
(0, eval)(readFileSync(new URL("../scripts/phaser.js", import.meta.url), "utf8"));

const { EventBus } = await import("../scripts/services/EventBus.js");
const { EntityManager } = await import("../scripts/services/EntityManager.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { Entity } = await import("../scripts/entities/Entity.js");

export { EventBus, EntityManager, ServiceLocator, Entity };

export function createWorld() {
  const events = new EventBus("game");
  const entityManager = new EntityManager();
  return { events, entityManager };
}

export function makeEntity(entityManager, id, components = {}) {
  const entity = new Entity(id);
  Object.values(components).forEach((c) => entity.addComponent(c, {}));
  entityManager.addEntity(entity);
  return entity;
}
