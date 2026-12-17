import { dist } from "./geometry.js";

const CORNER_SLIDE = 0.3; // of its speed, how fast a mover rounds a corner it ran into head-on

// Coarse tile grid shared by movement collision, line of sight, hearing
// occlusion and A* pathfinding. Registered as the "NavGrid" game service.
export class NavGrid {
  constructor(width, height, cell = 20) {
    this.cell = cell;
    this.width = width;
    this.height = height;
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(height / cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
    this.road = new Uint8Array(this.cols * this.rows);
    // Rubble in a doorway (see addRubble): solid like furniture, but only to anyone coming in
    this.rubble = new Uint8Array(this.cols * this.rows);
    this.inwardX = new Int8Array(this.cols * this.rows);
    this.inwardY = new Int8Array(this.cols * this.rows);
  }

  inBounds(cx, cy) {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows;
  }
  idx(cx, cy) {
    return cy * this.cols + cx;
  }
  cellOf(v) {
    return Math.floor(v / this.cell);
  }
  centerOf(c) {
    return c * this.cell + this.cell / 2;
  }

  fillRect(layer, x, y, w, h, value) {
    const x0 = Math.max(0, this.cellOf(x));
    const y0 = Math.max(0, this.cellOf(y));
    const x1 = Math.min(this.cols - 1, this.cellOf(x + w - 0.001));
    const y1 = Math.min(this.rows - 1, this.cellOf(y + h - 0.001));
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) layer[this.idx(cx, cy)] = value;
  }
  // Walls block movement and sight
  blockRect(x, y, w, h) {
    this.fillRect(this.blocked, x, y, w, h, 1);
  }
  // Furniture blocks movement but not sight
  blockLow(x, y, w, h) {
    const keep = this.blocked.slice();
    this.fillRect(this.blocked, x, y, w, h, 2);
    for (let i = 0; i < keep.length; i++) if (keep[i] === 1) this.blocked[i] = 1;
  }
  clearRect(x, y, w, h) {
    this.fillRect(this.blocked, x, y, w, h, 0);
  }
  // Fills a doorway with rubble. (nx, ny) is the way in: a step against it (out of the building) goes
  // through, so nobody caught inside is walled in, but nothing can enter. Furniture and walls stay as
  // they are.
  addRubble(x, y, w, h, nx, ny) {
    this.eachCell(x, y, w, h, (i) => {
      if (this.blocked[i]) return;
      this.blocked[i] = 2;
      this.rubble[i] = 1;
      this.inwardX[i] = nx;
      this.inwardY[i] = ny;
    });
  }
  clearRubble(x, y, w, h) {
    this.eachCell(x, y, w, h, (i) => {
      if (!this.rubble[i]) return;
      this.rubble[i] = 0;
      this.blocked[i] = 0;
    });
  }
  eachCell(x, y, w, h, fn) {
    const x0 = Math.max(0, this.cellOf(x));
    const y0 = Math.max(0, this.cellOf(y));
    const x1 = Math.min(this.cols - 1, this.cellOf(x + w - 0.001));
    const y1 = Math.min(this.rows - 1, this.cellOf(y + h - 0.001));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) fn(this.idx(cx, cy));
  }
  markRoad(x, y, w, h) {
    this.fillRect(this.road, x, y, w, h, 1);
  }

  // Anything solid to a car (walls and furniture); the world edge counts as solid
  isSolidCell(cx, cy) {
    return !this.inBounds(cx, cy) || this.blocked[this.idx(cx, cy)] !== 0;
  }

  // Opaque = walls only. Used for sight lines and sound occlusion.
  isBlockedAt(px, py) {
    const cx = this.cellOf(px);
    const cy = this.cellOf(py);
    return !this.inBounds(cx, cy) || this.blocked[this.idx(cx, cy)] === 1;
  }

  // Walks the blocked cells a circle overlaps and calls fn(nearestX, nearestY, cellX, cellY, distSquared) for each;
  // fn returns true to stop. (dx, dy) is the step being tried: rubble lets it through when it leads out of the
  // building. `avoid` is an optional Set of cell indices that count as solid for this query only (see findPath).
  eachContact(x, y, r, dx, dy, avoid, fn) {
    const x0 = this.cellOf(x - r);
    const x1 = this.cellOf(x + r);
    const y0 = this.cellOf(y - r);
    const y1 = this.cellOf(y + r);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (this.inBounds(cx, cy)) {
          const i = this.idx(cx, cy);
          if (!this.blocked[i] && !avoid?.has(i)) continue;
          if (this.blocked[i] && this.rubble[i] && dx * this.inwardX[i] + dy * this.inwardY[i] < 0) continue;
        }
        const rx = cx * this.cell;
        const ry = cy * this.cell;
        const nx = Math.max(rx, Math.min(x, rx + this.cell));
        const ny = Math.max(ry, Math.min(y, ry + this.cell));
        const d2 = (x - nx) ** 2 + (y - ny) ** 2;
        if (d2 < r * r && fn(nx, ny, cx, cy, d2)) return true;
      }
    }
    return false;
  }

  circleBlocked(x, y, r, dx = 0, dy = 0, avoid = null) {
    return this.eachContact(x, y, r, dx, dy, avoid, () => true);
  }

  // The surface a circle is pressed into: the unit normal pointing out of it (from the nearest point of the deepest
  // overlapped cell to the circle's centre), how far in it is, and whether that point is a convex corner of the obstacle (a cell vertex
  // with open ground on both sides of it) as opposed to a flat face. Null if the circle is clear.
  contactAt(x, y, r, dx = 0, dy = 0) {
    let best = null;
    this.eachContact(x, y, r, dx, dy, null, (nx, ny, cx, cy, d2) => {
      if (best && d2 >= best.d2) return false;
      best = { nx, ny, cx, cy, d2 };
      return false;
    });
    if (!best) return null;
    const d = Math.sqrt(best.d2);
    // centre exactly on the cell (it should not be): no direction to give
    if (d < 1e-6) return { nx: 0, ny: 0, depth: 0, corner: false };
    const rx = best.cx * this.cell;
    const ry = best.cy * this.cell;
    const onX = best.nx === rx || best.nx === rx + this.cell;
    const onY = best.ny === ry || best.ny === ry + this.cell;
    let corner = false;
    if (onX && onY) {
      const sx = best.nx === rx ? -1 : 1;
      const sy = best.ny === ry ? -1 : 1;
      const open = (ox, oy) => this.inBounds(best.cx + ox, best.cy + oy) && !this.blocked[this.idx(best.cx + ox, best.cy + oy)];
      corner = open(sx, 0) && open(0, sy) && open(sx, sy);
    }
    return { nx: (x - best.nx) / d, ny: (y - best.ny) / d, depth: r - d, corner };
  }

  // Moves a circle by (dx, dy), sliding along whatever it runs into. It makes the move and then pushes the circle
  // back out along the surface it ended up pressed into (the contact normal), so what is left of the move is the
  // part along that surface. A wall is slid along as before; a convex corner is rounded, where testing each axis on
  // its own stopped the mover dead whenever both were blocked at once. Straight into a corner there is no side to
  // slide to, so it goes round on the side the motion leans towards (and always some).
  moveCircle(x, y, dx, dy, r) {
    if (!this.circleBlocked(x + dx, y + dy, r, dx, dy)) return { x: x + dx, y: y + dy, hitX: false, hitY: false };
    const out = this.pushOut(x, y, x + dx, y + dy, dx, dy, r);
    if (out) {
      const speed = Math.hypot(dx, dy);
      if (out.corner && Math.hypot(out.x - x, out.y - y) < speed * CORNER_SLIDE) {
        // head-on to a corner: take the side the motion already leans towards
        const side = out.nx * dy - out.ny * dx >= 0 ? 1 : -1;
        const tx = -out.ny * side * speed * CORNER_SLIDE;
        const ty = out.nx * side * speed * CORNER_SLIDE;
        const round = this.pushOut(x, y, x + tx, y + ty, tx, ty, r);
        if (round) return { x: round.x, y: round.y, hitX: Math.abs(out.nx) > 0.35, hitY: Math.abs(out.ny) > 0.35 };
      }
      return { x: out.x, y: out.y, hitX: Math.abs(out.nx) > 0.35, hitY: Math.abs(out.ny) > 0.35 };
    }
    // A pocket the push cannot get out of in a few passes (an inside corner): one axis at a time, as a last resort
    let nx = x + dx;
    let hitX = false;
    let hitY = false;
    if (this.circleBlocked(nx, y, r, dx, 0)) {
      nx = x;
      hitX = true;
    }
    let ny = y + dy;
    if (this.circleBlocked(nx, ny, r, 0, dy)) {
      ny = y;
      hitY = true;
    }
    return { x: nx, y: ny, hitX, hitY };
  }

  // Takes a circle that wants to be at (px, py) and pushes it out of whatever it overlaps there, along each contact
  // normal in turn. Null if a few passes do not get it clear. `corner` and (nx, ny) describe the first contact.
  pushOut(x, y, px, py, dx, dy, r) {
    let first = null;
    for (let pass = 0; pass < 4; pass++) {
      const c = this.contactAt(px, py, r, dx, dy);
      if (!c) return first ? { x: px, y: py, nx: first.nx, ny: first.ny, corner: first.corner } : { x: px, y: py, nx: 0, ny: 0, corner: false };
      first ??= c;
      px += c.nx * (c.depth + 1e-3);
      py += c.ny * (c.depth + 1e-3);
    }
    return this.circleBlocked(px, py, r, dx, dy) ? null : { x: px, y: py, nx: first.nx, ny: first.ny, corner: first.corner };
  }

  // How far a ray (unit direction dx, dy) travels from (x, y) before it enters a wall cell, up to `max`.
  // Walks the grid cell by cell, so no wall can be stepped over, however thin the corner it clips.
  // `skipCx, skipCy` is a cell that does not count (the cell a sight line ends in).
  rayHit(x, y, dx, dy, max, skipCx = -1, skipCy = -1) {
    if (!Number.isFinite(x + y + dx + dy)) return max;
    let cx = this.cellOf(x);
    let cy = this.cellOf(y);
    if ((cx !== skipCx || cy !== skipCy) && this.isBlockedAt(x, y)) return 0;
    const c = this.cell;
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const deltaX = dx !== 0 ? Math.abs(c / dx) : Infinity;
    const deltaY = dy !== 0 ? Math.abs(c / dy) : Infinity;
    let nextX = dx !== 0 ? ((dx > 0 ? (cx + 1) * c - x : x - cx * c) / Math.abs(dx)) : Infinity;
    let nextY = dy !== 0 ? ((dy > 0 ? (cy + 1) * c - y : y - cy * c) / Math.abs(dy)) : Infinity;
    // a ray crosses at most one cell edge per `c` of its length in each axis
    for (let guard = Math.ceil((max / c) * 2) + 4; guard > 0; guard--) {
      let t;
      if (nextX < nextY) {
        t = nextX;
        nextX += deltaX;
        cx += stepX;
      } else {
        t = nextY;
        nextY += deltaY;
        cy += stepY;
      }
      if (t >= max) return max;
      if (cx === skipCx && cy === skipCy) continue;
      if (this.isBlockedAt(cx * c + c / 2, cy * c + c / 2)) return t;
    }
    return max;
  }

  // True when no wall sits between the two points (the cell the line ends in is not counted)
  lineClear(x0, y0, x1, y1) {
    const d = dist(x0, y0, x1, y1);
    if (d === 0) return true;
    return this.rayHit(x0, y0, (x1 - x0) / d, (y1 - y0) / d, d, this.cellOf(x1), this.cellOf(y1)) >= d;
  }

  // Number of separate wall crossings on the line (used to muffle sound)
  wallsAlong(x0, y0, x1, y1) {
    const d = dist(x0, y0, x1, y1);
    const steps = Math.ceil(d / (this.cell / 2));
    let walls = 0;
    let inside = false;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const hit = this.isBlockedAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      if (hit && !inside) walls++;
      inside = hit;
    }
    return walls;
  }

  circleLineClear(x0, y0, x1, y1, r, avoid = null) {
    const d = dist(x0, y0, x1, y1);
    const steps = Math.ceil(d / (this.cell / 2));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.circleBlocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, 0, 0, avoid)) return false;
    }
    return true;
  }

  walkable(cx, cy, roadOnly, avoid = null) {
    if (!this.inBounds(cx, cy)) return false;
    const i = this.idx(cx, cy);
    if (this.blocked[i] || avoid?.has(i)) return false;
    return !roadOnly || this.road[i] === 1;
  }

  // Closest walkable cell centre to a pixel position
  nearestFree(px, py, roadOnly = false, avoid = null) {
    const cx = this.cellOf(px);
    const cy = this.cellOf(py);
    if (this.walkable(cx, cy, roadOnly, avoid))
      return { x: this.centerOf(cx), y: this.centerOf(cy) };
    for (let ring = 1; ring < 40; ring++) {
      let best = null;
      let bestD = Infinity;
      for (let oy = -ring; oy <= ring; oy++) {
        for (let ox = -ring; ox <= ring; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== ring) continue;
          if (!this.walkable(cx + ox, cy + oy, roadOnly, avoid)) continue;
          const d = dist(px, py, this.centerOf(cx + ox), this.centerOf(cy + oy));
          if (d < bestD) {
            bestD = d;
            best = { x: this.centerOf(cx + ox), y: this.centerOf(cy + oy) };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  // A* over the grid. Returns an array of {x, y} waypoints (empty if none). `avoid` is a Set of cell indices to
  // route round for this search only: things in the way that are not part of the map, such as parked cars
  // (see utils/heist/obstacles.js). Cells right at the start are never avoided, so someone standing against
  // one can still walk away from it.
  findPath(sx, sy, gx, gy, { roadOnly = false, radius = 8, avoid: avoidAll = null, maxNodes = Math.floor(this.cols * this.rows * 0.4) } = {}) {
    let avoid = avoidAll?.size ? avoidAll : null;
    if (avoid) {
      const scx = this.cellOf(sx);
      const scy = this.cellOf(sy);
      const near = [];
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (this.inBounds(scx + ox, scy + oy) && avoid.has(this.idx(scx + ox, scy + oy))) near.push(this.idx(scx + ox, scy + oy));
      if (near.length) {
        avoid = new Set(avoid);
        for (const i of near) avoid.delete(i);
      }
    }
    const start = this.nearestFree(sx, sy, roadOnly);
    const goal = this.nearestFree(gx, gy, roadOnly, avoid);
    if (!start || !goal) return [];
    const scx = this.cellOf(start.x);
    const scy = this.cellOf(start.y);
    const gcx = this.cellOf(goal.x);
    const gcy = this.cellOf(goal.y);
    const startI = this.idx(scx, scy);
    const goalI = this.idx(gcx, gcy);
    if (startI === goalI) return [{ x: goal.x, y: goal.y }];

    const g = new Map([[startI, 0]]);
    const came = new Map();
    const closed = new Set();
    const heap = [[0, startI]];
    const push = (item) => {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const h = (cx, cy) => {
      const dx = Math.abs(cx - gcx);
      const dy = Math.abs(cy - gcy);
      return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };

    let nodes = 0;
    let found = false;
    while (heap.length && nodes++ < maxNodes) {
      const [, cur] = pop();
      if (cur === goalI) {
        found = true;
        break;
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      const cx = cur % this.cols;
      const cy = (cur / this.cols) | 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = cx + ox;
          const ny = cy + oy;
          if (!this.walkable(nx, ny, roadOnly, avoid)) continue;
          if (ox && oy && (!this.walkable(cx + ox, cy, roadOnly, avoid) || !this.walkable(cx, cy + oy, roadOnly, avoid)))
            continue;
          const ni = this.idx(nx, ny);
          if (closed.has(ni)) continue;
          const cost = g.get(cur) + (ox && oy ? Math.SQRT2 : 1);
          if (cost < (g.get(ni) ?? Infinity)) {
            g.set(ni, cost);
            came.set(ni, cur);
            push([cost + h(nx, ny), ni]);
          }
        }
      }
    }
    if (!found) return [];

    const cells = [];
    for (let i = goalI; i !== undefined; i = came.get(i)) {
      cells.push({ x: this.centerOf(i % this.cols), y: this.centerOf((i / this.cols) | 0) });
      if (i === startI) break;
    }
    cells.reverse();
    return this.smooth(cells, radius, avoid);
  }

  // String-pulling: drop waypoints we can skip without clipping a wall
  smooth(points, radius, avoid = null) {
    if (points.length <= 2) return points.slice(1);
    const out = [];
    let anchor = 0;
    while (anchor < points.length - 1) {
      let next = anchor + 1;
      for (let j = points.length - 1; j > anchor + 1; j--) {
        if (
          this.circleLineClear(points[anchor].x, points[anchor].y, points[j].x, points[j].y, radius, avoid)
        ) {
          next = j;
          break;
        }
      }
      out.push(points[next]);
      anchor = next;
    }
    return out;
  }
}
