// Тренування: розклад, покроковий режим з таймером, журнал, прогресія, кроки
import * as db from '../db.js';
import * as C from '../calc.js';
import { EXERCISES, WARMUP, COOLDOWN, WORKOUTS, ORDER, DAY_NAMES } from '../data/program.js';
import { esc, toast, openSheet, closeSheet, formNum, barChart, beep, vibrate, unlockAudio, confirmSheet } from '../ui.js';
import { curWeight } from './food.js';

const rerender = () => window.dispatchEvent(new Event('app:render'));
export const workoutDays = () => db.kv('workoutDays', [1, 3, 5]);
export const history = () => db.all('workouts').sort((a, b) => a.date.localeCompare(b.date));
export const todayWorkout = (d = C.today()) => db.all('workouts').find(w => w.date === d);
export const nextKey = () => C.nextWorkoutKey(history(), ORDER);
const progressState = () => db.kv('progress', {});
const exState = id => progressState()[id] || { level: 0, target: EXERCISES[id].base };
export const STEP_GOAL = 8000;
export const stepsOn = d => db.get('steps', d)?.steps ?? null;

const fmtT = s => `${Math.floor(s / 60)}:${C.pad(Math.max(0, Math.round(s % 60)))}`;
const exLabel = id => { const e = EXERCISES[id], st = exState(id); return { name: e.levels[st.level]?.name || e.name, tips: e.levels[st.level]?.tips || '', target: st.target, unit: e.type === 'time' ? 'с' : 'повт.' }; };

// Оцінка тривалості: розминка + підходи + відпочинок + заминка
function estimate(key) {
  const list = WORKOUTS[key].list;
  let sec = WARMUP.reduce((s, w) => s + w.sec, 0) + COOLDOWN.reduce((s, w) => s + w.sec, 0);
  for (const id of list) { const e = EXERCISES[id], t = exState(id).target; sec += e.sets * (e.type === 'time' ? t : t * 3) + (e.sets - 1) * e.rest + 30; }
  const min = Math.round(sec / 60);
  const met = list.reduce((s, id) => s + EXERCISES[id].met, 0) / list.length;
  return { min, kcal: C.workoutKcal((met + 3.5) / 2, curWeight(), min) };
}

// Пропущені тренування: заплановані дні в минулому без запису
function missedDays(days = 14) {
  const out = [], wd = workoutDays(), have = new Set(db.all('workouts').map(w => w.date));
  const first = history()[0]?.date || db.kv('workoutStart', null);
  for (let i = 1; i <= days; i++) {
    const d = C.addDays(C.today(), -i);
    if (first && d < first) break;
    if (!first) break;
    if (C.isWorkoutDay(d, wd) && !have.has(d)) out.push(d);
  }
  return out;
}

export default {
  title: 'Тренування',
  render() {
    const t = C.today(), wd = workoutDays(), tw = todayWorkout(), planned = C.isWorkoutDay(t, wd);
    const key = nextKey(), est = estimate(key);
    const ws = C.weekStart(t);
    const week = [...Array(7)].map((_, i) => C.addDays(ws, i));
    const wmap = Object.fromEntries(db.all('workouts').map(w => [w.date, w]));
    const missed = new Set(missedDays(7));
    let nextDay = null; for (let i = 1; i <= 7; i++) { const d = C.addDays(t, i); if (C.isWorkoutDay(d, wd)) { nextDay = d; break; } }
    const mFrom = C.monthStart(t), monthW = history().filter(w => w.status === 'done' && w.date >= mFrom);
    const steps = stepsOn(t);
    const last7 = [...Array(7)].map((_, i) => C.addDays(t, i - 6));
    const card = tw?.status === 'done'
      ? `<div class="card"><h2>✅ Тренування виконано</h2><div class="grid3"><div class="stat"><div class="l">Програма</div><div class="v">${esc(tw.key)}</div></div><div class="stat"><div class="l">Хвилин</div><div class="v">${tw.durationMin}</div></div><div class="stat"><div class="l">Ккал</div><div class="v">${tw.kcal}</div></div></div>
         <p class="muted" style="margin-bottom:0">Відпочивай — м'язи ростуть між тренуваннями. Наступне: ${nextDay ? C.humanDay(nextDay).toLowerCase() : '—'}.</p></div>`
      : `<div class="card"><div class="sub">${planned ? (tw?.status === 'skipped' ? 'Сьогодні пропущено' : 'Сьогодні за планом') : 'Сьогодні день відпочинку 😌'}</div>
         <h2 style="margin-top:4px">${esc(WORKOUTS[key].name)}</h2>
         <ul class="list">${WORKOUTS[key].list.map(id => { const l = exLabel(id); return `<li class="item"><div class="ico">💪</div><div class="main"><div class="t">${esc(l.name)}</div><div class="s">${EXERCISES[id].sets} × ${l.target} ${l.unit}</div></div></li>`; }).join('')}</ul>
         <div class="sub" style="margin:8px 0 12px">Розминка → ${WORKOUTS[key].list.length} вправи → заминка · ≈ ${est.min} хв · ≈ ${est.kcal} ккал</div>
         <button class="btn" data-action="start">▶ ${planned ? 'Почати тренування' : 'Потренуватись усе одно'}</button>
         ${planned && !tw ? '<button class="btn sec" data-action="skip" style="margin-top:8px">Пропустити сьогодні</button>' : ''}
         ${!planned && nextDay ? `<div class="sub" style="margin-top:10px">Наступне за планом: ${C.humanDay(nextDay).toLowerCase()}</div>` : ''}</div>`;
    return `<div class="card" style="padding:12px"><div class="grid" style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;text-align:center">
      ${week.map(d => { const w = wmap[d], pl = C.isWorkoutDay(d, wd); const mark = w?.status === 'done' ? '✅' : w?.status === 'skipped' || missed.has(d) ? '✖️' : pl ? '💪' : '·';
        return `<div style="padding:6px 0;border-radius:10px;${d === t ? 'background:var(--card2)' : ''}"><div class="muted" style="font-size:.72rem">${DAY_NAMES[C.parseD(d).getDay()]}</div><div>${mark}</div></div>`; }).join('')}</div></div>
      ${card}
      <div class="card"><div class="row between"><h3 style="margin:0">🚶 Кроки сьогодні</h3><button class="link" data-action="steps">${steps == null ? 'Ввести' : 'Змінити'}</button></div>
        <div class="big" style="margin-top:6px">${steps == null ? '—' : steps.toLocaleString('uk-UA')}</div><div class="sub">Ціль ${STEP_GOAL.toLocaleString('uk-UA')} · ≈ ${C.round((steps || 0) * 0.04 * (curWeight() || 70) / 70)} ккал. Автоматично — через Команди iPhone (див. інструкцію).</div>
        <div style="margin-top:8px">${barChart(last7.map(d => ({ label: DAY_NAMES[C.parseD(d).getDay()], value: stepsOn(d) || 0, color: (stepsOn(d) || 0) >= STEP_GOAL ? 'var(--green)' : 'var(--accent)' })), { h: 110, fmt: v => C.round(v / 1000, 1) + 'k' })}</div></div>
      <div class="card"><h3>Цього місяця</h3><div class="grid3"><div class="stat"><div class="l">Тренувань</div><div class="v">${monthW.length}</div></div>
        <div class="stat"><div class="l">Хвилин</div><div class="v">${monthW.reduce((s, w) => s + (w.durationMin || 0), 0)}</div></div><div class="stat"><div class="l">Ккал</div><div class="v">${monthW.reduce((s, w) => s + (w.kcal || 0), 0)}</div></div></div></div>
      <div class="card"><h3>Мій рівень</h3><ul class="list">${Object.keys(EXERCISES).map(id => { const l = exLabel(id), st = exState(id); return `<li class="item"><div class="main"><div class="t">${esc(l.name)}</div><div class="s">Рівень ${st.level + 1}/${EXERCISES[id].levels.length} · ціль ${l.target} ${l.unit}</div></div>${st.last === 'up' ? '<span class="pill">↑</span>' : st.last === 'level' ? '<span class="pill">⭐ новий рівень</span>' : ''}</li>`; }).join('')}</ul>
        <div class="sub" style="margin-top:6px">Виконав усі підходи на ціль — наступного разу ціль зростає. Досяг максимуму — переходиш на складніший варіант вправи.</div></div>
      <div class="card"><h3>Дні тренувань</h3><div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip ${wd.includes(d) ? 'on' : ''}" data-action="toggleDay" data-d="${d}">${DAY_NAMES[d]}</button>`).join('')}</div></div>
      <div class="sec-h"><h2>Журнал</h2></div>
      <div class="card" style="padding:4px 14px">${journal()}</div>`;
  },
  actions: {
    start: () => startPlayer(nextKey()),
    skip: async () => { await db.put('workouts', { date: C.today(), key: nextKey(), status: 'skipped', durationMin: 0, kcal: 0 }); toast('Пропущено. Нічого страшного — головне не два поспіль 😉'); },
    toggleDay: async el => { const d = +el.dataset.d, cur = workoutDays(); await db.setKv('workoutDays', cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d].sort()); },
    steps: () => stepsSheet(),
    delWorkout: async el => { const w = db.get('workouts', el.dataset.id); if (await confirmSheet('Видалити запис?')) await db.del('workouts', w.id); },
  },
};

function journal() {
  const rows = [...db.all('workouts').map(w => ({ d: w.date, w })), ...missedDays(14).map(d => ({ d, w: null }))].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 25);
  if (!rows.length) return '<div class="empty">Тут з’являться виконані й пропущені тренування</div>';
  return `<ul class="list">${rows.map(({ d, w }) => w
    ? `<li class="item" data-action="delWorkout" data-id="${w.id}"><div class="ico">${w.status === 'done' ? '✅' : '✖️'}</div><div class="main"><div class="t">${w.status === 'done' ? esc(WORKOUTS[w.key]?.name || w.key) : 'Пропущено'}</div><div class="s">${C.humanDay(d)}${w.status === 'done' ? ` · ${w.durationMin} хв` : ''}</div></div><div class="amt">${w.status === 'done' ? w.kcal + ' ккал' : ''}</div></li>`
    : `<li class="item"><div class="ico">✖️</div><div class="main"><div class="t">Пропущено</div><div class="s">${C.humanDay(d)} · не відмічено</div></div></li>`).join('')}</ul>`;
}

function stepsSheet() {
  openSheet(`<h2>🚶 Кроки</h2><label class="f"><span>Кроків сьогодні</span><input class="in" name="s" inputmode="numeric" value="${stepsOn(C.today()) ?? ''}" style="font-size:1.4rem;font-weight:700"></label>
    <div class="sub">Підказка: у застосунку «Здоров'я» → Кроки. Або налаштуй автоматичну передачу через Команди (інструкція в SETUP.md).</div>
    <button class="btn" data-act="save" style="margin-top:12px">Зберегти</button>`, {
    save: async (el, s) => { const v = formNum(s, 's'); if (v == null) return; await db.put('steps', { id: C.today(), date: C.today(), steps: Math.round(v) }); closeSheet(); toast(v >= STEP_GOAL ? '🎉 Ціль по кроках виконано!' : 'Збережено'); },
  });
}

// ================= ПОКРОКОВИЙ РЕЖИМ =================
function buildSteps(key) {
  const st = [];
  WARMUP.forEach((w, i) => st.push({ phase: `Розминка ${i + 1}/${WARMUP.length}`, name: w.name, kind: 'time', sec: w.sec, tips: 'Легкий темп, розігрій суглоби' }));
  const list = WORKOUTS[key].list;
  list.forEach((id, ei) => {
    const e = EXERCISES[id], l = exLabel(id);
    for (let s = 1; s <= e.sets; s++) {
      st.push({ phase: `Вправа ${ei + 1}/${list.length} · підхід ${s}/${e.sets}`, name: l.name, tips: l.tips, ex: id, kind: e.type === 'time' ? 'time' : 'reps', sec: e.type === 'time' ? l.target : 0, target: l.target });
      const last = s === e.sets && ei === list.length - 1;
      if (!last) { const nx = s < e.sets ? l.name : exLabel(list[ei + 1]).name; st.push({ phase: 'Відпочинок', name: `Далі: ${nx}`, kind: 'rest', sec: s < e.sets ? e.rest : Math.max(30, e.rest - 15), tips: 'Дихай глибоко, попий води' }); }
    }
  });
  COOLDOWN.forEach((w, i) => st.push({ phase: `Заминка ${i + 1}/${COOLDOWN.length}`, name: w.name, kind: 'time', sec: w.sec, tips: 'Повільно, без болю, дихай рівно' }));
  return st;
}

let P = null; // стан плеєра
function startPlayer(key) {
  unlockAudio();
  P = { key, steps: buildSteps(key), i: 0, startedAt: Date.now(), sets: {}, paused: false, end: 0, left: 0, reps: 0, wake: null };
  try { navigator.wakeLock?.request('screen').then(w => { if (P) P.wake = w; }).catch(() => { }); } catch { }
  const el = document.createElement('div'); el.className = 'player'; el.id = 'player'; document.body.appendChild(el);
  el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) playerAct(b.dataset.p); });
  enterStep();
  P.tick = setInterval(tick, 200);
}

function enterStep() {
  const s = P.steps[P.i];
  P.paused = false; P.reps = s.target || 0; P.beeped = new Set();
  if (s.kind !== 'reps') { P.left = s.sec; P.end = Date.now() + s.sec * 1000; }
  if (s.kind === 'reps' || s.kind === 'time') beep(s.kind === 'time' ? 990 : 660, 180);
  drawPlayer();
}

function drawPlayer() {
  const s = P.steps[P.i], el = document.getElementById('player'); if (!el) return;
  const pct = P.i / P.steps.length * 100;
  const center = s.kind === 'reps'
    ? `<div class="reps">${P.reps}</div><div class="muted" style="text-align:center">ціль ${s.target} повторень</div>
       <div class="grid2" style="margin-top:12px"><button class="btn sec" data-p="minus">− 1</button><button class="btn sec" data-p="plus">+ 1</button></div>`
    : `<div class="timer" id="ptimer" style="${s.kind === 'rest' ? 'color:var(--green)' : ''}">${fmtT(P.left)}</div>`;
  el.innerHTML = `<div class="row between"><div class="bar" style="flex:1"><i style="width:${pct}%"></i></div><button class="icon-btn" data-p="close" aria-label="Закрити">✕</button></div>
    <div style="margin-top:18px" class="phase">${esc(s.phase)}</div>
    <div class="ex-name">${esc(s.name)}</div>
    <div class="tips">${esc(s.tips || '')}</div>
    ${center}
    <div class="controls"><button class="btn sec" data-p="back">⏮</button>
      ${s.kind === 'reps' ? '<button class="btn" data-p="done">✓ Готово</button>' : `<button class="btn ${P.paused ? '' : 'sec'}" data-p="pause">${P.paused ? '▶ Далі' : '⏸ Пауза'}</button>`}
      <button class="btn sec" data-p="next">⏭</button></div>
    <div class="muted" style="text-align:center;font-size:.8rem;margin-top:10px">Крок ${P.i + 1} з ${P.steps.length} · ${fmtT((Date.now() - P.startedAt) / 1000)} від початку</div>`;
}

function tick() {
  if (!P) return;
  const s = P.steps[P.i];
  if (s.kind === 'reps' || P.paused) return;
  P.left = Math.max(0, Math.ceil((P.end - Date.now()) / 1000));
  const t = document.getElementById('ptimer'); if (t) t.textContent = fmtT(P.left);
  if (P.left <= 3 && P.left > 0 && !P.beeped.has(P.left)) { P.beeped.add(P.left); beep(520, 120); }
  if (P.left === 0) { beep(1200, 350); vibrate([200, 100, 200]); record(s, s.sec); advance(); }
}

function record(s, val) { if (s.ex) (P.sets[s.ex] ||= []).push(val); }
function advance() { if (P.i >= P.steps.length - 1) return finish(); P.i++; enterStep(); }

async function playerAct(a) {
  const s = P.steps[P.i];
  if (a === 'plus') { P.reps++; drawPlayer(); }
  else if (a === 'minus') { P.reps = Math.max(0, P.reps - 1); drawPlayer(); }
  else if (a === 'done') { record(s, P.reps); vibrate(60); advance(); }
  else if (a === 'pause') { if (P.paused) { P.end = Date.now() + P.left * 1000; P.paused = false; } else P.paused = true; drawPlayer(); }
  else if (a === 'next') { if (s.ex && s.kind === 'time') record(s, Math.max(0, s.sec - P.left)); else if (s.ex) record(s, 0); advance(); }
  else if (a === 'back') { if (P.i > 0) { P.i--; const b = P.steps[P.i]; if (b.ex && P.sets[b.ex]?.length) P.sets[b.ex].pop(); enterStep(); } }
  else if (a === 'close') {
    P.paused = true;
    const doneSets = Object.values(P.sets).flat().length;
    if (await confirmSheet(doneSets ? 'Завершити тренування достроково? Виконане буде збережено.' : 'Вийти з тренування?', doneSets ? 'Завершити' : 'Вийти')) {
      doneSets ? finish(true) : closePlayer();
    } else if (P.steps[P.i].kind !== 'reps') { P.end = Date.now() + P.left * 1000; P.paused = false; drawPlayer(); }
  }
}

function closePlayer() { if (!P) return; clearInterval(P.tick); try { P.wake?.release(); } catch { } document.getElementById('player')?.remove(); P = null; }

async function finish(early = false) {
  const p = P; closePlayer();
  const min = Math.max(1, Math.round((Date.now() - p.startedAt) / 60000));
  const list = WORKOUTS[p.key].list;
  const met = list.reduce((s, id) => s + EXERCISES[id].met, 0) / list.length;
  const kcal = C.workoutKcal((met + 3.5) / 2, curWeight(), min);
  // прогресія лише за повне тренування
  const prog = { ...progressState() }, msgs = [];
  if (!early) for (const id of list) {
    const before = prog[id] || { level: 0, target: EXERCISES[id].base };
    const after = C.progress(before, EXERCISES[id], p.sets[id] || []);
    prog[id] = after;
    if (after.last === 'up') msgs.push(`↑ ${EXERCISES[id].levels[after.level].name}: наступного разу ${after.target}`);
    if (after.last === 'level') msgs.push(`⭐ Новий рівень: ${EXERCISES[id].levels[after.level].name}`);
  }
  if (!early) await db.setKv('progress', prog);
  if (!db.kv('workoutStart', null)) await db.setKv('workoutStart', C.today());
  const ex = todayWorkout();
  await db.put('workouts', { ...(ex || {}), date: C.today(), key: p.key, status: 'done', durationMin: min, kcal, sets: p.sets, early });
  beep(880, 150); setTimeout(() => beep(1320, 300), 180); vibrate([100, 60, 100, 60, 300]);
  openSheet(`<div style="text-align:center;font-size:3rem">🏆</div><h2 style="text-align:center">${early ? 'Тренування збережено' : 'Тренування завершено!'}</h2>
    <div class="grid2"><div class="stat"><div class="l">Тривалість</div><div class="v">${min} хв</div></div><div class="stat"><div class="l">Спалено ≈</div><div class="v">${kcal} ккал</div></div></div>
    ${msgs.length ? `<div class="card"><h3>Прогрес</h3>${msgs.map(m => `<div style="margin:4px 0">${esc(m)}</div>`).join('')}</div>` : !early ? '<p class="muted">Ціль на наступний раз та сама — дотисни всі підходи, і вона зросте.</p>' : ''}
    <button class="btn" data-act="ok" style="margin-top:12px">Супер</button>`, { ok: () => closeSheet() });
  rerender();
}
