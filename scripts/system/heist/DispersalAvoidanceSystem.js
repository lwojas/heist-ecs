import { System } from "../System.js";
import { dispersal } from "../../data/heist/Dispersal.js";
import { now, nav, isAlive } from "../utils/heist/world.js";
import { dispersalZones } from "../utils/heist/dispersal.js";
import { dist } from "../utils/heist/geometry.js";

const cfg = dispersal.avoidance;
const PF_FIELDS = ["goal", "path", "index", "repathAt", "arrived", "run"];

// People keep out of dispersal zones, as a constraint laid over whatever they are doing, not a state of their own.
// Nobody is told to go anywhere: each actor looks at the zones (the "DispersalZones" query) and decides for itself.
//
//   inside a zone    -> walks to the nearest reachable spot clear of every zone
//   outside, but its goal or next step is inside one -> waits where it is
//   otherwise        -> untouched
//
// It works by lending PathFollowSystem a different route for the tick. `release` (before anything decides) gives
// an actor its own route back, exactly as it left it, so BehaviourSystem and PoliceSystem never see the detour;
// `apply` (after they have decided, before PathFollowSystem steers) swaps the detour in. Mind, police task,
// alarms, reports and wanted state are never touched, so there is nothing to undo when the zone ends: the actor
// simply carries on with its own goal. What this system remembers lives here, keyed by actor, and is dropped as soon as
// the actor is clear.
export class DispersalAvoidanceSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PathFollowComponent", "MoveComponent", "Position", "ActorComponent"]);
    this.records = new Map(); // actor id -> { own, view, target, retryAt }
  }

  // Give every swapped actor its own route back, keeping what PathFollowSystem did with the detour
  release() {
    for (const e of this.entities) {
      const rec = this.records.get(e.id);
      if (!rec?.own) continue;
      const pf = e.getComponent("PathFollowComponent");
      if (rec.view) rec.view = take(pf);
      put(pf, rec.own);
      rec.own = null;
    }
  }

  apply() {
    const zones = dispersalZones();
    const t = now();
    const anyZone = zones.active().length > 0;
    for (const e of this.entities) {
      const rec = this.records.get(e.id);
      if (!anyZone || !this.eligible(e)) {
        if (rec) this.drop(e);
        continue;
      }
      const pf = e.getComponent("PathFollowComponent");
      const at = e.getComponent("Position");
      if (zones.isAffected(at.x, at.y)) this.leave(e, pf, at, rec, t, zones);
      else if (this.wouldEnter(pf, at, zones)) this.hold(e, pf, rec);
      else if (rec) this.drop(e);
    }
  }

  eligible(e) {
    if (e.hasComponent("PlayerComponent") || !isAlive(e) || e.getComponent("MoveComponent").frozen) return false;
    if (e.getComponent("PoliceTaskComponent")?.carId) return false; // aboard a car
    return !cfg.exemptStates.includes(e.getComponent("MindComponent")?.state);
  }

  // Inside a zone: head for the nearest spot clear of all of them. No such spot: carry on as normal and look again later.
  leave(e, pf, at, rec, t, zones) {
    rec ??= this.records.set(e.id, { own: null, view: null, target: null, retryAt: 0 }).get(e.id);
    const stale = !rec.view?.goal || !rec.target || zones.isAffected(rec.target.x, rec.target.y, cfg.clearance / 2);
    if (stale) {
      if (t < rec.retryAt) return;
      rec.target = this.findEscape(e, at, zones);
      if (!rec.target) {
        rec.view = null;
        rec.retryAt = t + cfg.retryInterval;
        return;
      }
      rec.view = { goal: { ...rec.target }, path: [], index: 0, repathAt: 0, arrived: false, run: false };
    }
    rec.own = take(pf);
    put(pf, rec.view);
  }

  // Outside, but about to walk in: stay put until it has gone. (Without this a routine that keeps walking
  // back into the zone would be pulled out again every other second.)
  hold(e, pf, rec) {
    rec ??= this.records.set(e.id, { own: null, view: null, target: null, retryAt: 0 }).get(e.id);
    rec.view = null;
    rec.target = null;
    rec.own = take(pf);
    put(pf, { goal: null, path: [], index: 0, repathAt: 0, arrived: true, run: false });
  }

  // Does where this actor is headed (the rest of its path, or a straight line to its goal if it has none yet) cross a zone?
  wouldEnter(pf, at, zones) {
    if (!pf.goal) return false;
    const route = pf.path.length ? pf.path.slice(pf.index) : [pf.goal];
    let from = at;
    for (const p of route) {
      if (zones.crossedBy(from.x, from.y, p.x, p.y)) return true;
      from = p;
    }
    return false;
  }

  // Back to the actor's own route, recomputed from where it now stands
  drop(e) {
    const pf = e.getComponent("PathFollowComponent");
    this.records.delete(e.id);
    pf.path = [];
    pf.index = 0;
    pf.repathAt = 0;
  }

  // The nearest reasonable spot clear of every zone: candidates round the zones' edges that are open ground,
  // then the closest few by actual walking distance. Null when there is none (the actor stays where it is).
  findEscape(e, at, zones) {
    const radius = e.getComponent("ActorComponent").radius ?? 9;
    const candidates = [];
    for (const zone of zones.containing(at.x, at.y)) {
      const c = zone.getComponent("Position");
      const r = zone.getComponent("DispersalZoneComponent").radius + cfg.clearance;
      for (const ring of cfg.rings) {
        for (let i = 0; i < cfg.rays; i++) {
          const a = (i / cfg.rays) * Math.PI * 2;
          const p = { x: c.x + Math.cos(a) * r * ring, y: c.y + Math.sin(a) * r * ring };
          if (zones.isAffected(p.x, p.y, cfg.clearance) || nav().circleBlocked(p.x, p.y, radius)) continue;
          candidates.push({ ...p, d: dist(at.x, at.y, p.x, p.y) });
        }
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    let best = null;
    for (const p of candidates.slice(0, cfg.maxTries)) {
      const path = nav().findPath(at.x, at.y, p.x, p.y, { radius: radius - 1 });
      const end = path[path.length - 1];
      if (!end || dist(end.x, end.y, p.x, p.y) > 30) continue;
      let len = 0;
      for (let i = 0, prev = at; i < path.length; prev = path[i++]) len += dist(prev.x, prev.y, path[i].x, path[i].y);
      if (len <= cfg.maxPath && (!best || len < best.len)) best = { x: p.x, y: p.y, len };
    }
    return best && { x: best.x, y: best.y };
  }
}

const take = (pf) => Object.fromEntries(PF_FIELDS.map((k) => [k, pf[k]]));
const put = (pf, route) => Object.assign(pf, route);
