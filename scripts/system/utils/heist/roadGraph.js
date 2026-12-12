import { meets } from "../../../data/heist/maps/RoadKit.js";

// Road network as a graph: a node at every junction (and at the end of an
// intentional dead end), an edge along a road's centreline between consecutive
// nodes. Cars route along centrelines, so they take corners at junctions the way a
// driver would instead of cutting across the kerb. Pure data in, pure data out.
const cx = (r) => r.x + r.w / 2;
const cy = (r) => r.y + r.h / 2;

const cache = new WeakMap();

export function roadGraph(roads) {
  if (cache.has(roads)) return cache.get(roads);
  const nodes = new Map();
  const node = (x, y) => {
    const key = `${x},${y}`;
    if (!nodes.has(key)) nodes.set(key, { id: nodes.size, x, y, edges: [], dead: false });
    return nodes.get(key);
  };
  const edges = [];
  for (const r of roads) {
    const horizontal = r.axis === "h";
    const along = (p) => (horizontal ? p.x : p.y);
    const stops = [];
    for (const o of roads) {
      if (o === r || !meets(r, o)) continue;
      stops.push(node(horizontal ? cx(o) : cx(r), horizontal ? cy(r) : cy(o)));
    }
    // An end that meets nothing is a dead end (intentional: only roads flagged deadEnd survive validation)
    const lo = horizontal ? r.x : r.y;
    const hi = horizontal ? r.x + r.w : r.y + r.h;
    const sorted = [...new Set(stops)].sort((a, b) => along(a) - along(b));
    if (r.deadEnd) {
      const end = node(horizontal ? (r.deadEnd === "lo" ? lo + r.h / 2 : hi - r.h / 2) : cx(r), horizontal ? cy(r) : r.deadEnd === "lo" ? lo + r.w / 2 : hi - r.w / 2);
      end.dead = true;
      sorted.push(end);
      sorted.sort((a, b) => along(a) - along(b));
    }
    for (let i = 0; i + 1 < sorted.length; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const e = { a, b, road: r, length: Math.hypot(b.x - a.x, b.y - a.y) };
      a.edges.push(e);
      b.edges.push(e);
      edges.push(e);
    }
  }
  const graph = { nodes: [...nodes.values()], edges };
  cache.set(roads, graph);
  return graph;
}

// The nearest point on any road's centreline, with the edge it lies on
export function project(graph, p) {
  let best = null;
  for (const e of graph.edges) {
    const dx = e.b.x - e.a.x;
    const dy = e.b.y - e.a.y;
    const t = Math.max(0, Math.min(1, ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / (dx * dx + dy * dy)));
    const x = e.a.x + dx * t;
    const y = e.a.y + dy * t;
    const d = Math.hypot(p.x - x, p.y - y);
    if (!best || d < best.d) best = { x, y, d, edge: e };
  }
  return best;
}

// Shortest route along the centrelines from one point to another. `heading` (radians)
// makes a start node behind the car expensive, so a moving car carries on rather than U-turning.
export function roadRoute(roads, from, to, { heading = null, uTurnPenalty = 500, avoidDead = true } = {}) {
  const graph = roadGraph(roads);
  const P = project(graph, from);
  const Q = project(graph, to);
  if (!P || !Q) return [];
  if (P.edge === Q.edge) return [{ x: Q.x, y: Q.y }];
  const dist = new Map();
  const prev = new Map();
  const open = [];
  const push = (n, d, from_) => {
    if (d < (dist.get(n) ?? Infinity)) {
      dist.set(n, d);
      prev.set(n, from_);
      open.push([d, n]);
    }
  };
  for (const n of [P.edge.a, P.edge.b]) {
    let d = Math.hypot(n.x - P.x, n.y - P.y);
    if (heading !== null && Math.cos(Math.atan2(n.y - P.y, n.x - P.x) - heading) < -0.3 && d > 1) d += uTurnPenalty;
    push(n, d, null);
  }
  const goals = new Set([Q.edge.a, Q.edge.b]);
  let reached = null;
  let reachedCost = Infinity;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, n] = open.shift();
    if (d > dist.get(n)) continue;
    if (goals.has(n)) {
      const total = d + Math.hypot(n.x - Q.x, n.y - Q.y);
      if (total < reachedCost) {
        reachedCost = total;
        reached = n;
      }
    }
    if (d > reachedCost) break;
    for (const e of n.edges) {
      const m = e.a === n ? e.b : e.a;
      // dead-end spurs are only entered when they are the destination
      if (avoidDead && m.dead && !goals.has(m)) continue;
      push(m, d + e.length, n);
    }
  }
  if (!reached) return [];
  const path = [];
  for (let n = reached; n; n = prev.get(n)) path.unshift({ x: n.x, y: n.y });
  path.push({ x: Q.x, y: Q.y });
  return path;
}

// Places a patrol can be sent: junctions on the through routes (no service-lane or dead-end nodes)
export function patrolPoints(roads) {
  const graph = roadGraph(roads);
  const points = [];
  for (const n of graph.nodes) {
    if (n.dead) continue;
    const main = n.edges.filter((e) => e.road.kind !== "service");
    if (!main.length) continue;
    const e = main[0];
    points.push({ x: n.x, y: n.y, heading: e.road.axis === "h" ? 0 : Math.PI / 2 });
  }
  // and the middle of every long stretch between junctions
  for (const e of graph.edges) {
    if (e.road.kind === "service" || e.length < 700) continue;
    points.push({ x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2, heading: e.road.axis === "h" ? 0 : Math.PI / 2 });
  }
  return points;
}
