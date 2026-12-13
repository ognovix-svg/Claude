// Харчування: профіль і норма, щоденник по прийомах їжі, довідник, шаблони, вода, вага
import * as db from '../db.js';
import * as C from '../calc.js';
import { STARTER_FOODS, DEPTS } from '../data/foods.js';
import { esc, toast, openSheet, closeSheet, formVal, formNum, ring, bar, lineChart, confirmSheet } from '../ui.js';

let day = null;
const rerender = () => window.dispatchEvent(new Event('app:render'));
export const MEALS = [['breakfast', 'Сніданок', '🍳'], ['lunch', 'Обід', '🍲'], ['dinner', 'Вечеря', '🍽'], ['snack', 'Перекус', '🍎']];
const mealName = k => MEALS.find(m => m[0] === k)?.[1] || k;

export const profile = () => db.kv('profile', null);
export const curWeight = () => C.lastWeight(db.all('weight'))?.kg || profile()?.weight;
export const norm = () => { const p = profile(); return p ? C.calcNorm(p, curWeight()) : null; };
export const allFoods = () => [...db.all('products'), ...STARTER_FOODS];
export const dayFood = d => db.all('foodlog').filter(e => e.date === d);
export const waterOn = d => db.get('water', d)?.ml || 0;

function guessMeal() { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; }

export default {
  title: 'Харчування',
  render() {
    day ||= C.today();
    const p = profile();
    if (!p) return `<div class="card"><h2>👋 Почнемо з профілю</h2><p class="muted">Вкажи стать, вік, зріст і вагу — застосунок сам порахує денну норму калорій з помірним дефіцитом і норму білків, жирів та вуглеводів.</p>
      <button class="btn" data-action="profile">Заповнити профіль</button></div>`;
    const n = norm(), entries = dayFood(day), eaten = C.sumFood(entries), left = n.kcal - eaten.kcal;
    const water = waterOn(day), wg = C.waterGoal(curWeight());
    const tpls = db.all('templates');
    const ws = db.all('weight').sort((a, b) => a.date.localeCompare(b.date));
    const trend = C.weightTrend(ws, p.goal);
    const recent = ws.slice(-60), ma = C.movingAvg(recent, 7);
    const x0 = recent[0]?.date;
    const pts = recent.map(w => ({ x: C.daysBetween(x0, w.date), y: w.kg })), maPts = ma.map(m => ({ x: C.daysBetween(x0, m.date), y: m.value }));
    const lw = C.lastWeight(ws);
    return `<div class="row between" style="margin:6px 0"><button class="icon-btn" data-action="prevDay">‹</button><b>${C.humanDay(day)}</b><button class="icon-btn" data-action="nextDay" ${day >= C.today() ? 'disabled style="opacity:.3"' : ''}>›</button></div>
      <div class="card"><div class="row" style="gap:16px">
        ${ring(eaten.kcal / n.kcal * 100, { inner: C.round(Math.abs(left)), sub: left >= 0 ? 'залишилось' : 'понад норму', size: 124 })}
        <div style="flex:1">${[['Білки', eaten.p, n.p, 'var(--blue)'], ['Жири', eaten.f, n.f, 'var(--yellow)'], ['Вуглеводи', eaten.c, n.c, 'var(--green)']].map(([l, v, t, col]) => `
          <div style="margin:4px 0 8px"><div class="row between" style="font-size:.82rem"><span>${l}</span><span class="muted">${C.round(v)} / ${t} г</span></div>
          <div class="bar"><i style="width:${Math.min(100, v / t * 100)}%;background:${col}"></i></div></div>`).join('')}</div></div>
        <div class="sub" style="margin-top:6px">З'їдено ${C.round(eaten.kcal)} з ${n.kcal} ккал${n.floored ? ' · норму піднято до безпечного мінімуму' : ''}</div>
      </div>
      <div class="card"><div class="row between"><h3 style="margin:0">💧 Вода</h3><span class="muted">${water} / ${wg} мл</span></div>
        <div style="margin:10px 0">${bar(water / wg * 100, water >= wg ? 'ok' : '')}</div>
        <div class="grid3"><button class="btn sec sm" style="width:100%" data-action="water" data-ml="250">+250</button><button class="btn sec sm" style="width:100%" data-action="water" data-ml="500">+500</button><button class="btn sec sm" style="width:100%" data-action="water" data-ml="-250">−250</button></div></div>
      ${tpls.length ? `<div class="sec-h"><h2>Шаблони</h2></div><div class="chips">${tpls.map(t => `<button class="chip" data-action="applyTpl" data-id="${t.id}">⚡ ${esc(t.name)} · ${C.round(C.sumFood(t.items).kcal)}</button>`).join('')}</div>` : ''}
      ${MEALS.map(([k, name, icon]) => {
        const es = entries.filter(e => e.meal === k), s = C.sumFood(es);
        return `<div class="card" style="padding:12px 14px"><div class="row between"><h3 style="margin:0">${icon} ${name}</h3><span class="muted" style="font-size:.85rem">${s.kcal ? C.round(s.kcal) + ' ккал' : ''}</span></div>
          ${es.length ? `<ul class="list">${es.map(e => `<li class="item" data-action="editEntry" data-id="${e.id}"><div class="main"><div class="t">${esc(e.name)}</div><div class="s">${e.grams} г · Б ${C.round(e.p)} · Ж ${C.round(e.f)} · В ${C.round(e.c)}</div></div><div class="amt">${C.round(e.kcal)}</div></li>`).join('')}</ul>` : ''}
          <div class="row" style="margin-top:8px"><button class="btn sec sm" data-action="addFood" data-meal="${k}">＋ Додати</button>
          ${es.length ? `<button class="link" data-action="saveTpl" data-meal="${k}">Зберегти як шаблон</button>` : ''}</div></div>`;
      }).join('')}
      <button class="btn sec" data-action="copyYesterday">↻ Повторити вчорашній день</button>
      <div class="sec-h"><h2>⚖️ Вага</h2><button class="link" data-action="weight">＋ Записати</button></div>
      <div class="card">
        <div class="grid3"><div class="stat"><div class="l">Зараз</div><div class="v">${lw ? lw.kg : '—'}</div></div>
          <div class="stat"><div class="l">Ціль</div><div class="v">${p.goal || '—'}</div></div>
          <div class="stat"><div class="l">Темп/тижд.</div><div class="v ${trend && trend.perWeek < 0 ? 'green' : ''}">${trend ? (trend.perWeek > 0 ? '+' : '') + trend.perWeek : '—'}</div></div></div>
        ${trend?.eta ? `<div class="sub" style="margin-top:8px">🎯 Прогноз досягнення цілі: <b>${C.humanDate(trend.eta)} ${trend.eta.slice(0, 4)}</b></div>` : ''}
        ${lw && lw.date !== C.today() ? `<div class="sub" style="margin-top:6px">Останнє зважування: ${C.humanDay(lw.date)}</div>` : ''}
        <div style="margin-top:10px">${lineChart([{ points: pts, color: 'var(--dim)', width: 1.5, dots: true }, { points: maPts, color: 'var(--accent2)', width: 2.5 }], { goal: p.goal || null, yFmt: v => C.round(v, 1),
          labels: recent.length > 1 ? [{ x: 0, text: C.humanDate(recent[0].date) }, { x: pts[pts.length - 1].x, text: C.humanDate(recent[recent.length - 1].date) }] : [] })}</div>
        <div class="sub">Сіра лінія — зважування, фіолетова — середнє за 7 днів${p.goal ? ', зелена — ціль' : ''}</div>
      </div>
      <div class="card"><div class="row between"><h3 style="margin:0">Моя норма</h3><button class="link" data-action="profile">Змінити профіль</button></div>
        <div class="grid3" style="margin-top:10px"><div class="stat"><div class="l">Обмін (BMR)</div><div class="v">${n.bmr}</div></div><div class="stat"><div class="l">Витрата</div><div class="v">${n.tdee}</div></div><div class="stat"><div class="l">Норма</div><div class="v">${n.kcal}</div></div></div>
        <div class="sub" style="margin-top:8px">ІМТ ${n.bmi} · дефіцит ${n.deficitKcal} ккал/день (≈ ${C.round(n.deficitKcal * 7 / 7700, 2)} кг на тиждень). Норма перераховується автоматично після кожного зважування.</div></div>`;
  },
  actions: {
    prevDay: () => { day = C.addDays(day, -1); rerender(); },
    nextDay: () => { if (day < C.today()) { day = C.addDays(day, 1); rerender(); } },
    profile: () => profileSheet(),
    water: el => addWater(day, +el.dataset.ml),
    addFood: el => foodSheet(el.dataset.meal),
    editEntry: el => entrySheet(db.get('foodlog', el.dataset.id)),
    applyTpl: el => applyTemplate(db.get('templates', el.dataset.id), day),
    saveTpl: el => saveTemplate(el.dataset.meal),
    copyYesterday: async () => {
      const y = dayFood(C.addDays(day, -1)); if (!y.length) return toast('Вчора нічого не записано');
      for (const e of y) { const { id, createdAt, updatedAt, ...rest } = e; await db.put('foodlog', { ...rest, date: day }); }
      toast(`Додано ${y.length} ${C.plural(y.length, 'запис', 'записи', 'записів')}`);
    },
    weight: () => weightSheet(),
  },
};

export async function addWater(d, ml) {
  const cur = waterOn(d), v = Math.max(0, cur + ml);
  await db.put('water', { id: d, date: d, ml: v });
  if (ml > 0 && v >= C.waterGoal(curWeight()) && cur < C.waterGoal(curWeight())) toast('💧 Норму води виконано!');
}

export async function applyTemplate(t, d = C.today()) {
  if (!t) return;
  for (const it of t.items) await db.put('foodlog', { ...it, date: d, meal: t.meal || guessMeal() });
  toast(`«${t.name}» додано · ${C.round(C.sumFood(t.items).kcal)} ккал`);
}

function saveTemplate(meal) {
  const es = dayFood(day).filter(e => e.meal === meal);
  openSheet(`<h2>Новий шаблон</h2><div class="sub">${es.map(e => esc(e.name)).join(', ')}</div>
    <label class="f"><span>Назва</span><input class="in" name="name" value="${esc(mealName(meal))}"></label>
    <button class="btn" data-act="save">Зберегти</button>`, {
    save: async (el, s) => {
      await db.put('templates', { name: formVal(s, 'name') || mealName(meal), meal, items: es.map(({ foodId, name, grams, kcal, p, f, c }) => ({ foodId, name, grams, kcal, p, f, c })) });
      closeSheet(); toast('Шаблон збережено — тепер додається одним дотиком');
    },
  });
}

// ---------- додавання їжі ----------
function foodSheet(meal) {
  let q = '';
  const recentIds = [...new Set(db.all('foodlog').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).map(e => e.foodId).filter(Boolean))].slice(0, 12);
  const list = s => {
    const foods = allFoods();
    const res = q ? foods.filter(f => f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40) : recentIds.map(id => foods.find(f => f.id === id)).filter(Boolean).concat(q ? [] : foods.filter(f => !recentIds.includes(f.id)).slice(0, recentIds.length ? 10 : 30));
    s.querySelector('#foodRes').innerHTML = (res.length ? res.map(f => `<li class="item" data-act="pick" data-id="${f.id}"><div class="main"><div class="t">${esc(f.name)}</div><div class="s">на 100 г: ${f.kcal} ккал · Б ${f.p} · Ж ${f.f} · В ${f.c}</div></div><div class="amt muted">›</div></li>`).join('')
      : '<li class="empty">Не знайдено</li>') + `<li class="item" data-act="custom"><div class="ico">＋</div><div class="main"><div class="t">Свій продукт${q ? ` «${esc(q)}»` : ''}</div><div class="s">ккал і БЖВ з етикетки</div></div></li>`;
  };
  openSheet(`<h2>${MEALS.find(m => m[0] === meal)[2]} ${mealName(meal)}</h2>
    <input class="in" name="q" placeholder="🔍 Пошук продукту" autocomplete="off">
    <div class="sub" style="margin-top:8px">${recentIds.length ? 'Нещодавні та популярні' : 'Популярні'}</div><ul class="list" id="foodRes"></ul>`, {
    init: list,
    input: (el, s) => { if (el.name === 'q') { q = el.value.trim(); list(s); } },
    pick: el => gramsSheet(allFoods().find(f => f.id === el.dataset.id), meal),
    custom: () => productSheet({ name: q }, f => gramsSheet(f, meal)),
  });
}

function gramsSheet(food, meal, entry = null) {
  let g = entry?.grams || food.portion || 100;
  const upd = s => { const m = C.macrosFor(food, g); s.querySelector('#gm').innerHTML = `<b>${C.round(m.kcal)} ккал</b> · Б ${C.round(m.p, 1)} · Ж ${C.round(m.f, 1)} · В ${C.round(m.c, 1)}`; };
  openSheet(`<h2>${esc(food.name)}</h2><div class="sub">на 100 г: ${food.kcal} ккал · Б ${food.p} · Ж ${food.f} · В ${food.c}</div>
    <label class="f"><span>Вага, г</span><input class="in" name="g" inputmode="decimal" value="${g}" style="font-size:1.4rem;font-weight:700"></label>
    <div class="chips">${[30, 50, 100, 150, 200, 250, 300].map(v => `<button class="chip" data-act="g" data-v="${v}">${v} г</button>`).join('')}</div>
    <div id="gm" class="card" style="margin:8px 0"></div>
    ${entry ? '' : `<div class="seg" style="margin-bottom:10px">${MEALS.map(([k, n]) => `<button class="${k === meal ? 'on' : ''}" data-act="meal" data-v="${k}">${n}</button>`).join('')}</div>`}
    <button class="btn" data-act="save">${entry ? 'Зберегти' : 'Додати'}</button>`, {
    init: upd,
    input: (el, s) => { if (el.name === 'g') { g = parseFloat(el.value.replace(',', '.')) || 0; upd(s); } },
    g: (el, s) => { g = +el.dataset.v; s.querySelector('[name=g]').value = g; upd(s); },
    meal: (el, s) => { meal = el.dataset.v; s.querySelectorAll('[data-act=meal]').forEach(b => b.classList.toggle('on', b === el)); },
    save: async () => {
      if (!g) return toast('Вкажи вагу');
      const m = C.macrosFor(food, g);
      const rec = { ...(entry || {}), date: entry?.date || day || C.today(), meal: entry?.meal || meal, foodId: food.id, name: food.name, grams: g, kcal: C.round(m.kcal, 1), p: C.round(m.p, 1), f: C.round(m.f, 1), c: C.round(m.c, 1) };
      await db.put('foodlog', rec); closeSheet();
      if (!entry) { const n = norm(), left = n.kcal - C.sumFood(dayFood(rec.date)).kcal; toast(`+${C.round(m.kcal)} ккал · ${left >= 0 ? 'залишилось ' + C.round(left) : 'понад норму на ' + C.round(-left)}`); }
    },
  });
}

function entrySheet(e) {
  const food = allFoods().find(f => f.id === e.foodId) || { id: e.foodId, name: e.name, kcal: e.kcal / e.grams * 100, p: e.p / e.grams * 100, f: e.f / e.grams * 100, c: e.c / e.grams * 100 };
  gramsSheet({ ...food, kcal: C.round(food.kcal, 1), p: C.round(food.p, 1), f: C.round(food.f, 1), c: C.round(food.c, 1) }, e.meal, e);
  const s = document.querySelector('#sheet .sheet');
  s.insertAdjacentHTML('beforeend', '<button class="btn danger" id="delEntry" style="margin-top:8px">Видалити</button>');
  s.querySelector('#delEntry').onclick = async () => { await db.del('foodlog', e.id); closeSheet(); toast('Видалено', () => db.put('foodlog', { ...e })); };
}

export function productSheet(p = {}, after) {
  openSheet(`<h2>${p.id ? 'Продукт' : 'Свій продукт'}</h2>
    <label class="f"><span>Назва</span><input class="in" name="name" value="${esc(p.name || '')}"></label>
    <div class="sub">На 100 г (з етикетки)</div>
    <div class="grid2"><label class="f"><span>Ккал</span><input class="in" name="kcal" inputmode="decimal" value="${p.kcal ?? ''}"></label>
      <label class="f"><span>Білки, г</span><input class="in" name="p" inputmode="decimal" value="${p.p ?? ''}"></label>
      <label class="f"><span>Жири, г</span><input class="in" name="f" inputmode="decimal" value="${p.f ?? ''}"></label>
      <label class="f"><span>Вуглеводи, г</span><input class="in" name="c" inputmode="decimal" value="${p.c ?? ''}"></label></div>
    <label class="f"><span>Відділ магазину</span><select class="in" name="dept">${DEPTS.map(d => `<option ${d === (p.dept || 'Інше') ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
    <button class="btn" data-act="save">Зберегти</button>`, {
    save: async (el, s) => {
      const name = formVal(s, 'name'), kcal = formNum(s, 'kcal');
      if (!name || kcal == null) return toast('Потрібні назва і калорійність');
      const f = await db.put('products', { ...p, name, kcal, p: formNum(s, 'p') || 0, f: formNum(s, 'f') || 0, c: formNum(s, 'c') || 0, dept: formVal(s, 'dept') });
      closeSheet(); after ? after(f) : toast('Продукт збережено');
    },
  });
}

// ---------- профіль ----------
export function profileSheet() {
  const p = profile() || { sex: 'm', activity: 1.375, deficit: 0.2 };
  openSheet(`<h2>Профіль</h2>
    <div class="seg"><button class="${p.sex !== 'f' ? 'on' : ''}" data-act="sex" data-v="m">Чоловік</button><button class="${p.sex === 'f' ? 'on' : ''}" data-act="sex" data-v="f">Жінка</button></div>
    <div class="grid3"><label class="f"><span>Вік</span><input class="in" name="age" inputmode="numeric" value="${p.age || ''}"></label>
      <label class="f"><span>Зріст, см</span><input class="in" name="height" inputmode="numeric" value="${p.height || ''}"></label>
      <label class="f"><span>Вага, кг</span><input class="in" name="weight" inputmode="decimal" value="${curWeight() || ''}"></label></div>
    <label class="f"><span>Цільова вага, кг</span><input class="in" name="goal" inputmode="decimal" value="${p.goal || ''}"></label>
    <label class="f"><span>Активність</span><select class="in" name="activity">${C.ACTIVITY.map(([v, n]) => `<option value="${v}" ${+p.activity === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f"><span>Темп схуднення</span><select class="in" name="deficit">${[[0, 'Підтримка ваги'], [0.1, 'М\'який (−10%)'], [0.2, 'Помірний (−20%) — рекомендовано'], [0.25, 'Швидший (−25%)']].map(([v, n]) => `<option value="${v}" ${+(p.deficit ?? 0.2) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button class="btn" data-act="save">Зберегти й порахувати</button>`, {
    sex: (el, s) => { p.sex = el.dataset.v; s.querySelectorAll('[data-act=sex]').forEach(b => b.classList.toggle('on', b === el)); },
    save: async (el, s) => {
      const np = { ...p, age: formNum(s, 'age'), height: formNum(s, 'height'), weight: formNum(s, 'weight'), goal: formNum(s, 'goal'), activity: +formVal(s, 'activity'), deficit: +formVal(s, 'deficit') };
      if (!np.age || !np.height || !np.weight) return toast('Заповни вік, зріст і вагу');
      await db.setKv('profile', np);
      if (!db.all('weight').length || C.lastWeight(db.all('weight')).kg !== np.weight) await db.put('weight', { id: C.today(), date: C.today(), kg: np.weight });
      closeSheet(); const n = C.calcNorm(np); toast(`Норма: ${n.kcal} ккал · Б ${n.p} · Ж ${n.f} · В ${n.c}`);
    },
  });
}

export function weightSheet() {
  const lw = C.lastWeight(db.all('weight'));
  openSheet(`<h2>⚖️ Зважування</h2><div class="sub">Найточніше — зранку, натщесерце, після туалету</div>
    <div class="grid2"><label class="f"><span>Вага, кг</span><input class="in" name="kg" inputmode="decimal" value="${lw?.kg || ''}" style="font-size:1.4rem;font-weight:700"></label>
    <label class="f"><span>Дата</span><input class="in" type="date" name="date" value="${C.today()}"></label></div>
    <button class="btn" data-act="save">Зберегти</button>
    ${lw ? '<button class="btn danger" data-act="delLast" style="margin-top:8px">Видалити останнє зважування</button>' : ''}`, {
    save: async (el, s) => {
      const kg = formNum(s, 'kg'), d = formVal(s, 'date') || C.today();
      if (!kg || kg < 30 || kg > 300) return toast('Перевір вагу');
      await db.put('weight', { id: d, date: d, kg: C.round(kg, 1) }); closeSheet();
      const n = norm(); toast(n ? `Збережено. Нова норма: ${n.kcal} ккал` : 'Збережено');
    },
    delLast: async () => { if (await confirmSheet(`Видалити ${lw.kg} кг (${C.humanDay(lw.date)})?`)) await db.del('weight', lw.id); },
  });
}
