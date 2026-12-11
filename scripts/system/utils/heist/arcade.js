// Phaser CE Arcade physics, run as a standalone world.
//
// Position stays authoritative (see MovementSystem / ActorSpriteSystem), so the
// physics bodies hang off lightweight proxy "sprites" instead of the display
// sprites. Each tick we copy Position in, let Arcade integrate velocity and
// resolve collisions between circle bodies, then copy the result back out. That
// gives real momentum transfer and keeps the headless simulation identical to the
// browser one: only Phaser's Arcade classes are needed, no renderer.
//
// Static geometry (buildings, walls) is not an Arcade body: PhysicsSystem
// resolves it against the NavGrid and reflects the velocity itself.
export class ArcadeWorld {
  constructor(width, height) {
    const time = { delta: 0, elapsed: 0, physicsElapsed: 0, physicsElapsedMS: 0 };
    this.game = { time, width, height, world: { width, height, bounds: new Phaser.Rectangle(0, 0, width, height) }, physics: {} };
    this.arcade = new Phaser.Physics.Arcade(this.game);
    this.game.physics.arcade = this.arcade;
    this.proxies = new Map(); // entity -> proxy sprite (with .body)
  }

  tick(dt) {
    const t = this.game.time;
    t.delta = t.elapsed = dt * 1000;
    t.physicsElapsed = dt;
    t.physicsElapsedMS = dt * 1000;
  }

  // Circle body for an entity. Created once, reused every tick.
  bodyFor(entity, { radius, mass = 1, bounce = 0 }) {
    let proxy = this.proxies.get(entity);
    if (proxy) return proxy.body;
    const size = radius * 2;
    proxy = {
      game: this.game,
      entity,
      body: null,
      physicsType: Phaser.SPRITE,
      type: Phaser.SPRITE,
      key: "arcade-proxy",
      exists: true,
      alive: true,
      visible: true,
      fresh: true,
      x: 0,
      y: 0,
      angle: 0,
      rotation: 0,
      width: size,
      height: size,
      anchor: new Phaser.Point(0.5, 0.5),
      scale: new Phaser.Point(1, 1),
      world: new Phaser.Point(0, 0),
      position: new Phaser.Point(0, 0),
      previousPosition: new Phaser.Point(0, 0),
      texture: { frame: { width: size, height: size } },
      getBounds() {
        return new Phaser.Rectangle(this.world.x - radius, this.world.y - radius, size, size);
      },
    };
    this.arcade.enable(proxy);
    const body = proxy.body;
    body.setCircle(radius);
    body.allowRotation = false;
    body.mass = mass;
    body.bounce.set(bounce);
    this.proxies.set(entity, proxy);
    return body;
  }

  // Start a tick for one body: place it at Position and integrate its velocity
  begin(body, x, y) {
    const proxy = body.sprite;
    proxy.world.set(x, y);
    proxy.position.set(x, y);
    proxy.fresh = true; // body.prev = start of this tick, so deltas are per-tick
    body.preUpdate();
  }

  // Circle-vs-circle separation with momentum exchange; onHit(entityA, entityB) after each contact
  collide(a, b, onHit) {
    this.arcade.collide(a.sprite, b.sprite, onHit && ((sa, sb) => onHit(sa.entity, sb.entity)));
  }

  // Finish a tick and return where the body ended up
  end(body) {
    body.postUpdate();
    return body.center;
  }

  forget(entity) {
    const proxy = this.proxies.get(entity);
    if (!proxy) return;
    proxy.body?.destroy?.();
    this.proxies.delete(entity);
  }
}
