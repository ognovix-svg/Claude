// Вся логика игры без отрисовки и звука: шаг по времени, события наружу. Тест проходит её от начала до конца.
import { GAPS, ITEMS, LAMPS, NOTES, PROPS, ROOMS, SIZE, WAY, roomOf, type Gap, type Item } from '../level/plan';
import { Nav, doorBox, hit, seg, cell, pathLen, type Box } from '../level/nav';
export type Ev = { k: 'snd'; n: string; x?: number; y?: number; z?: number; v?: number; rate?: number } | { k: 'say'; t: string; d?: number } | { k: 'note'; id: string } | { k: 'shake'; v: number } | { k: 'flash'; v: number } | { k: 'scare'; id: string } | { k: 'dead' } | { k: 'end' } | { k: 'save' } | { k: 'pop'; id: string } | { k: 'hurt' };
export interface Input { mx: number; mz: number; run: boolean; crouch: boolean; use: boolean; light: boolean; dyaw: number; dpitch: number }
export const noInput = (): Input => ({ mx: 0, mz: 0, run: false, crouch: false, use: false, light: false, dyaw: 0, dpitch: 0 });
export interface Door { g: Gap; ang: number; want: number; locked: boolean; sp: number }
export interface Spot { id: number; kind: 'locker' | 'bed'; x: number; z: number; yaw: number; ex: number; ez: number; y: number; cx: number; cz: number }
export type Mode = 'off' | 'puppet' | 'patrol' | 'listen' | 'inv' | 'chase' | 'search';
export type Pose = 'stand' | 'walk' | 'chase' | 'listen' | 'peek' | 'under' | 'grab' | 'reach';
type Seq = Generator<number | (() => boolean), void, void>;
const PI = Math.PI, ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), toward = (a: number, b: number, s: number) => a < b ? Math.min(b, a + s) : Math.max(b, a - s);
export const FUSES = ['fuse1', 'fuse2', 'fuse3']; export const SCARES = ['window', 'gurney', 'silhouette', 'mirror', 'bed', 'laundry', 'locker'];
export const T = { walk: 2.35, run: 4.4, tired: 3.2, crouch: 1.25, stamina: 6.5, patrol: 1.25, inv: 2.0, chase: 4.0, rage: 4.15, battery: 330, lift: 60, burst: .95 };
export class Sim {
  nav = new Nav(); t = 0; ev: Ev[] = []; rnd: () => number;
  p = { x: 4.5, z: -7.2, yaw: PI, pitch: 0, eye: 1.62, vx: 0, vz: 0, crouch: false, stam: 1, tired: false, bat: .85, light: false, forced: 0, bob: 0, step: 0, hidden: null as Spot | null, hideT: 0, dead: false, moving: 0 };
  m = { mode: 'off' as Mode, x: 39, z: -6.4, y: 0, yaw: 0, vis: false, mirror: false, pose: 'stand' as Pose, scream: false, sp: 0, path: null as [number, number][] | null, pi: 0, re: 0, wait: 0, aware: 0, seen: 99, tx: 0, tz: 0, heat: 0, cool: 0, foot: 0, gate: -1, gateT: 0, left: 0, spots: [] as Spot[], alpha: 1 };
  doors: Record<string, Door> = {}; flags: Record<string, number> = {}; taken = new Set<string>(); lamps: Record<string, 'off' | 'on' | 'flick'> = {}; spots: Spot[] = [];
  gurney = { x: 14.5, z: 2.6, yaw: PI / 2, on: false, box: null as Box | null }; lift = { t: -1, floor: 1, door: 0, want: 0, moving: false }; cam: { x: number; y: number; z: number; s: number } | null = null; lock = false; tense = 0; focus: { id: string; n: string } | null = null; reading: string | null = null; over = false;
  private seqs: { g: Seq; w: number | (() => boolean); id: string }[] = []; private lastScare = -99; save = ''; private useWas = false; private lightWas = false; ghost = false;
  constructor(seed = 7) {
    let a = seed; this.rnd = () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (const g of GAPS) if (g.kind === 'door' || g.kind === 'lift') this.doors[g.id] = { g, ang: 0, want: 0, locked: !!g.lock, sp: 2.4 };
    for (const l of LAMPS) this.lamps[l.id] = l.s;
    PROPS.forEach(([k, x, z, r], i) => {
      if (k === 'locker') { const yaw = r * PI / 2; this.spots.push({ id: i, kind: 'locker', x: x + Math.sin(yaw) * .31, z: z + Math.cos(yaw) * .31, yaw: yaw + PI, ex: x + Math.sin(yaw) * .72, ez: z + Math.cos(yaw) * .72, y: 1.55, cx: x, cz: z }); }
      if (k === 'bed') for (const s of [1, -1]) { const ax = r % 2 ? 0 : s, az = r % 2 ? s : 0, ex = x + ax * .85, ez = z + az * .85; if (this.nav.free[cell(ex, ez)]) { this.spots.push({ id: i, kind: 'bed', x: x + ax * .12, z: z + az * .12, yaw: Math.atan2(-ax, -az), ex, ez, y: .3, cx: x, cz: z }); break; } }
    });
    this.relock(); this.p.yaw = PI; this.save = this.snapshot();
  }
  // ---------- служебное ----------
  emit(e: Ev) { this.ev.push(e); } snd(n: string, x?: number, z?: number, v = 1, y = 1.2, rate = 1) { this.emit({ k: 'snd', n, x, y, z, v, rate }); } say(t: string, d = 4.5) { this.emit({ k: 'say', t, d }); }
  run(id: string, g: Seq) { this.seqs.push({ g, w: 0, id }); } busy(id?: string) { return this.seqs.some(s => !id || s.id === id); } get fuses() { return FUSES.filter(f => this.taken.has(f)).length; } room() { return roomOf(this.p.x, this.p.z)?.id ?? 'hall'; }
  dir() { return [-Math.sin(this.p.yaw), -Math.cos(this.p.yaw)]; } facing(x: number, z: number) { const [a, b] = this.dir(), dx = x - this.p.x, dz = z - this.p.z, d = Math.hypot(dx, dz) || 1; return (a * dx + b * dz) / d; }
  // Санитар не пролезает в пролом и не открывает засовы; ключ в кармане игрока считается отпертой дверью
  relock() { this.nav.lock(['crawl', ...Object.values(this.doors).filter(d => d.locked && !(d.g.lock === 'key' && this.taken.has(d.g.key!))).map(d => d.g.id)]); }
  objective(): string {
    const f = this.flags, k = this.taken; if (this.over) return ''; if (!k.has('k_arch')) return 'Найди ключ от архива в регистратуре'; if (!k.has('file')) return 'Забери личное дело из архива'; if (f.lift) return this.lift.door > .5 ? 'В лифт!' : 'Продержись, пока едет лифт'; if (f.power) return 'Вызови лифт'; if (!f.after) return 'Уходи отсюда';
    const n = this.fuses; if (n < 3) return `Найди предохранители: ${n} из 3`; if (!k.has('k_power') && this.doors.power2.locked) return 'Найди ключ от щитовой в прачечной'; return 'Включи питание в щитовой';
  }
  snapshot() { const { x, z, yaw, bat } = this.p; return JSON.stringify({ p: { x, z, yaw, bat }, f: this.flags, k: [...this.taken], d: Object.fromEntries(Object.entries(this.doors).map(([i, d]) => [i, [d.locked, d.want]])), l: this.lamps }); }
  checkpoint() { this.save = this.snapshot(); this.emit({ k: 'save' }); }
  restore(s = this.save) {
    const o = JSON.parse(s); this.seqs = []; this.flags = { ...o.f }; this.taken = new Set(o.k); this.lamps = { ...this.lamps, ...o.l }; for (const [i, [l, w]] of Object.entries(o.d as Record<string, [boolean, number]>)) if (this.doors[i]) Object.assign(this.doors[i], { locked: l, want: w, ang: w });
    Object.assign(this.p, { ...o.p, bat: Math.max(.35, o.p.bat), dead: false, hidden: null, stam: 1, tired: false, crouch: false, pitch: 0, light: true, forced: 0, vx: 0, vz: 0 }); this.cam = null; this.lock = false; this.reading = null; this.lastScare = this.t; delete this.flags.lift; this.lift = { t: -1, floor: 1, door: 0, want: 0, moving: false }; if (this.doors.lift) { this.doors.lift.locked = true; this.doors.lift.ang = this.doors.lift.want = 0; }
    if (this.flags.gurney) this.parkGurney(this.flags.gurney); this.relock(); this.m.scream = false; this.m.mirror = false; this.m.y = 0; if (this.flags.awake) this.wake(); else { this.m.mode = 'off'; this.m.vis = false; }
  }
  // Поставить Санитара как можно дальше от игрока
  wake(min = 17) {
    const m = this.m, all = WAY.filter(w => this.nav.path(18, 1.5, w[1], w[2])); let c = all.map(w => { const p = this.nav.path(this.p.x, this.p.z, w[1], w[2]); return { w, d: p ? pathLen(p) : 0 }; }).filter(q => q.d > 0); if (!c.length) c = all.map(w => ({ w, d: Math.hypot(w[1] - this.p.x, w[2] - this.p.z) })); c = c.sort((a, b) => b.d - a.d); const ok = c.filter(q => q.d > min), q = ok.length ? ok[Math.floor(this.rnd() * ok.length)] : c[0];
    Object.assign(m, { mode: 'patrol', x: q.w[1], z: q.w[2], y: 0, vis: true, mirror: false, scream: false, pose: 'walk', path: null, wait: 1.5, aware: 0, seen: 99, cool: 14, heat: 0, gate: -1, sp: 0, alpha: 1 });
  }
  noise(r: number, x = this.p.x, z = this.p.z) { const m = this.m; if (m.mode === 'off' || m.mode === 'puppet' || m.mode === 'chase' || this.p.dead) return; const d = Math.hypot(x - m.x, z - m.z); if (d < r * (this.sees(m.x, m.z, x, z) ? 1 : .72)) { m.tx = x + (this.rnd() - .5) * 1.5; m.tz = z + (this.rnd() - .5) * 1.5; if (m.mode !== 'inv') { m.wait = .55; this.snd('click_throat', m.x, m.z, .8, 2); } m.mode = 'inv'; m.path = null; } }
  solids(): Box[] { const out: Box[] = []; for (const d of Object.values(this.doors)) if (Math.abs(d.ang) < .35 && d.g.kind === 'door' || d.g.kind === 'lift' && this.lift.door < .8) out.push(doorBox(d.g)); if (this.gurney.box) out.push(this.gurney.box); return out; }
  sees(x0: number, z0: number, x1: number, z1: number) { return !this.nav.boxes.some(b => b.tall && (b.y0 < 1) && seg(b, x0, z0, x1, z1)) && !this.solids().some(b => b.tall && seg(b, x0, z0, x1, z1)); }
  // ---------- шаг ----------
  step(dt: number, inp: Input) {
    if (this.over) return; const use = inp.use && !this.useWas, li = inp.light && !this.lightWas; this.useWas = inp.use; this.lightWas = inp.light; if (this.reading) { if (use) this.closeNote(); return; } this.t += dt; const p = this.p;
    for (const s of [...this.seqs]) { if (typeof s.w === 'function') { if (!s.w()) continue; s.w = 0; } if ((s.w -= dt) > 0) continue; const r = s.g.next(); if (r.done) this.seqs = this.seqs.filter(q => q !== s); else s.w = r.value; }
    if (this.over) return; if (p.dead) { this.doorsStep(dt); this.aim(dt); return; }
    if (!this.cam) { p.yaw += inp.dyaw; p.pitch = clamp(p.pitch + inp.dpitch, -1.35, 1.3); }
    if (p.forced > 0) p.forced -= dt; if (li && p.forced <= 0 && !p.hidden) { p.light = !p.light; this.snd('click', undefined, undefined, .6); } if (p.light && p.forced <= 0) p.bat = Math.max(0, p.bat - dt / T.battery);
    if (p.hidden) this.hiddenStep(dt, use); else { this.move(dt, inp); this.find(); if (use) this.interact(); }
    this.aim(dt); this.doorsStep(dt); this.liftStep(dt); this.monster(dt); this.triggers();
    const d = this.m.vis && !this.m.mirror ? Math.hypot(this.m.x - p.x, this.m.z - p.z) : 99, w = this.m.mode === 'chase' ? 1 : this.m.mode === 'off' ? 0 : clamp(1.15 - d / 9) * .85; this.tense += (w - this.tense) * Math.min(1, dt * (w > this.tense ? 3 : .5));
  }
  private aim(dt: number) { const p = this.p, c = this.cam; if (!c) return; const dx = c.x - p.x, dz = c.z - p.z, y = Math.atan2(-dx, -dz), q = Math.atan2(c.y - p.eye, Math.hypot(dx, dz)), k = 1 - Math.exp(-c.s * dt); p.yaw += ang(y - p.yaw) * k; p.pitch += (clamp(q, -1.4, 1.3) - p.pitch) * k; }
  private move(dt: number, inp: Input) {
    const p = this.p; let l = Math.hypot(inp.mx, inp.mz); const k = l > 1 ? 1 / l : 1; l = Math.min(1, l); const low = this.under(p.x, p.z); p.crouch = inp.crouch || low; const run = inp.run && l > .5 && !p.crouch && inp.mz < .3 && !this.lock; if (run) { p.stam = Math.max(0, p.stam - dt / T.stamina); if (!p.stam) { if (!p.tired) this.snd('gasp', undefined, undefined, .6); p.tired = true; } } else { p.stam = Math.min(1, p.stam + dt / 6.5); if (p.stam > .3) p.tired = false; }
    const v = this.lock ? 0 : p.crouch ? T.crouch : run ? (p.tired ? T.tired : T.run) : T.walk, s = Math.sin(p.yaw), c = Math.cos(p.yaw), wx = (inp.mx * c + inp.mz * s) * k * v, wz = (-inp.mx * s + inp.mz * c) * k * v, a = 1 - Math.exp(-dt * 11); p.vx += (wx - p.vx) * a; p.vz += (wz - p.vz) * a;
    const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; this.push(p, .27, p.crouch ? 1.05 : 1.7); const d = Math.hypot(p.x - ox, p.z - oz); p.moving = d / dt; p.bob += d; p.eye += ((p.crouch ? .95 : 1.62) - p.eye) * Math.min(1, dt * 9); p.step += d;
    const st = p.crouch ? .75 : run ? 1.25 : .95; if (p.step > st && p.moving > .3) { p.step = 0; const rm = roomOf(p.x, p.z); this.snd(`step_${rm?.step ?? 'lino'}${Math.floor(this.rnd() * 4)}`, undefined, undefined, p.crouch ? .16 : run ? .75 : .42, .1, .92 + this.rnd() * .16); this.noise(p.crouch ? .9 : run ? 10.5 : 4.3); }
  }
  private under(x: number, z: number) { return this.nav.boxes.some(b => b.y0 > .9 && hit(b, x, z, .24)); }
  private push(o: { x: number; z: number }, r: number, h: number) { const all = this.nav.boxes.concat(this.solids()); for (let i = 0; i < 3; i++) for (const b of all) { if (b.y0 > h) continue; const cx = clamp(o.x, b.x0, b.x1), cz = clamp(o.z, b.z0, b.z1); let dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz); if (d >= r) continue; if (d < 1e-6) { const e = [o.x - b.x0, b.x1 - o.x, o.z - b.z0, b.z1 - o.z], j = e.indexOf(Math.min(...e)); if (j === 0) o.x = b.x0 - r; else if (j === 1) o.x = b.x1 + r; else if (j === 2) o.z = b.z0 - r; else o.z = b.z1 + r; continue; } o.x = cx + dx / d * r; o.z = cz + dz / d * r; } }
  // ---------- предметы ----------
  private avail(i: Item) { const f = this.flags; if (this.taken.has(i.id) && i.kind !== 'note') return false; if (i.id === 'phone') return !!f.ring; if (i.id === 'panel') return !f.power; if (i.id === 'call') return !f.lift; if (i.id === 'ride') return this.lift.door > .8 && this.room() === 'lift' && !f.ride; return true; }
  private find() {
    const p = this.p, [fx, fz] = this.dir(), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch); let best: { id: string; n: string } | null = null, bs = .62; const all = this.nav.boxes;
    const test = (id: string, n: string, x: number, y: number, z: number, r: number, wide = 0) => { const dx = x - p.x, dy = y - p.eye, dz = z - p.z, h = Math.hypot(dx, dz), d = Math.hypot(h, dy) || .01; if (h > r) return; const q = (dx * fx * cp + dz * fz * cp + dy * sp) / d + wide - h * .06; if (q <= bs) return; if (all.some(b => b.prop === undefined && b.y0 < 1 && seg(b, p.x, p.z, x, z)) || this.solids().some(b => b.door !== id && seg(b, p.x, p.z, x, z))) return; bs = q; best = { id, n }; };
    for (const i of ITEMS) if (this.avail(i)) test(i.id, i.n, i.x, i.y, i.z, i.r ?? 1.75, .08);
    for (const d of Object.values(this.doors)) if (d.g.kind === 'door') { const [x, z] = d.g.ax === 'z' ? [d.g.p, d.g.at] : [d.g.at, d.g.p]; test(d.g.id, d.locked ? (d.g.lock === 'key' && this.taken.has(d.g.key!) ? 'Отпереть' : d.g.lock === 'bolt' && this.room() === d.g.from ? 'Отодвинуть засов' : 'Заперто') : d.want ? 'Закрыть дверь' : 'Открыть дверь', x, 1.15, z, 1.75, d.want ? -.12 : 0); }
    this.spots.forEach((s, i) => test('hide' + i, s.kind === 'locker' ? 'Спрятаться в шкафу' : 'Спрятаться под кроватью', s.cx, s.kind === 'locker' ? 1.2 : .45, s.cz, s.kind === 'locker' ? 1.35 : 1.6, -.03)); this.focus = best;
  }
  interact(id = this.focus?.id) {
    if (!id || this.lock) return; if (id.startsWith('hide')) return this.hide(this.spots[+id.slice(4)]); if (this.doors[id]) return this.useDoor(this.doors[id]); const i = ITEMS.find(q => q.id === id)!, f = this.flags;
    if (i.kind === 'note') { this.snd('paper', undefined, undefined, .7); this.taken.add(id); this.reading = id; this.emit({ k: 'note', id }); return; }
    if (i.kind === 'bat') { this.taken.add(id); this.p.bat = Math.min(1, this.p.bat + .55); this.snd('pickup', undefined, undefined, .6); this.say('Батарейка. Фонарик светит ярче.', 2.6); return; }
    if (i.kind === 'key') { this.taken.add(id); this.snd('pickup', undefined, undefined, .8); this.say(id === 'k_arch' ? 'Ключ с биркой «Архив».' : 'Ключ от щитовой.', 3); this.relock(); this.checkpoint(); return; }
    if (i.kind === 'fuse') { this.taken.add(id); this.snd('pickup', undefined, undefined, .9); this.say(`Предохранитель. ${this.fuses} из 3.`, 3); this.checkpoint(); if (this.fuses === 1) f.first = this.t; return; }
    if (id === 'exit') return this.say(this.taken.has('file') ? 'Дверь больше не дверь. Ручка есть, а щели между створками нет.' : 'Захлопнулась. Изнутри не открыть.', 5);
    if (id === 'file') { this.taken.add(id); this.snd('paper', undefined, undefined, .9); this.reading = id; this.emit({ k: 'note', id }); this.run('file', this.scFile()); return; }
    if (id === 'phone') { f.ring = 0; f.phone = 1; this.run('phone', this.scPhone()); return; }
    if (id === 'panel') { if (this.fuses < 3) return this.say(`Гнёзд три, предохранителей ${this.fuses}.`, 4); f.power = 1; this.run('power', this.scPower()); return; }
    if (id === 'call') { if (!f.power) return this.say('Кнопка не горит. Нужно питание.', 4); f.lift = 1; this.lift.t = T.lift; this.lift.moving = true; this.snd('click', i.x, i.z); this.snd('ding', 39.2, 7.6, .7, 2.3); this.say('Лифт поехал. Минута.', 4); this.relock(); return; }
    if (id === 'ride') { f.ride = 1; this.run('ride', this.scRide()); }
  }
  closeNote() { this.reading = null; }
  private useDoor(d: Door) {
    const g = d.g, [x, z] = g.ax === 'z' ? [g.p, g.at] : [g.at, g.p];
    if (d.locked) { if (g.lock === 'key' && this.taken.has(g.key!)) { d.locked = false; this.snd('locked', x, z, .7, 1, 1.2); } else if (g.lock === 'bolt' && this.room() === g.from) { d.locked = false; this.snd('locker_close', x, z, .5, 1, 1.3); } else { this.snd('locked', x, z, .9); this.noise(4); return this.say(g.hint!, 4); } this.relock(); }
    if (d.want) { if (hit(doorBox(g), this.p.x, this.p.z, .3)) return; d.want = 0; d.sp = 3.2; this.snd('door_close', x, z, .8); this.noise(5); } else { this.swing(d, this.p.x, this.p.z, 1.75, 2.3); this.snd('door_open', x, z, .8, 1.1, .92 + this.rnd() * .2); this.noise(4.5); }
  }
  swing(d: Door, x: number, z: number, a: number, sp: number) { const side = d.g.ax === 'z' ? z - d.g.at : x - d.g.at; d.want = side > 0 ? -a : a; d.sp = sp; }
  private doorsStep(dt: number) { for (const d of Object.values(this.doors)) if (d.ang !== d.want) d.ang = toward(d.ang, d.want, d.sp * dt); }
  private liftStep(dt: number) {
    const L = this.lift; if (L.door !== L.want) L.door = toward(L.door, L.want, dt / 1.6); if (L.t < 0) return; L.t -= dt; const f = Math.min(6, 1 + Math.floor((1 - Math.max(0, L.t) / T.lift) * 5.02)); if (f !== L.floor) L.floor = f;
    if (L.t <= 0) { L.t = -1; L.moving = false; L.floor = 6; L.want = 1; this.snd('ding', 39.2, 7.6, 1, 2.3); this.snd('lift_door', 39.2, 7.6, 1); this.lamps.l_lift = 'on'; this.doors.lift.locked = false; this.relock(); this.say('Лифт здесь!', 3); this.noise(30, 39.2, 6.8); }
  }
  // ---------- укрытия ----------
  hide(s: Spot) { const p = this.p, m = this.m; p.hidden = s; p.hideT = 0; p.light = false; p.vx = p.vz = 0; this.flags.saw = m.mode === 'chase' && m.seen < .9 ? 1 : 0; Object.assign(p, { x: s.x, z: s.z, yaw: s.yaw, pitch: 0 }); this.snd(s.kind === 'locker' ? 'locker_open' : 'drawer', s.cx, s.cz, .7); this.focus = null; if (s.kind === 'locker' && this.flags.awake && !this.flags.s_locker && !this.flags.saw && m.mode !== 'chase' && !this.busy()) this.run('locker', this.scLocker(s)); }
  unhide() { const s = this.p.hidden!; Object.assign(this.p, { hidden: null, x: s.ex, z: s.ez, yaw: s.yaw }); this.push(this.p, .27, 1.7); this.snd(s.kind === 'locker' ? 'locker_close' : 'drawer', s.cx, s.cz, .55); this.noise(3); }
  private hiddenStep(dt: number, use: boolean) {
    const p = this.p, s = p.hidden!; p.hideT += dt; p.moving = 0; p.eye += (s.y - p.eye) * Math.min(1, dt * 10); const lim = s.kind === 'locker' ? .5 : .75; p.yaw = s.yaw + clamp(ang(p.yaw - s.yaw), -lim, lim); p.pitch = clamp(p.pitch, -.3, .3); p.stam = Math.min(1, p.stam + dt / 6);
    if (this.flags.saw && p.hideT > 1.5 && !p.dead) { this.flags.saw = 0; this.kill(true); return; } if (use && !this.lock && p.hideT > .4) this.unhide();
  }
  // ---------- Санитар ----------
  private go(x: number, z: number) { const m = this.m; m.path = this.nav.path(m.x, m.z, x, z); m.pi = 1; return !!m.path; }
  private walk(sp: number, dt: number): boolean {
    const m = this.m; if (m.gate >= 0) { m.sp = 0; m.gateT -= dt; if (m.gateT > 0) return false; const d = this.doors[GAPS[m.gate].id]; m.gate = -1; if (d) { if (d.locked) { d.locked = false; this.relock(); } const c = m.mode === 'chase'; this.swing(d, m.x, m.z, 1.85, c ? 9 : 1.6); const [x, z] = d.g.ax === 'z' ? [d.g.p, d.g.at] : [d.g.at, d.g.p]; this.snd(c ? 'door_slam' : 'door_open', x, z, c ? 1 : .8, 1.2, c ? .95 : .8); if (c) this.emit({ k: 'shake', v: .25 }); } }
    if (!m.path || m.pi >= m.path.length) { m.sp = 0; return true; } let left = sp * dt; m.sp += (sp - m.sp) * Math.min(1, dt * 4); left *= m.sp / sp;
    while (left > 0 && m.pi < m.path.length) { const [x, z] = m.path[m.pi], dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz); if (d < 1e-3) { m.pi++; continue; } const s = Math.min(d, left), nx = m.x + dx / d * s, nz = m.z + dz / d * s, gi = this.nav.gate[cell(nx + dx / d * .55, nz + dz / d * .55)]; if (gi >= 0) { const q = this.doors[GAPS[gi].id]; if (q && q.g.kind === 'door' && Math.abs(q.ang) < 1.1) { if (Math.abs(q.want) > 1.1 && q.ang !== q.want) { m.sp = 0; return false; } m.gate = gi; m.gateT = m.mode === 'chase' ? T.burst : 1.1; if (m.mode === 'chase') this.snd('knock', nx, nz, 1); return false; } } m.x = nx; m.z = nz; m.yaw += ang(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * (m.mode === 'chase' ? 9 : 4.5)); left -= s; m.foot += s; if (s === d) m.pi++; }
    const st = m.mode === 'chase' ? 1.15 : .85; if (m.foot > st) { m.foot = 0; this.snd(`mstep${Math.floor(this.rnd() * 4)}`, m.x, m.z, m.mode === 'chase' ? 1 : .7, .1); } return m.pi >= m.path.length;
  }
  private look(dt: number) { // видит ли игрока
    const m = this.m, p = this.p; m.seen += dt; if (p.hidden || p.dead) { m.aware = Math.max(0, m.aware - dt); return; } const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz), f = (Math.sin(m.yaw) * dx + Math.cos(m.yaw) * dz) / (d || 1), beam = p.light && p.forced <= 0 && p.bat > .02 && this.facing(m.x, m.z) > .9, R = beam ? 19 : p.light && p.forced <= 0 ? 12 : p.crouch ? 3.4 : 6.5;
    const can = d < (m.mode === 'chase' ? 22 : f > .25 ? R : 1.5) && this.sees(m.x, m.z, p.x, p.z); if (can && this.lift.door < .5 === (this.room() === 'lift')) return; if (can) { m.aware += dt * (1.1 + 2.6 * (1 - d / R)); if (m.mode === 'chase') { m.seen = 0; m.tx = p.x; m.tz = p.z; } } else m.aware = Math.max(0, m.aware - dt * .45);
    if (m.aware >= 1 && m.mode !== 'chase') { m.mode = 'chase'; m.seen = 0; m.path = null; m.re = 0; m.wait = .45; m.gate = -1; this.snd('screech', m.x, m.z, 1, 2); this.emit({ k: 'shake', v: .3 }); }
  }
  private monster(dt: number) {
    const m = this.m, p = this.p; if (m.mode === 'off' || m.mode === 'puppet') { m.sp = 0; return; } if (this.seqs.some(s => s.id === 'ride' || s.id === 'power')) return; this.look(dt); const d = Math.hypot(p.x - m.x, p.z - m.z); m.heat += d < 8 ? dt : -dt * .5; m.heat = Math.max(0, m.heat); m.cool -= dt;
    if (m.wait > 0) { m.wait -= dt; m.sp = 0; m.pose = m.mode === 'chase' ? 'reach' : 'listen'; if (m.mode === 'inv' || m.mode === 'chase') m.yaw += ang(Math.atan2(m.tx - m.x || p.x - m.x, m.tz - m.z || p.z - m.z) - m.yaw) * Math.min(1, dt * 5); return; }
    if (m.mode === 'chase') {
      m.pose = 'chase'; if (!p.hidden && d < 1.05 && this.sees(m.x, m.z, p.x, p.z) && !this.ghost) return this.kill(false); if (m.seen < 1.4 && !p.hidden) { m.tx = p.x; m.tz = p.z; } m.re -= dt; if (m.re <= 0) { m.re = .22; const c = m.path && m.pi < m.path.length ? m.path[m.path.length - 1] : null; if (!c || Math.hypot(c[0] - m.tx, c[1] - m.tz) > .5) this.go(m.tx, m.tz); }
      if (this.walk(this.flags.power ? T.rage : T.chase, dt) && m.seen > 1.6 || m.seen > 6) { m.mode = 'search'; m.left = 2; m.path = null; m.aware = .3; m.wait = 1.2; m.spots = this.spots.filter(s => Math.hypot(s.ex - m.x, s.ez - m.z) < 7 && this.sees(m.x, m.z, s.ex, s.ez)).sort(() => this.rnd() - .5); } return;
    }
    m.pose = 'walk';
    if (m.mode === 'inv') { if (!m.path && !this.go(m.tx, m.tz)) { m.mode = 'patrol'; return; } if (this.walk(T.inv, dt)) { m.mode = 'search'; m.left = 1; m.path = null; m.wait = 1.8; m.spots = this.spots.filter(s => Math.hypot(s.ex - m.x, s.ez - m.z) < 5 && this.sees(m.x, m.z, s.ex, s.ez)); } return; }
    if (m.mode === 'search') { if (!m.path) { const s = m.left-- > 0 ? m.spots.pop() : undefined; if (!s || !this.go(s.ex, s.ez)) { m.mode = 'patrol'; m.path = null; m.cool = 10; return; } } if (this.walk(T.patrol * 1.15, dt)) { m.path = null; m.wait = 2.6; this.snd('growl', m.x, m.z, .7, 2); } return; }
    if (!m.path) { // выбор точки: то ближе к игроку, то прочь, чтобы напряжение дышало
      if (m.heat > 20) { m.cool = 22; m.heat = 0; } const c = WAY.map(w => { const q = this.nav.path(m.x, m.z, w[1], w[2]); return { w, ok: !!q && pathLen(q) > 3, d: Math.hypot(w[1] - p.x, w[2] - p.z) }; }).filter(q => q.ok); const hunt = this.flags.power; const f = m.cool > 0 && !hunt ? c.filter(q => q.d > 13) : c.filter(q => q.d < (hunt ? 7 : 12)); const s = f.length ? f : c; if (!s.length) { m.wait = 1; return; } const q = s[Math.floor(this.rnd() * s.length)]; this.go(q.w[1], q.w[2]);
    }
    if (this.walk(this.flags.power ? T.inv : T.patrol, dt)) { m.path = null; m.wait = this.flags.power ? .8 : 2 + this.rnd() * 2.5; if (this.rnd() < .55 && !this.busy('knock')) this.run('knock', this.scKnock(m.x, m.z, 1 + Math.floor(this.rnd() * 5))); }
  }
  kill(drag: boolean) { const p = this.p; if (p.dead || this.ghost) return; p.dead = true; this.seqs = []; this.run('death', this.scDeath(drag)); }
  // ---------- постановка ----------
  private puppet(x: number, z: number, yaw: number, pose: Pose, o: Partial<Sim['m']> = {}) { Object.assign(this.m, { mode: 'puppet', x, z, y: 0, yaw, pose, vis: true, scream: false, mirror: false, sp: 0, path: null, gate: -1, alpha: 1 }, o); }
  private clear(id: string) { this.m.vis = false; this.m.scream = false; this.m.mirror = false; this.cam = null; this.lock = false; this.flags['s_' + id] = 1; this.lastScare = this.t; if (this.flags.awake) this.wake(14); else this.m.mode = 'off'; }
  private hitScare(id: string, snd: string, shake = 1) { this.emit({ k: 'scare', id }); this.snd(snd, undefined, undefined, 1); this.emit({ k: 'shake', v: shake }); this.emit({ k: 'flash', v: 1 }); }
  private front(d: number): [number, number] { const p = this.p, [a, b] = this.dir(); for (let r = d; r > .45; r -= .05) { const x = p.x + a * r, z = p.z + b * r; if (this.nav.inside(x, z) && !this.nav.boxes.some(q => q.prop === undefined && (seg(q, p.x, p.z, x, z) || hit(q, x, z, .1)))) return [x, z]; } return [p.x + a * .5, p.z + b * .5]; }
  private quiet(s = 12) { return this.t - this.lastScare > s && !this.lock && !this.p.hidden && this.m.mode !== 'chase' && !this.seqs.some(q => q.id !== 'knock' && q.id !== 'phone' && q.id !== 'amb'); }
  private triggers() {
    const f = this.flags, p = this.p, r = this.room(); if (f.power || !f.after) return;
    if (!f.s_window && this.quiet(5) && r === 'hall' && Math.abs(p.x - 11.6) < 2.1 && !this.doors.proc.want && this.facing(11.6, 3.2) > .3 && !(this.m.vis && Math.hypot(this.m.x - p.x, this.m.z - p.z) < 12)) return this.run('window', this.scWindow());
    if (!f.s_mirror && this.taken.has('fuse2') && r === 'shower' && p.x < 18.5 && this.quiet(3)) return this.run('mirror', this.scMirror());
    if (!f.s_laundry && this.taken.has('k_power') && r === 'laundry' && this.quiet(3)) return this.run('laundry', this.scLaundry());
    if (!f.s_bed && this.quiet(8) && r === 'ward3' && p.x > 30.75 && p.x < 32 && p.z > -4.1 && p.z < -1.9) return this.run('bed', this.scBed());
    if (!f.s_gurney && this.fuses && this.quiet(5)) for (const [id, x] of [['ward1', 18.3], ['ward2', 24.6]] as const) if (Math.abs(this.doors[id].ang) > .5 && Math.abs(p.x - x) < 1.1 && p.z > -1.9 && p.z < .15) return this.run('gurney', this.scGurney(x));
    if (!f.awake && this.fuses && this.quiet(9) && r === 'hall') { const e = this.dir()[0], s = Math.sign(e), x = clamp(p.x + s * 13, 2.4, 41.6); if (Math.abs(e) > .72 && Math.abs(x - p.x) > 9) return this.run('silhouette', this.scSilhouette(x)); }
    if (!f.awake && f.first !== undefined && this.t - f.first > 100 && this.quiet(10)) { f.awake = 1; this.relock(); this.wake(); this.snd('screech', this.m.x, this.m.z, .8, 2); this.checkpoint(); }
    if (f.after && !f.phone && !f.ring && this.t - f.after > 40 && this.quiet(10) && p.x > 14 && !f.awake) { f.ring = 1; this.run('phone', this.scRing()); }
  }
  *scKnock(x: number, z: number, n: number): Seq { for (let i = 0; i < n; i++) { this.snd('knock', x, z, .9, 1.4); yield .62; } }
  *scFile(): Seq {
    yield () => !this.reading; this.checkpoint(); yield .7; this.lamps.l_arch = 'off'; this.emit({ k: 'pop', id: 'l_arch' }); this.snd('pop', 4, 6.6, .9, 2.9); yield 2.4; this.snd('door_slam', 4.5, -8.3, .9); yield 2.2; const o = ['ward1', 'proc', 'shower', 'ward2', 'laundry', 'ward3'];
    for (const i of o) { const d = this.doors[i]; d.locked = false; this.snd('locked', d.g.p, d.g.at, 1, 1.1, .8); yield .42; } this.relock(); this.lamps.h9 = 'off'; this.lamps.l_recep = 'flick'; this.say('По коридору одна за другой щёлкнули двери. Шесть.', 5.5); this.flags.after = this.t; this.lastScare = this.t - 8; this.checkpoint(); this.run('amb', this.scHint());
  }
  *scHint(): Seq { yield 6; this.say('Выход только через лифт. Лифту нужно питание.', 5); }
  *scWindow(): Seq { this.flags.s_window = 1; this.lock = true; this.puppet(11.6, 3.4, PI, 'peek'); this.cam = { x: 11.6, y: 1.55, z: 3.3, s: 9 }; this.snd('glass', 11.6, 3.2, 1, 1.5); this.hitScare('window', 'scare1', .9); yield .85; this.lock = false; this.cam = null; yield .5; this.m.scream = true; this.snd('glass', 11.6, 3.2, .8, 1.5); this.emit({ k: 'shake', v: .5 }); yield .45; this.clear('window'); yield 1.6; this.snd('breath_player', undefined, undefined, 0); this.say('За стеклом никого.', 3); }
  *scGurney(x: number): Seq { this.flags.s_gurney = 1; this.flags.gurney = x; const g = this.gurney; g.on = true; g.yaw = PI / 2; g.x = x - 7; g.z = 1; this.snd('gurney', x, 1, 1, .6); yield .85; const v = 6.2; let shot = false; while (g.x < x + 2.2) { g.x += v / 60; g.z = 1 - .36 * clamp((g.x - x) / 2.2); if (!shot && g.x > x - .9) { shot = true; this.hitScare('gurney', 'hit', .8); } yield 1 / 60; } this.emit({ k: 'shake', v: .6 }); this.parkGurney(x); this.lastScare = this.t; yield 2.4; this.say('Кто-то её толкнул.', 3); }
  parkGurney(x: number) { const g = this.gurney; g.on = true; g.x = x + 2.2; g.z = .64; g.yaw = PI / 2 + .12; g.box = { x0: g.x - .98, x1: g.x + .98, z0: g.z - .38, z1: g.z + .38, y0: 0, y1: .95, tall: false }; }
  *scSilhouette(x: number): Seq {
    this.flags.s_silhouette = 1; const p = this.p, s = Math.sign(x - p.x), ls = LAMPS.filter(l => /^h/.test(l.id)), near = (q: number) => ls.reduce((a, b) => Math.abs(b.x - q) < Math.abs(a.x - q) ? b : a), l1 = near(x); x = l1.x; let was = p.light;
    this.lamps[l1.id] = 'flick'; this.snd('hum', x, 1.5, .8, 2.8); this.puppet(x, 1.5, s > 0 ? -PI / 2 : PI / 2, 'stand'); let k = 0; const t0 = this.t; while (k < 1.15 && this.t - t0 < 5.5) { if (this.facing(x, 1.5) > .95) k += 1 / 30; yield 1 / 30; } const quit = () => this.room() !== 'hall' || p.hidden;
    this.lamps[l1.id] = 'off'; this.emit({ k: 'pop', id: l1.id }); this.snd('pop', x, 1.5, 1, 2.8); this.m.vis = false; yield 1.5; if (!quit()) { const l2 = near(p.x + s * 6.5); this.lamps[l2.id] = 'on'; this.puppet(clamp(l2.x, 1, 43), 1.5, s > 0 ? -PI / 2 : PI / 2, 'reach'); this.snd('click_throat', l2.x, 1.5, 1, 2); yield .95; this.lamps[l2.id] = 'off'; this.emit({ k: 'pop', id: l2.id }); this.snd('pop', l2.x, 1.5, 1, 2.8); this.m.vis = false; was = p.light; p.forced = 1.9; yield 1.75; }
    if (!quit()) { const [a, b] = this.front(.68); p.forced = 0; p.light = true; this.lock = true; this.puppet(a, b, Math.atan2(p.x - a, p.z - b), 'grab', { scream: true }); this.cam = { x: a, y: 1.7, z: b, s: 16 }; this.hitScare('silhouette', 'scare0', 1.2); yield .8; p.forced = 1.1; yield .15; }
    void was; this.flags.awake = 1; this.relock(); this.clear('silhouette'); this.checkpoint(); yield 2.6; this.say('Он ходит по этажу. Беги тихо, прячься в шкафах.', 6);
  }
  *scMirror(): Seq { const p = this.p; this.flags.s_mirror = 1; yield .9; p.forced = 13; this.snd('click', undefined, undefined, .5); this.lamps.l_show = 'on'; this.puppet(18.6, 6.1, -PI / 2, 'stand', { mirror: true }); this.snd('growl', 18.6, 6.1, .5, 2); let away = false, k = 0; const t0 = this.t; while (this.t - t0 < 11 && this.room() === 'shower') { const f = this.facing(15.3, p.z); if (f < .1) away = true; if (away && f > .75) break; if (!away && (k += 1 / 30) > 3.4) break; yield 1 / 30; } if (this.room() !== 'shower' || p.hidden) { this.lamps.l_show = 'flick'; p.forced = 0; this.clear('mirror'); return; } this.lock = true; this.puppet(p.x + .55, p.z + .3, -PI / 2, 'grab', { mirror: true, scream: true }); this.cam = { x: 15.3, y: 1.72, z: p.z + .05, s: 12 }; this.hitScare('mirror', 'scare1', .9); yield .95; this.lamps.l_show = 'off'; this.emit({ k: 'pop', id: 'l_show' }); this.snd('pop', 18.4, 6.4, 1, 2.9); p.forced = 1.2; this.clear('mirror'); }
  *scBed(): Seq { this.flags.s_bed = 1; const p = this.p, z = -2.9; this.lock = true; this.snd('grab', 31.6, z, 1, .2); this.puppet(33.1, z, -PI / 2, 'under'); this.cam = { x: 31.85, y: .3, z, s: 10 }; yield .28; this.hitScare('bed', 'scare2', 1); for (let i = 0; i < 34; i++) { const q = clamp(i / 14); this.m.x = 33.1 - .98 * q; if (i > 8) p.x = Math.min(p.x + .006, 31.5); if (i === 18) this.m.scream = true; yield 1 / 30; } this.emit({ k: 'hurt' }); this.emit({ k: 'shake', v: .7 }); p.x -= .15; for (let i = 0; i < 12; i++) { this.m.x += .16; yield 1 / 30; } this.clear('bed'); yield 1.4; this.say('Под кроватью пусто. На щиколотке след пальцев.', 5); }
  *scLaundry(): Seq { this.flags.s_laundry = 1; const p = this.p; yield 1.5; this.snd('clang', 22.8, 5.5, 1, .8); this.emit({ k: 'shake', v: .35 }); const y0 = p.yaw, t0 = this.t; yield .6; this.say('Просто дверца машины.', 2.4); yield () => this.t - t0 > 2.6 && Math.abs(ang(p.yaw - y0)) > 1.1 || this.t - t0 > 7.5; if (p.hidden || this.m.mode === 'chase') return; yield .3; const [a, b] = this.front(.68); this.lock = true; p.light = true; p.forced = 0; this.puppet(a, b, Math.atan2(p.x - a, p.z - b), 'grab', { scream: true }); this.cam = { x: a, y: 1.7, z: b, s: 18 }; this.hitScare('laundry', 'scare0', 1.3); yield .75; p.forced = 2.2; this.clear('laundry'); yield 1; yield* this.scKnock(p.x, p.z + 2, 5); }
  *scLocker(s: Spot): Seq { // он подходит к шкафу, наклоняется к щели и уходит
    this.lock = true; const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), sx = fz, sz = -fx, at = (a: number, b: number): [number, number] => [s.cx + fx * a + sx * b, s.cz + fz * a + sz * b], face = Math.atan2(-fx, -fz); let side = 2.6; { const [x, z] = at(1, side); if (!this.nav.inside(x, z)) side = -2.6; const [u, v] = at(1, side); if (!this.nav.inside(u, v)) side = Math.sign(side) * .9; } const rm = roomOf(s.cx, s.cz)?.id, lm = LAMPS.filter(l => !l.red && roomOf(l.x, l.z)?.id === rm).sort((a, b) => Math.hypot(a.x - s.cx, a.z - s.cz) - Math.hypot(b.x - s.cx, b.z - s.cz))[0], ls = lm ?? LAMPS.filter(l => roomOf(l.x, l.z)?.id === rm)[0], was = this.lamps[ls.id]; yield 1.2; this.lamps[ls.id] = 'on'; this.snd('hum', ls.x, ls.z, .5, 2.7); const [x0, z0] = at(1, side); this.puppet(x0, z0, Math.atan2(-sx * side, -sz * side), 'walk'); this.flags.s_locker = 1; const n = Math.ceil(Math.abs(side) / .9 * 60); let q = 0;
    for (let i = 0; i < n; i++) { const [x, z] = at(1, side * (1 - i / n)); this.m.x = x; this.m.z = z; this.m.sp = .9; q += .9 / 60; if (q > .7) { q = 0; this.snd(`mstep${Math.floor(this.rnd() * 4)}`, x, z, .9, .1); } yield 1 / 60; } this.m.sp = 0; this.m.pose = 'listen'; yield 1.3; for (let i = 0; i < 50; i++) { this.m.yaw += ang(face - this.m.yaw) * .07; yield 1 / 60; } this.snd('growl', this.m.x, this.m.z, .8, 1.7); yield .5; this.m.pose = 'peek'; for (let i = 0; i < 40; i++) { const [x, z] = at(1 - .28 * i / 40, 0); this.m.x = x; this.m.z = z; yield 1 / 60; } this.cam = { x: s.cx + fx, y: 1.56, z: s.cz + fz, s: 4 }; yield 2.6; this.hitScare('locker', 'scare1', 1); this.m.scream = true; this.snd('locker_close', s.cx, s.cz, 1); yield .5; this.m.vis = false; this.lamps[ls.id] = this.flags.power ? was : 'off'; this.snd('pop', ls.x, ls.z, .9, 2.8); yield .4; this.clear('locker'); yield .8; this.say('Ушёл. Пока.', 3);
  }
  *scRing(): Seq { for (let i = 0; i < 14 && this.flags.ring; i++) { this.snd('ring', 9.6, -1, 1, .8); yield 2.6; } this.flags.ring = 0; this.flags.phone = 1; }
  *scPhone(): Seq { this.lock = true; this.snd('pickup', 9.6, -1, .6); yield 1.4; this.say('Гудков нет. Слышно, как кто-то стучит. Пять раз.', 5); for (let i = 0; i < 5; i++) { this.snd('knock', undefined, undefined, .35, 1.2, 1.3); yield .7; } yield 1.6; this.snd('knock', 9.2, -2.4, 1, 1.4); this.emit({ k: 'shake', v: .3 }); this.lock = false; yield .8; this.say('Шестой раз стукнули не в трубке.', 4); }
  *scPower(): Seq { this.lock = true; for (let i = 0; i < 3; i++) { this.snd('locker_close', 33.6, 6.4, .5, 1.3, 1.6); yield .7; } this.snd('power', 33.6, 6.4, 1, 1.2); yield 1.5; for (const l of LAMPS) if (l.red) this.lamps[l.id] = 'on'; this.lamps.l_lh = 'flick'; this.doors.power.locked = false; this.emit({ k: 'flash', v: .5 }); this.lock = false; this.flags.awake = 1; this.relock(); this.wake(16); this.m.cool = 0; this.m.wait = 3; yield .8; this.snd('screech', this.m.x, this.m.z, 1, 2); this.emit({ k: 'shake', v: .4 }); this.say('Свет есть. Теперь он знает, где ты.', 5); this.checkpoint(); }
  *scDeath(drag: boolean): Seq {
    const p = this.p, m = this.m; p.forced = 0; p.light = true; if (drag) { this.snd('locker_open', p.x, p.z, 1); yield .1; } const [a, b] = this.front(.72); let x = m.x, z = m.z; const d = Math.hypot(m.x - p.x, m.z - p.z); if (drag || d < .8) { x = a; z = b; } else { x = p.x + (m.x - p.x) / d * .75; z = p.z + (m.z - p.z) / d * .75; } this.puppet(x, z, Math.atan2(p.x - x, p.z - z), 'grab'); this.cam = { x, y: 1.7, z, s: 14 }; this.snd('grab', undefined, undefined, 1); this.emit({ k: 'shake', v: .8 }); yield .32; m.scream = true; this.emit({ k: 'scare', id: 'death' }); this.snd('scare2', undefined, undefined, 1); this.emit({ k: 'flash', v: 1 }); this.emit({ k: 'hurt' });
    for (let i = 0; i < 36; i++) { m.x += (p.x - m.x) * .012; m.z += (p.z - m.z) * .012; yield 1 / 30; } m.vis = false; this.emit({ k: 'dead' }); yield 1e9;
  }
  *scRide(): Seq {
    const p = this.p, m = this.m; this.snd('click', 40.2, 8.5); this.lock = true; this.puppet(39.2, 2.4, 0, 'chase'); this.cam = { x: 39.2, y: 1.6, z: 7, s: 5 }; yield .5; this.snd('screech', 39.2, 3, 1, 2); this.lift.want = 0; this.snd('lift_door', 39.2, 7.6, 1); m.sp = 4; while (m.z < 6.85) { m.z += 2.9 / 60; yield 1 / 60; } m.sp = 0; m.pose = 'grab'; m.scream = true; this.snd('door_slam', 39.2, 7.6, 1); this.emit({ k: 'shake', v: .9 }); yield () => this.lift.door <= 0; m.vis = false; this.lift.moving = true; this.cam = null; this.lock = false; yield 2;
    this.say('Ты едешь вниз.', 4); for (let f = 5; f >= 1; f--) { this.lift.floor = f; yield 2.3; if (f === 3) { this.flags.ride = 2; this.say('Папка в руках открылась сама. В графе «Дата поступления» стоит сегодняшнее число.', 7); } } this.lift.floor = 6; this.lift.moving = false; this.snd('clang', 39.2, 8.8, .5, 2); yield 1.2; this.say('Шестой этаж.', 3); yield 2.4; for (let i = 0; i < 5; i++) { this.snd('knock', 39.2, 7.7, 1, 1.4); yield .7; } yield 1.1; this.lamps.l_lift = 'off'; this.emit({ k: 'pop', id: 'l_lift' }); this.snd('pop', 39.2, 8.8, 1, 2.2); p.forced = 2.4; yield 2.2; this.snd('knock', p.x, p.z, 1, 1.4); yield .5;
    const [a, b] = this.front(.66); p.forced = 0; p.light = true; this.lock = true; this.puppet(a, b, Math.atan2(p.x - a, p.z - b), 'grab', { scream: true }); this.cam = { x: a, y: 1.7, z: b, s: 20 }; this.emit({ k: 'scare', id: 'final' }); this.snd('scare2', undefined, undefined, 1); this.emit({ k: 'shake', v: 1.3 }); this.emit({ k: 'flash', v: 1 }); yield .9; m.vis = false; this.over = true; this.emit({ k: 'end' });
  }
}
export { ROOMS, NOTES, SIZE };
