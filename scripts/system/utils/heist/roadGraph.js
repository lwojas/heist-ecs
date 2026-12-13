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
  edges.forEach((e, i) => (e.id = i));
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

const roadWidth = (e) => Math.min(e.road.w, e.road.h);

// Shortest route along the centrelines from one point to another, as the waypoints to drive through.
// The search is over *directed* edges (an edge and the junction it is driven towards), so a car's way of
// arriving matters:
//  - a junction is never answered with a reversal back down the road just driven (only a dead end turns
//    a car round);
//  - `heading` (radians, the way a moving car points) makes the junction behind it a U-turn: a road
//    narrower than `uTurnMinWidth` does not allow one (the car carries on to a junction and loops round),
//    a wider one costs `uTurnPenalty`;
//  - `commit` is the waypoint the car is already driving to: if it is on the road the car is on, that is
//    the way it goes, so a new route does not change its mind about a junction it is approaching.
// Without a route that obeys the U-turn rule it is relaxed rather than leaving the car with no path.
export function roadRoute(roads, from, to, { heading = null, uTurnPenalty = 500, uTurnMinWidth = 0, avoidDead = true, commit = null } = {}) {
  const graph = roadGraph(roads);
  const P = project(graph, from);
  const Q = project(graph, to);
  if (!P || !Q) return [];
  const behind = (n) => heading !== null && Math.hypot(n.x - P.x, n.y - P.y) > 1 && Math.cos(Math.atan2(n.y - P.y, n.x - P.x) - heading) < -0.3;
  const found = search(graph, P, Q, { behind, uTurnPenalty, uTurnMinWidth, avoidDead, commit });
  if (found) return found;
  if (uTurnMinWidth > 0 || commit) return search(graph, P, Q, { behind, uTurnPenalty, uTurnMinWidth: 0, avoidDead, commit: null }) ?? [];
  return [];
}

function search(graph, P, Q, { behind, uTurnPenalty, uTurnMinWidth, avoidDead, commit }) {
  const sameEdge = P.edge === Q.edge;
  // Q is ahead of the car on the road it is on: just drive to it
  if (sameEdge && !behind(Q)) return [{ x: Q.x, y: Q.y }];
  const goals = new Set([Q.edge.a, Q.edge.b]);
  const best = new Map(); // "edge:node" -> cost
  const key = (e, n) => `${e.id}:${n.id}`;
  const open = [];
  const push = (edge, node, cost, prev) => {
    if (cost >= (best.get(key(edge, node)) ?? Infinity)) return;
    best.set(key(edge, node), cost);
    open.push({ edge, node, cost, prev });
  };
  const committed = commit ? [P.edge.a, P.edge.b].find((n) => Math.hypot(n.x - commit.x, n.y - commit.y) < 2) : null;
  for (const n of [P.edge.a, P.edge.b]) {
    if (committed && n !== committed) continue;
    let cost = Math.hypot(n.x - P.x, n.y - P.y);
    if (!committed && behind(n)) {
      if (roadWidth(P.edge) < uTurnMinWidth) continue;
      cost += uTurnPenalty;
    }
    push(P.edge, n, cost, null);
  }
  let reached = null;
  let reachedCost = Infinity;
  while (open.length) {
    open.sort((x, y) => x.cost - y.cost);
    const cur = open.shift();
    if (cur.cost > best.get(key(cur.edge, cur.node))) continue;
    if (cur.cost > reachedCost) break;
    const { edge, node } = cur;
    // arriving over Q's own road means having driven past Q: that does not count as reaching it
    if (goals.has(node) && edge !== Q.edge) {
      const total = cur.cost + Math.hypot(node.x - Q.x, node.y - Q.y);
      if (total < reachedCost) {
        reachedCost = total;
        reached = cur;
      }
    }
    for (const f of node.edges) {
      // only a dead end turns a car round
      if (f === edge && node.edges.length > 1) continue;
      const m = f.a === node ? f.b : f.a;
      // dead-end spurs are only entered when they are the destination
      if (avoidDead && m.dead && !goals.has(m)) continue;
      push(f, m, cur.cost + f.length, cur);
    }
  }
  // Q is behind the car on its own road: turning round there is the alternative to the loop, if allowed
  const uTurnCost = sameEdge && !committed && roadWidth(P.edge) >= uTurnMinWidth ? Math.hypot(Q.x - P.x, Q.y - P.y) + uTurnPenalty : Infinity;
  if (!reached || uTurnCost <= reachedCost) return sameEdge ? [{ x: Q.x, y: Q.y }] : null;
  const path = [];
  for (let st = reached; st; st = st.prev) path.unshift({ x: st.node.x, y: st.node.y });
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
