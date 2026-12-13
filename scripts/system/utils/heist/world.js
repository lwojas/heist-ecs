import { ServiceLocator } from "../../../services/ServiceLocator.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";

// Thin accessors over the ServiceLocator so systems stay short.
export const svc = (name) => ServiceLocator.resolve("game", name);
export const nav = () => svc("NavGrid");
export const entityManager = () => svc("EntityManager");
export const clock = () => svc("Clock");
export const now = () => clock().now;
export const getPlayer = () => entityManager().getEntityById("player");
// Whoever the keyboard and mouse currently drive (tagged InputComponent). Anything about what an actor
// carries or does with it (weapons, the weapon wheel) reads this, so controlling another actor just works.
export const getControlled = () => entityManager().world.find((e) => e.hasComponent("InputComponent")) ?? getPlayer();

export function emit(name, payload) {
  const bus = svc("EventSystem");
  if (bus.events[name]) bus.emit(name, payload);
}

export function log(text, kind = "info") {
  emit(HeistEvents.LOG, { text, kind });
}

// Developer trace, only printed while the F2 debug overlay is on
export function trace(text) {
  if (svc("Debug").enabled) console.log(`[heist ${now().toFixed(1)}s] ${text}`);
}

// Creates an entity from a prefab type at runtime. Component refreshes are
// batched so a whole police unit costs a single list rebuild.
export function spawn(type, components = {}, uniqueId) {
  const em = entityManager();
  // Headless runs (tests, simulations) skip all Phaser sprites
  if (clock().headless && components.SpriteComponent) {
    components = { ...components };
    delete components.SpriteComponent;
  }
  em.beginBatch();
  const entity = svc("Prefabs").createEntity({ type, components, uniqueId });
  em.endBatch();
  return entity;
}

export function spawnMany(fn) {
  const em = entityManager();
  em.beginBatch();
  try {
    return fn();
  } finally {
    em.endBatch();
  }
}

export function despawn(entity) {
  const sprite = entity.getComponent("SpriteComponent")?.sprite;
  if (sprite) sprite.destroy();
  const label = entity.labelText;
  if (label) label.destroy();
  entityManager().removeEntity(entity);
}

export function isAlive(entity) {
  const body = entity.getComponent("BodyComponent");
  return !(body && (body.dead || body.incapacitated));
}

export function posOf(entity) {
  return entity.getComponent("Position");
}

export function weaponOf(entity) {
  return entity.getComponent("WeaponHolderComponent");
}
