// Сьогодні: автоматичний дашборд із підказками
import * as db from '../db.js';
import * as C from '../calc.js';
import { WORKOUTS } from '../data/program.js';
import { esc, ring, bar } from '../ui.js';
import { norm, dayFood, waterOn, curWeight, profile, addWater, applyTemplate, profileSheet, weightSheet } from './food.js';
import { workoutDays, todayWorkout, nextKey, stepsOn, STEP_GOAL } from './workouts.js';
import { opSheet, accounts } from './finance.js';

// Дати з будь-якою активністю — для серії
export function activeDates() {
  const s = new Set();
  for (const st of ['ops', 'foodlog', 'workouts', 'weight']) for (const r of db.all(st)) if (r.date && !(st === 'workouts' && r.status !== 'done')) s.add(r.date);
  for (const w of db.all('water')) if (w.ml > 0) s.add(w.date);
  return [...s];
}

export function achievementStats() {
  const ws = db.all('weight').sort((a, b) => a.date.localeCompare(b.date));
  const startW = profile()?.weight || ws[0]?.kg;
  const lw = ws.length ? ws[ws.length - 1].kg : startW;
  const wg = C.waterGoal(curWeight());
  return { ops: db.all('ops').length, best: C.bestStreak(activeDates()), workouts: db.all('workouts').filter(w => w.status === 'done').length,
    lost: startW && lw ? Math.max(0, Math.max(startW, ...ws.map(w => w.kg)) - lw) : 0, waterGoalDays: db.all('water').filter(w => w.ml >= wg).length };
}

const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Доброї ночі' : h < 12 ? 'Доброго ранку' : h < 18 ? 'Доброго дня' : 'Доброго вечора'; };

export default {
  title: 'Сьогодні',
  render() {
    const t = C.today(), n = norm(), eaten = C.sumFood(dayFood(t));
    const water = waterOn(t), wg = C.waterGoal(curWeight());
    const ops = db.all('ops');
    const spentToday = C.sumOps(ops, 'expense', t, t);
    const bud = C.budgetStatus(db.all('budgets'), ops), mleft = C.monthBudgetLeft(db.all('budgets'), ops);
    const bal = C.balances(accounts(), ops), total = Object.values(bal).reduce((a, b) => a + b, 0);
    const shopCount = db.all('shopping').filter(i => !i.done).length;
    const planned = C.isWorkoutDay(t, workoutDays()), tw = todayWorkout();
    const steps = stepsOn(t);
    const str = C.streak(activeDates());
    const hs = C.hints({ norm: n, eaten: n ? eaten : null, water, waterGoal: wg, budgets: bud, workoutToday: planned && !tw ? WORKOUTS[nextKey()].name : null,
      workoutDone: tw?.status === 'done', shoppingCount: shopCount, steps });
    const lw = C.lastWeight(db.all('weight'));
    const needWeigh = profile() && (!lw || C.daysBetween(lw.date, t) >= 7);
    if (needWeigh) hs.push({ k: 'info', t: '⚖️ Тиждень без зважування — запиши вагу, щоб норма лишалась точною' });
    const ach = C.achievements(achievementStats()), got = ach.filter(a => a.ok);
    const tpls = db.all('templates').slice(0, 4);
    const date = C.parseD(t);

    return `<div class="row between" style="margin:2px 2px 10px"><div><div class="muted" style="font-size:.85rem">${C.weekdayName(t)}, ${C.humanDate(t)} ${date.getFullYear()}</div><div style="font-weight:700">${greet()}!</div></div>
        ${str ? `<div class="badge" title="Серія днів">🔥 ${str} ${C.plural(str, 'день', 'дні', 'днів')}</div>` : ''}</div>
      ${hs.slice(0, 5).map(h => `<div class="hint ${h.k}">${esc(h.t)}</div>`).join('')}
      <div class="card" data-nav="food">
        ${n ? `<div class="row" style="gap:16px">${ring(eaten.kcal / n.kcal * 100, { inner: C.round(Math.abs(n.kcal - eaten.kcal)), sub: n.kcal - eaten.kcal >= 0 ? 'ккал залишилось' : 'понад норму', size: 116 })}
          <div style="flex:1"><div class="sub">З'їдено ${C.round(eaten.kcal)} / ${n.kcal} ккал</div>
          ${[['Б', eaten.p, n.p, 'var(--blue)'], ['Ж', eaten.f, n.f, 'var(--yellow)'], ['В', eaten.c, n.c, 'var(--green)']].map(([l, v, g, col]) => `<div class="row" style="gap:8px;margin:6px 0;font-size:.8rem"><b style="width:14px">${l}</b><div class="bar" style="flex:1"><i style="width:${Math.min(100, v / g * 100)}%;background:${col}"></i></div><span class="muted" style="width:62px;text-align:right">${C.round(v)}/${g}</span></div>`).join('')}</div></div>`
        : `<h3>🥗 Налаштуй харчування</h3><div class="sub">Заповни профіль — і норма калорій та БЖВ порахується автоматично.</div><button class="btn sm" data-action="profile" style="margin-top:10px">Заповнити профіль</button>`}
      </div>
      ${tpls.length ? `<div class="chips">${tpls.map(tp => `<button class="chip" data-action="tpl" data-id="${tp.id}">⚡ ${esc(tp.name)}</button>`).join('')}</div>` : ''}
      <div class="grid2">
        <div class="card" style="margin:6px 0"><div class="row between"><b>💧 Вода</b><span class="muted" style="font-size:.8rem">${C.round(water / wg * 100)}%</span></div>
          <div class="big" style="font-size:1.5rem">${(water / 1000).toLocaleString('uk-UA')} <span class="muted" style="font-size:.9rem">/ ${wg / 1000} л</span></div>${bar(water / wg * 100, water >= wg ? 'ok' : '')}
          <button class="btn sec sm" style="width:100%;margin-top:10px" data-action="water">+ склянка</button></div>
        <div class="card" style="margin:6px 0" data-nav="workouts"><b>🚶 Кроки</b><div class="big" style="font-size:1.5rem">${steps == null ? '—' : steps.toLocaleString('uk-UA')}</div>${bar((steps || 0) / STEP_GOAL * 100, (steps || 0) >= STEP_GOAL ? 'ok' : '')}
          <div class="sub" style="margin-top:10px">ціль ${STEP_GOAL / 1000}k</div></div>
      </div>
      <div class="card" data-nav="workouts"><div class="row between"><b>💪 Тренування</b>${tw?.status === 'done' ? '<span class="green">✅ виконано</span>' : ''}</div>
        <div style="margin-top:6px">${tw?.status === 'done' ? `${esc(WORKOUTS[tw.key]?.name || '')} · ${tw.durationMin} хв · ${tw.kcal} ккал`
          : tw?.status === 'skipped' ? 'Сьогодні пропущено' : planned ? `Сьогодні: <b>${esc(WORKOUTS[nextKey()].name)}</b>` : '😌 День відпочинку'}</div></div>
      <div class="card"><div class="row between"><b>💳 Гроші</b><button class="btn sm" data-action="spend">＋ Витрата</button></div>
        <div class="grid2" style="margin-top:10px"><div class="stat"><div class="l">Витрачено сьогодні</div><div class="v">${C.money(spentToday)}</div></div>
          <div class="stat"><div class="l">${mleft ? 'Бюджет до кінця місяця' : 'Усього на рахунках'}</div><div class="v ${mleft && mleft.left < 0 ? 'red' : ''}">${C.money(mleft ? mleft.left : total)}</div></div></div>
        ${mleft ? `<div style="margin-top:10px">${bar(mleft.pct, mleft.pct >= 100 ? 'over' : mleft.pct >= 80 ? 'warn' : '')}</div>` : ''}
        <div class="chips" style="margin-top:10px">${accounts().map(a => `<span class="chip" data-nav="finance">${a.icon} ${esc(a.name)}: <b>${C.money(bal[a.id])}</b></span>`).join('')}</div></div>
      <div class="card" data-nav="shopping"><div class="row between"><b>🛒 Покупки</b><span class="muted">${shopCount ? `${shopCount} ${C.plural(shopCount, 'позиція', 'позиції', 'позицій')} у списку ›` : 'список порожній'}</span></div></div>
      <div class="card"><div class="row between"><b>⚖️ Вага</b><button class="link" data-action="weigh">Записати</button></div>
        <div class="sub">${lw ? `${lw.kg} кг · ${C.humanDay(lw.date)}` : 'Ще немає записів'}${profile()?.goal ? ` · ціль ${profile().goal} кг` : ''}</div></div>
      <div class="card"><h3>🏅 Досягнення · ${got.length}/${ach.length}</h3><div>${ach.map(a => `<span class="badge ${a.ok ? '' : 'locked'}">${a.icon} ${esc(a.name)}</span>`).join('')}</div></div>`;
  },
  actions: {
    profile: () => profileSheet(),
    water: () => addWater(C.today(), 250),
    spend: () => opSheet({ type: 'expense' }),
    tpl: el => applyTemplate(db.get('templates', el.dataset.id), C.today()),
    weigh: () => weightSheet(),
  },
};
