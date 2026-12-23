import { it, expect, describe } from 'vitest';
import { Nav, hit, pathLen } from '../src/level/nav';
import { ITEMS, ROOMS, WAY, PROPS, GAPS, roomOf } from '../src/level/plan';
const nav = new Nav();
describe('план этажа', () => {
  it('из вестибюля достижимы все комнаты и предметы', () => { for (const [r, x, z] of WAY) expect(nav.path(4.5, -5, x, z), r).toBeTruthy(); for (const i of ITEMS) { const c = nav.path(4.5, -5, i.x, i.z); expect(c, i.id).toBeTruthy(); const e = c![c!.length - 1]; expect(Math.hypot(e[0] - i.x, e[1] - i.z), i.id).toBeLessThan(1.5); } });
  it('до открытия дверей доступны только вестибюль, регистратура, коридор, лифтовый холл', () => { nav.lock(GAPS.filter(g => g.lock).map(g => g.id)); const can = WAY.filter(w => nav.path(4.5, -5, w[1], w[2])).map(w => w[0]); expect([...new Set(can)].sort()).toEqual(['hall', 'lifthall', 'lobby', 'recep']); nav.lock([]); });
  it('путь не проходит сквозь стены', () => { for (const a of WAY) for (const b of WAY) { const p = nav.path(a[1], a[2], b[1], b[2])!; for (let i = 1; i < p.length; i++) for (let t = 0; t <= 1; t += .1) { const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t; expect(nav.boxes.some(q => q.y0 < .9 && hit(q, x, z, .12)), `${a} ${b} ${x} ${z}`).toBe(false); } } });
  it('мебель стоит внутри комнат и не перекрывает двери', () => { for (const p of PROPS) expect(roomOf(p[1], p[2]), p.join()).toBeTruthy(); for (const g of GAPS) if (g.kind !== 'lift') { const [x, z] = g.ax === 'z' ? [g.p, g.at] : [g.at, g.p]; for (const b of nav.boxes) if (b.prop !== undefined) expect(hit(b, x, z, .75), g.id + ' ' + PROPS[b.prop]).toBe(false); } });
  it('в каждой комнате с монстром есть второй выход или укрытие', () => { for (const r of ROOMS) { if (r.id === 'lift') continue; const n = GAPS.filter(g => g.a === r.id || g.b === r.id).length, h = PROPS.some(p => (p[0] === 'locker' || p[0] === 'bed') && roomOf(p[1], p[2])?.id === r.id); expect(n >= 2 || h, r.id).toBe(true); } });
  it('есть обходная петля через служебный ход', () => { const d = pathLen(nav.path(11.6, 1.5, 25.6, 1.5)!); nav.lock([]); const s = pathLen(nav.path(11.6, 8, 25.6, 8)!); expect(d).toBeLessThan(16); expect(s).toBeLessThan(26); });
});
