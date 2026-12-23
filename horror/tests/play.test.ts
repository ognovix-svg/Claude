import { it, expect, describe } from 'vitest';
import { Sim, noInput, SCARES, type Input } from '../src/game/sim';
import { ITEMS, GAPS } from '../src/level/plan';
import { Nav } from '../src/level/nav';
// Бот проходит игру через те же управляющие сигналы, что и человек
export class Bot {
  scares: string[] = []; snds = new Set<string>(); dead = 0; end = false; maxStuck = 0; path: [number, number][] | null = null; pi = 0; key = ''; re = 0; nav = new Nav();
  constructor(public s: Sim) {}
  hunted = 0;
  tick(i: Input) { this.s.step(1 / 60, i); if (this.s.ghost && this.s.m.mode === 'chase' && ++this.hunted > 150) { this.hunted = 0; this.s.wake(); } for (const e of this.s.ev) { if (e.k === 'scare') this.scares.push(e.id); if (e.k === 'snd') this.snds.add(e.n); if (e.k === 'dead') this.dead++; if (e.k === 'end') this.end = true; } this.s.ev = []; }
  turn(x: number, y: number, z: number, i: Input) { const p = this.s.p, a = Math.atan2(-(x - p.x), -(z - p.z)), d = Math.atan2(Math.sin(a - p.yaw), Math.cos(a - p.yaw)), h = Math.hypot(x - p.x, z - p.z); i.dyaw = Math.max(-.09, Math.min(.09, d)); i.dpitch = Math.max(-.08, Math.min(.08, Math.atan2(y - p.eye, h) - p.pitch)); return Math.abs(d); }
  // дойти до точки и нажать «действие», пока не выполнится условие
  goal(x: number, y: number, z: number, id: string, done: () => boolean, run = false, max = 90) {
    const s = this.s; let n = 0; while (!done() && !this.end && n++ < max * 60) {
      const i = noInput(); if (s.reading) { i.use = n % 20 < 3; this.tick(i); continue; } if (s.p.hidden) { i.use = n % 20 < 3; this.tick(i); continue; } if (s.p.dead) return;
      if (s.focus?.id === id && !s.lock) { i.use = n % 12 < 3; this.turn(x, y, z, i); this.tick(i); continue; } const d = Math.hypot(x - s.p.x, z - s.p.z); if (--this.re <= 0 || this.key !== id) { this.re = 45; this.key = id; this.nav.lock(Object.values(s.doors).filter(q => q.locked && !(q.g.key && s.taken.has(q.g.key)) && !(q.g.lock === 'bolt' && q.g.from === s.room())).map(q => q.g.id)); this.path = this.nav.path(s.p.x, s.p.z, x, z); this.pi = 1; }
      const c = this.path; if (!c || d < (id === 'x' ? .2 : 1) && s.sees(s.p.x, s.p.z, x, z) || this.pi >= c.length) { this.turn(x, y, z, i); if (d > (id === 'x' ? .1 : .75)) i.mz = -.35; } else { while (this.pi < c.length - 1 && Math.hypot(c[this.pi][0] - s.p.x, c[this.pi][1] - s.p.z) < .22) this.pi++; const [a, b] = c[this.pi]; const e = this.turn(a, 1.5, b, i); i.mz = e < .9 ? -1 : 0; i.run = run; if (s.room() === 'ward3' && s.p.x > 33 || s.room() === 'dining' && s.p.x < 35) i.crouch = true; }
      const [fx, fz] = s.dir(); for (const q of Object.values(s.doors)) { const [a, b] = q.g.ax === 'z' ? [q.g.p, q.g.at] : [q.g.at, q.g.p]; if (q.g.kind === 'door' && !q.want && Math.hypot(a - s.p.x, b - s.p.z) < 1.2 && c && c.some(([u, v], k) => k >= this.pi - 1 && Math.hypot(u - a, v - b) < 1.6)) { this.turn(a, 1.15, b, i); if (s.focus?.id === q.g.id) i.use = n % 12 < 3; i.mz = Math.hypot(a - s.p.x, b - s.p.z) > .8 ? -.5 : 0; } } void fx; void fz; this.tick(i);
    } expect(done(), `${id} не достигнут, стою ${s.p.x.toFixed(2)},${s.p.z.toFixed(2)} цель ${s.objective()}`).toBe(true);
  }
  take(id: string, run = false) { const t = ITEMS.find(q => q.id === id)!; this.goal(t.x, t.y, t.z, id, () => this.s.taken.has(id), run); }
  wait(t: number, inp: Partial<Input> = {}) { for (let i = 0; i < t * 60; i++) this.tick({ ...noInput(), ...inp }); }
}
const run = (seed: number, ghost = true) => { const s = new Sim(seed); s.ghost = ghost; return new Bot(s); };
describe('прохождение', () => {
  it.each([1, 2, 3])('от вестибюля до концовки, зерно %i', seed => {
    const b = run(seed), s = b.s; b.take('k_arch'); b.take('n_log'); b.take('file'); b.wait(1); b.goal(4, 1.6, 5, 'x', () => !!s.flags.after); b.take('fuse1'); b.goal(18.3, 1.5, 1.6, 'x', () => s.p.z > 1); for (let k = 0; !s.flags.awake && k < 5; k++) { b.goal(29, 1.5, 1.5, 'x', () => s.p.x > 28.5 || !!s.flags.awake); b.goal(8, 1.5, 1.5, 'x', () => s.p.x < 8.5 || !!s.flags.awake); }
    b.take('k_power'); b.wait(2); for (let i = 0; i < 60 * 12 && s.busy('laundry'); i++) b.tick({ ...noInput(), dyaw: .03 }); if (s.m.mode === 'chase') s.wake(); b.take('fuse2'); b.wait(.2); for (let i = 0; i < 60 * 13 && s.busy('mirror'); i++) b.tick(noInput());
    const k = s.spots.findIndex(q => q.kind === 'locker' && Math.abs(q.cx - 21.7) < .1), L = s.spots[k]; for (let tries = 0; tries < 6 && !s.flags.s_locker; tries++) { if (s.m.mode === 'chase') s.wake(); b.goal(L.cx, 1.2, L.cz, 'hide' + k, () => !!s.p.hidden); b.wait(1); } b.wait(12); b.goal(30.9, 1.5, -2, 'x', () => s.room() === 'ward3'); for (let i = 0; i < 1500 && !s.flags.s_bed; i++) { if (i % 500 === 0) b.goal(31.4, 1.5, -5, 'x', () => s.p.z < -4.6); else if (i % 500 === 250) b.goal(31.3, 1.5, -1.3, 'x', () => s.p.z > -1.6); b.tick(noInput()); } b.take('fuse3'); expect(s.fuses).toBe(3); b.goal(33.5, 1.35, 6.4, 'panel', () => !!s.flags.power); b.wait(6); b.goal(40.25, 1.2, 7.45, 'call', () => !!s.flags.lift);
    for (let i = 0; i < 60 * 65 && s.lift.door < 1; i++) b.tick(noInput()); expect(s.lift.floor).toBe(6); b.goal(40.2, 1.2, 8.5, 'ride', () => !!s.flags.ride); b.wait(60); if (process.env.DBG) console.log(seed, b.scares.join(), JSON.stringify(s.flags), s.t.toFixed(0)); expect(b.end).toBe(true); expect(b.dead).toBe(0); expect([...b.scares].sort()).toEqual([...SCARES, 'final'].sort());
  }, 60000);
  it('погоня: Санитар ловит неподвижного игрока, точка сохранения возвращает', () => {
    const b = run(5, false), s = b.s; b.take('k_arch'); b.take('file'); b.goal(4, 1.6, 5, 'x', () => !!s.flags.after); b.take('fuse1'); s.flags.awake = 1; for (const k of SCARES) s.flags['s_' + k] = 1; s.relock(); s.checkpoint(); s.wake(); s.p.light = true; for (let i = 0; i < 60 * 400 && !b.dead; i++) { const n = noInput(); n.mz = i % 240 < 40 ? -1 : 0; n.dyaw = .01; n.run = true; b.tick(n); } expect(b.dead).toBe(1); expect(b.scares).toContain('death'); s.restore(); expect(s.p.dead).toBe(false); expect(s.taken.has('fuse1')).toBe(true); const d = Math.hypot(s.m.x - s.p.x, s.m.z - s.p.z); expect(d).toBeGreaterThan(8);
  }, 60000);
  it('спрятавшегося вне поля зрения не находит, замеченного вытаскивает', () => {
    for (const saw of [false, true]) { const s = new Sim(3), b = new Bot(s); for (const g of GAPS) if (s.doors[g.id] && g.kind === 'door') s.doors[g.id].locked = false; s.flags.awake = 1; for (const k of SCARES) s.flags['s_' + k] = 1; s.relock(); const L = s.spots.find(q => q.kind === 'locker' && Math.abs(q.cx - 22.1) < .1 && q.cz < 4)!; Object.assign(s.p, { x: L.ex, z: L.ez }); s.wake(); Object.assign(s.m, { x: saw ? 16 : 6, z: 1.5, mode: 'chase', seen: saw ? 0 : 3, tx: L.ex, tz: L.ez, wait: 0 }); s.hide(L); b.wait(25); expect(b.dead).toBe(saw ? 1 : 0); if (!saw) expect(s.m.mode).not.toBe('chase'); }
  });
  it('Санитар обходит этаж, не застревает и не проходит сквозь стены', () => { const s = new Sim(11), b = new Bot(s); s.ghost = true; for (const d of Object.values(s.doors)) if (d.g.kind === 'door') d.locked = false; s.flags.awake = 1; for (const k of SCARES) s.flags['s_' + k] = 1; s.relock(); s.p.light = false; s.hide(s.spots.find(q => q.kind === 'locker')!); s.wake(); const rooms = new Set<string>(); let still = 0, worst = 0, lx = 0, lz = 0; for (let i = 0; i < 60 * 600; i++) { b.tick(noInput()); rooms.add(roomId(s)); if (Math.hypot(s.m.x - lx, s.m.z - lz) < .001) still++; else still = 0; lx = s.m.x; lz = s.m.z; worst = Math.max(worst, still); expect(s.nav.inside(s.m.x, s.m.z)).toBe(true); } expect(rooms.size).toBeGreaterThan(6); expect(worst / 60).toBeLessThan(12); }, 60000);
});
import { roomOf } from '../src/level/plan'; const roomId = (s: Sim) => roomOf(s.m.x, s.m.z)?.id ?? '';
