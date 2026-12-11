// Stubs the browser globals the engine expects, then builds a fresh
// EventBus + EntityManager. Entities in tests must not have a SpriteComponent,
// so InitManager skips sprite/physics creation and Phaser is never touched.
globalThis.game = {};
globalThis.BasicGame = {};
globalThis.Phaser = {};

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
