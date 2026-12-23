// Коллайдеры, сетка проходимости 0,25 м, поиск пути и прямая видимость. Без зависимости от Three.js.
import { ROOMS, GAPS, PROPS, SIZE, type Gap } from './plan';
export interface Box { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; tall: boolean; door?: string; prop?: number }
const T = .15;
export function footprint(t: string, x: number, z: number, r: number) { const [w, d, h, tall] = SIZE[t]; const [a, b] = r % 2 ? [d, w] : [w, d]; return { x0: x - a / 2, x1: x + a / 2, z0: z - b / 2, z1: z + b / 2, y0: 0, y1: h, tall }; }
export const doorBox = (g: Gap): Box => g.ax === 'z' ? { x0: g.p - g.w / 2, x1: g.p + g.w / 2, z0: g.at - .05, z1: g.at + .05, y0: 0, y1: g.h, tall: true, door: g.id } : { x0: g.at - .05, x1: g.at + .05, z0: g.p - g.w / 2, z1: g.p + g.w / 2, y0: 0, y1: g.h, tall: true, door: g.id };
// Стены комнаты: отрезки вдоль стороны с вырезами под проёмы
export function wallRuns(id: string, side: 'n' | 's' | 'w' | 'e') {
  const r = ROOMS.find(q => q.id === id)!.r, horiz = side === 'n' || side === 's', line = side === 'n' ? r[1] : side === 's' ? r[3] : side === 'w' ? r[0] : r[2], [lo, hi] = horiz ? [r[0], r[2]] : [r[1], r[3]];
  const cuts = GAPS.filter(g => (g.ax === 'z') === horiz && Math.abs(g.at - line) < .2 && (g.a === id || g.b === id)).sort((p, q) => p.p - q.p); const runs: [number, number][] = []; let c = lo;
  for (const g of cuts) { runs.push([c, g.p - g.w / 2]); c = g.p + g.w / 2; } runs.push([c, hi]); return { line, lo, hi, cuts, runs, horiz };
}
export function staticBoxes(): Box[] {
  const out: Box[] = [];
  for (const R of ROOMS) for (const s of ['n', 's', 'w', 'e'] as const) {
    const w = wallRuns(R.id, s), o = s === 'n' || s === 'w' ? -1 : 1;
    for (const [a, b] of w.runs) { const p0 = Math.min(w.line, w.line + o * T), p1 = Math.max(w.line, w.line + o * T), A = a === w.lo ? a - T : a, B = b === w.hi ? b + T : b; out.push(w.horiz ? { x0: A, x1: B, z0: p0, z1: p1, y0: 0, y1: 4, tall: true } : { x0: p0, x1: p1, z0: A, z1: B, y0: 0, y1: 4, tall: true }); }
  }
  for (const g of GAPS) if (g.kind === 'crawl') out.push({ x0: g.at - T, x1: g.at + T, z0: g.p - g.w / 2, z1: g.p + g.w / 2, y0: g.h, y1: 4, tall: true });
  PROPS.forEach((p, i) => out.push({ ...footprint(p[0], p[1], p[2], p[3]), prop: i })); return out;
}
export const C = .25, OX = -.5, OZ = -9, NX = 180, NZ = 88;
export const cell = (x: number, z: number) => Math.floor((x - OX) / C) + Math.floor((z - OZ) / C) * NX;
export const pos = (c: number): [number, number] => [OX + (c % NX + .5) * C, OZ + (Math.floor(c / NX) + .5) * C];
export const hit = (b: Box, x: number, z: number, r: number) => { const dx = x - Math.max(b.x0, Math.min(x, b.x1)), dz = z - Math.max(b.z0, Math.min(z, b.z1)); return dx * dx + dz * dz < r * r; };
export class Nav {
  boxes = staticBoxes(); free = new Uint8Array(NX * NZ); gate = new Int16Array(NX * NZ).fill(-1); blocked = new Set<number>();
  constructor() {
    const R = .29; for (let c = 0; c < NX * NZ; c++) { const [x, z] = pos(c); this.free[c] = this.inside(x, z) && !this.boxes.some(b => b.y0 < .9 && hit(b, x, z, R)) ? 1 : 0; }
    GAPS.forEach((g, i) => { if (g.kind === 'arch') return; for (let c = 0; c < NX * NZ; c++) { const [x, z] = pos(c), [u, v] = g.ax === 'z' ? [x, z] : [z, x]; if (Math.abs(v - g.at) < .3 && Math.abs(u - g.p) < g.w / 2) this.gate[c] = i; } });
  }
  inside(x: number, z: number) { return ROOMS.some(({ r }) => x > r[0] && x < r[2] && z > r[1] && z < r[3]) || GAPS.some(g => { const [u, v] = g.ax === 'z' ? [x, z] : [z, x]; return Math.abs(v - g.at) <= .2 && Math.abs(u - g.p) < g.w / 2; }); }
  ok(c: number) { return this.free[c] === 1 && !this.blocked.has(this.gate[c]); }
  // Запереть или отпереть проёмы для поиска пути
  lock(ids: string[]) { this.blocked = new Set(ids.map(i => GAPS.findIndex(g => g.id === i))); }
  near(x: number, z: number): number { const c = cell(x, z); if (this.ok(c)) return c; let best = -1, bd = 1e9; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const k = c + i + j * NX; if (k < 0 || k >= NX * NZ || !this.ok(k)) continue; const [a, b] = pos(k), d = Math.hypot(a - x, b - z); if (d < bd && !this.wall(x, z, a, b)) { bd = d; best = k; } } return best; }
  private wall(x: number, z: number, a: number, b: number) { return this.boxes.some(q => q.prop === undefined && seg(q, x, z, a, b)); }
  private g = new Float32Array(NX * NZ); private from = new Int32Array(NX * NZ); private st = new Int32Array(NX * NZ); private run = 0;
  path(x: number, z: number, tx: number, tz: number): [number, number][] | null {
    const s = this.near(x, z), e = this.near(tx, tz); if (s < 0 || e < 0) return null; const [ex, ez] = pos(e); this.run++; const heap: [number, number][] = [[0, s]]; this.g[s] = 0; this.st[s] = this.run; this.from[s] = -1; const done = new Set<number>();
    const push = (f: number, c: number) => { heap.push([f, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t[1]; };
    while (heap.length) {
      const c = pop(); if (done.has(c)) continue; done.add(c); if (c === e) { const cs: [number, number][] = []; for (let k = c; k >= 0; k = this.from[k]) cs.push(pos(k)); cs.reverse(); return this.smooth(cs); }
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const n = c + dx + dz * NX; if (!this.ok(n) || (dx && dz && (!this.ok(c + dx) || !this.ok(c + dz * NX)))) continue; const g = this.g[c] + Math.hypot(dx, dz) * C; if (this.st[n] === this.run && this.g[n] <= g + 1e-5) continue; this.st[n] = this.run; this.g[n] = g; this.from[n] = c; const [a, b] = pos(n); push(g + Math.hypot(a - ex, b - ez), n); }
    } return null;
  }
  // Срезаем углы, пока прямая идёт по свободным клеткам
  private smooth(p: [number, number][]) { const out = [p[0]]; let i = 0; while (i < p.length - 1) { let j = Math.min(p.length - 1, i + 40); while (j > i + 1 && !this.clear(p[i], p[j])) j--; out.push(p[j]); i = j; } return out; }
  private clear(a: [number, number], b: [number, number]) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / .1); for (let i = 0; i <= n; i++) { const t = i / n; if (!this.ok(cell(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))) return false; } return true; }
}
export const pathLen = (p: [number, number][]) => p.reduce((s, q, i) => i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
// Пересекает ли отрезок прямоугольник
export function seg(b: Box, x0: number, z0: number, x1: number, z1: number) { let a = 0, c = 1; const dx = x1 - x0, dz = z1 - z0; for (const [o, d, l, h] of [[x0, dx, b.x0, b.x1], [z0, dz, b.z0, b.z1]]) { if (Math.abs(d) < 1e-9) { if (o < l || o > h) return false; continue; } let p = (l - o) / d, q = (h - o) / d; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); c = Math.min(c, q); if (a > c) return false; } return true; }
