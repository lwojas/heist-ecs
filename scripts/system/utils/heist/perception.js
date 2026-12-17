import { nav, now, isAlive, entityManager, svc } from "./world.js";
import { dist, angleTo, angleDiff } from "./geometry.js";
import { crimeSeverity } from "../../../data/heist/Crimes.js";
import { random, pick } from "./rng.js";

// Can this observer see a point? Range (shortened by poor visibility), field of view and walls all matter.
export function canSeePoint(observer, x, y, rangeOverride) {
  const sight = observer.getComponent("SightComponent");
  if (!sight || !sight.enabled || !isAlive(observer)) return false;
  const pos = observer.getComponent("Position");
  const d = dist(pos.x, pos.y, x, y);
  const facing = observer.getComponent("MoveComponent")?.facing ?? 0;
  const off = d > 26 ? Math.abs(angleDiff(facing, angleTo(pos.x, pos.y, x, y))) : 0;
  let range = (rangeOverride ?? sight.range) * sight.multiplier;
  if (sight.beamRange > range && off <= sight.beamHalf) range = sight.beamRange; // the torch's beam
  if (d > range) return false;
  if (off > sight.fov / 2) return false;
  if (svc("VisibilityVolumes").opacityAlong(pos.x, pos.y, x, y) >= 1) return false; // smoke in the way
  return nav().lineClear(pos.x, pos.y, x, y);
}

// Sound travels in all directions but walls muffle it.
// Returns null if inaudible, otherwise how far/clear it was.
export function hearing(listener, x, y, loudness) {
  if (!isAlive(listener)) return null;
  const pos = listener.getComponent("Position");
  const sensitivity = listener.getComponent("HearingComponent")?.sensitivity ?? 1;
  const d = dist(pos.x, pos.y, x, y);
  const walls = nav().wallsAlong(pos.x, pos.y, x, y);
  const effective = loudness * sensitivity * Math.pow(0.45, walls);
  if (d > effective) return null;
  return { dist: d, walls, clarity: 1 - d / effective };
}

// Someone with something to hide from police: brandishing a weapon or fighting.
// Staff defending their shop (a guard) aren't suspects. Everyone else is expected
// to stop and talk when an officer addresses them.
export function isDodgy(npc) {
  if (npc.getComponent("ActorComponent")?.staff) return false;
  const holder = npc.getComponent("WeaponHolderComponent");
  return npc.getComponent("MindComponent")?.state === "fight" || !!(holder?.raised && holder.weaponId);
}

// The establishment whose walls enclose this point, if any
export function establishmentAt(x, y, margin = 0) {
  for (const e of entityManager().world) {
    const b = e.getComponent("EstablishmentComponent")?.bounds;
    if (b && x >= b.x - margin && x <= b.x + b.w + margin && y >= b.y - margin && y <= b.y + b.h + margin) return e;
  }
  return null;
}

// A witness only remembers part of what you look like, and less from afar.
export function describeAppearance(actor, distance) {
  const tags = actor.getComponent("AppearanceComponent")?.tags ?? [];
  if (!tags.length) return [];
  const count = distance < 140 ? tags.length : distance < 260 ? Math.min(2, tags.length) : 1;
  const pool = [...tags];
  const out = [];
  while (out.length < count && pool.length) {
    out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return out;
}

let factCounter = 0;

// Adds an observation to an NPC's memory, merging near-duplicates
export function addFact(knowledge, fact) {
  const t = fact.t ?? now();
  const severity = fact.severity ?? crimeSeverity[fact.type] ?? 0.3;
  const same = knowledge.facts.find(
    (f) =>
      f.type === fact.type &&
      f.how === fact.how &&
      f.perpId === fact.perpId &&
      f.subjectId === (fact.subjectId ?? null) &&
      t - f.t < 4 &&
      dist(f.x, f.y, fact.x, fact.y) < 80,
  );
  if (same) {
    same.t = t;
    same.x = fact.x;
    same.y = fact.y;
    for (const tag of fact.tags ?? []) if (!same.tags.includes(tag)) same.tags.push(tag);
    same.weaponId = fact.weaponId ?? same.weaponId;
    return same;
  }
  const stored = {
    id: `fact_${factCounter++}`,
    type: fact.type,
    how: fact.how,
    x: fact.x,
    y: fact.y,
    t,
    perpId: fact.perpId ?? null,
    tags: [...(fact.tags ?? [])],
    weaponId: fact.weaponId ?? null,
    vehicleId: fact.vehicleId ?? null,
    establishmentId: fact.establishmentId ?? null,
    berserkId: fact.berserkId ?? null, // for a casualty: the berserk actor it belongs to (BodyComponent.berserkId)
    subjectId: fact.subjectId ?? null, // the body or car this is about, so one casualty is counted once
    severity,
    reported: false,
  };
  knowledge.facts.push(stored);
  // Bodies are evidence, not an ongoing threat: they draw curiosity, not panic
  if (["violence", "murder", "shooting", "explosion"].includes(stored.type)) knowledge.seenViolenceAt = t;
  return stored;
}

export function fuzzPosition(x, y, radius) {
  const a = random() * Math.PI * 2;
  const r = random() * radius;
  return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
}

export function pickOne(list) {
  return pick(list);
}
