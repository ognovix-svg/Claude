// Чисті функції розрахунків (без DOM) — можна тестувати в Node.

// ---------- дати й формат ----------
export const pad = n => String(n).padStart(2, '0');
export const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => dstr(new Date());
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); };
export const monthStart = s => s.slice(0, 8) + '01';
export const monthEnd = s => { const d = parseD(monthStart(s)); d.setMonth(d.getMonth() + 1); d.setDate(0); return dstr(d); };
export const prevMonth = s => { const d = parseD(monthStart(s)); d.setMonth(d.getMonth() - 1); return dstr(d); };
export const weekStart = s => { const d = parseD(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return dstr(d); };
export const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
export const inRange = (s, from, to) => s >= from && s <= to;

const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_N = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WD = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];
export const humanDate = s => { const d = parseD(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const humanDay = s => { if (s === today()) return 'Сьогодні'; if (s === addDays(today(), -1)) return 'Вчора'; const d = parseD(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${WD[d.getDay()]}`; };
export const monthName = s => { const d = parseD(s); return `${MONTHS_N[d.getMonth()]} ${d.getFullYear()}`; };
export const weekdayName = s => WD[parseD(s).getDay()];

export const round = (n, k = 0) => { const p = 10 ** k; return Math.round((n + Number.EPSILON) * p) / p; };
export const money = (n, sign = false) => {
  const v = Math.round(Math.abs(n) * 100) / 100;
  const str = v.toLocaleString('uk-UA', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return (n < 0 ? '−' : sign && n > 0 ? '+' : '') + str + ' ₴';
};

// ---------- категорії ----------
export const EXPENSE_CATS = [
  ['Продукти', '🛒'], ['Кафе', '☕'], ['Транспорт', '🚕'], ['Дім', '🏠'], ['Зв\'язок', '📱'], ['Підписки', '🔁'],
  ['Здоров\'я', '💊'], ['Одяг', '👕'], ['Розваги', '🎉'], ['Спорт', '🏋️'], ['Подарунки', '🎁'], ['Авто', '🚗'], ['Інше', '📦']];
export const INCOME_CATS = [['Зарплата', '💼'], ['Підробіток', '🧰'], ['Подарунок', '🎁'], ['Кешбек', '💸'], ['Інше', '📦']];
export const catIcon = (name, type = 'expense') => ((type === 'income' ? INCOME_CATS : EXPENSE_CATS).find(c => c[0] === name) || [, '📦'])[1];

// ---------- фінанси ----------
// Переказ: мінус з рахунку-джерела, плюс на рахунок-отримувач. Загальний баланс і статистику не змінює.
export function balances(accounts, ops) {
  const b = Object.fromEntries(accounts.map(a => [a.id, Number(a.start) || 0]));
  for (const o of ops) {
    const amt = Number(o.amount) || 0;
    if (o.type === 'expense' && o.account in b) b[o.account] -= amt;
    else if (o.type === 'income' && o.account in b) b[o.account] += amt;
    else if (o.type === 'transfer') { if (o.account in b) b[o.account] -= amt; if (o.toAccount in b) b[o.toAccount] += amt; }
  }
  return b;
}
export const totalBalance = (accounts, ops) => Object.values(balances(accounts, ops)).reduce((s, v) => s + v, 0);

export const sumOps = (ops, type, from, to, cat) => ops
  .filter(o => o.type === type && inRange(o.date, from, to) && (!cat || o.category === cat))
  .reduce((s, o) => s + (Number(o.amount) || 0), 0);

export function byCategory(ops, type, from, to) {
  const m = {};
  for (const o of ops) if (o.type === type && inRange(o.date, from, to)) m[o.category || 'Інше'] = (m[o.category || 'Інше'] || 0) + Number(o.amount);
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

export function periodStats(ops, ref = today(), period = 'month') {
  let from, to, pFrom, pTo, days;
  if (period === 'week') { from = weekStart(ref); to = addDays(from, 6); pFrom = addDays(from, -7); pTo = addDays(from, -1); }
  else { from = monthStart(ref); to = monthEnd(ref); pFrom = prevMonth(ref); pTo = monthEnd(pFrom); }
  const elapsed = Math.max(1, Math.min(daysBetween(from, ref) + 1, daysBetween(from, to) + 1));
  const exp = sumOps(ops, 'expense', from, to), inc = sumOps(ops, 'income', from, to);
  // для порівняння — та сама кількість днів минулого періоду
  const prevExpSame = sumOps(ops, 'expense', pFrom, addDays(pFrom, elapsed - 1));
  const prevExp = sumOps(ops, 'expense', pFrom, pTo), prevInc = sumOps(ops, 'income', pFrom, pTo);
  return { from, to, exp, inc, net: inc - exp, prevExp, prevInc, prevExpSame, avgDay: exp / elapsed,
    diffPct: prevExpSame ? (exp - prevExpSame) / prevExpSame * 100 : null, byCat: byCategory(ops, 'expense', from, to), incByCat: byCategory(ops, 'income', from, to) };
}

export function budgetStatus(budgets, ops, ref = today()) {
  const from = monthStart(ref), to = monthEnd(ref);
  return budgets.map(b => {
    const spent = sumOps(ops, 'expense', from, to, b.category === '*' ? null : b.category);
    const pct = b.limit > 0 ? spent / b.limit * 100 : 0;
    return { ...b, spent, left: b.limit - spent, pct, level: pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok' };
  }).sort((a, b) => b.pct - a.pct);
}

// Скільки бюджету залишилось на місяць: загальний бюджет '*' або сума категорійних
export function monthBudgetLeft(budgets, ops, ref = today()) {
  const st = budgetStatus(budgets, ops, ref);
  const total = st.find(b => b.category === '*');
  if (total) return { limit: total.limit, spent: total.spent, left: total.left, pct: total.pct };
  if (!st.length) return null;
  const limit = st.reduce((s, b) => s + b.limit, 0), spent = st.reduce((s, b) => s + b.spent, 0);
  return { limit, spent, left: limit - spent, pct: limit ? spent / limit * 100 : 0 };
}

// Останні комбінації «категорія + сума» для швидкого додавання
export function recentCombos(ops, n = 6) {
  const seen = new Set(), out = [];
  for (const o of [...ops].filter(o => o.type !== 'transfer').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))) {
    const k = o.type + '|' + o.category + '|' + o.amount;
    if (seen.has(k)) continue; seen.add(k); out.push(o); if (out.length >= n) break;
  }
  return out;
}
export function recentCats(ops, type, n = 8) {
  const out = [];
  for (const o of [...ops].filter(o => o.type === type).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))) {
    if (!out.includes(o.category)) out.push(o.category); if (out.length >= n) break;
  }
  for (const [c] of (type === 'income' ? INCOME_CATS : EXPENSE_CATS)) { if (out.length >= n) break; if (!out.includes(c)) out.push(c); }
  return out;
}

// ---------- харчування ----------
export const ACTIVITY = [[1.2, 'Сидячий спосіб життя'], [1.375, 'Легка активність (1–3 тренування)'], [1.55, 'Помірна (3–5 тренувань)'], [1.725, 'Висока (6–7 тренувань)']];

export function bmr({ sex, weight, height, age }) {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'f' ? -161 : 5);
}

// Норма з помірним дефіцитом: −20% від TDEE, але не нижче безпечного мінімуму і BMR
export function calcNorm(profile, weight = profile.weight) {
  if (!profile || !weight || !profile.height || !profile.age) return null;
  const p = { ...profile, weight };
  const b = bmr(p), tdee = b * (profile.activity || 1.2);
  const deficit = profile.deficit ?? 0.2;
  const minSafe = profile.sex === 'f' ? 1200 : 1500;
  let kcal = tdee * (1 - deficit);
  const floored = kcal < Math.max(minSafe, b);
  kcal = Math.max(kcal, minSafe, b);
  // при надмірній вазі білок рахуємо від «скоригованої» ваги (ІМТ 25)
  const hM = profile.height / 100, bmi = weight / (hM * hM);
  const refW = bmi > 30 ? 25 * hM * hM : weight;
  const protein = 1.8 * refW, fat = Math.max(0.8 * refW, kcal * 0.25 / 9);
  const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
  return { bmr: round(b), tdee: round(tdee), kcal: round(kcal), p: round(protein), f: round(fat), c: round(carbs), bmi: round(bmi, 1), floored, deficitKcal: round(tdee - kcal) };
}

export const macrosFor = (food, grams) => ({ kcal: food.kcal * grams / 100, p: food.p * grams / 100, f: food.f * grams / 100, c: food.c * grams / 100 });
export function sumFood(entries) {
  return entries.reduce((s, e) => ({ kcal: s.kcal + (+e.kcal || 0), p: s.p + (+e.p || 0), f: s.f + (+e.f || 0), c: s.c + (+e.c || 0) }), { kcal: 0, p: 0, f: 0, c: 0 });
}
export const waterGoal = weight => Math.round(Math.min(3500, Math.max(1500, (weight || 70) * 30)) / 250) * 250;

// ---------- вага ----------
export function lastWeight(weights) { const s = [...weights].sort((a, b) => a.date.localeCompare(b.date)); return s.length ? s[s.length - 1] : null; }

// Ковзне середнє за n днів (календарних)
export function movingAvg(points, n = 7) {
  const s = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return s.map(pt => {
    const from = addDays(pt.date, -(n - 1));
    const w = s.filter(q => q.date >= from && q.date <= pt.date);
    return { date: pt.date, value: w.reduce((t, q) => t + q.kg, 0) / w.length };
  });
}

// Темп (кг/тиждень) — лінійна регресія за останні 28 днів; прогноз дати цілі
export function weightTrend(weights, goal) {
  const s = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  if (s.length < 2) return null;
  const last = s[s.length - 1].date, from = addDays(last, -27);
  const pts = s.filter(q => q.date >= from);
  if (pts.length < 2) return null;
  const xs = pts.map(q => daysBetween(pts[0].date, q.date)), ys = pts.map(q => q.kg);
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  const den = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  if (!den) return null;
  const slope = xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0) / den; // кг/день
  const perWeek = slope * 7;
  const cur = movingAvg(s, 7).pop().value;
  let eta = null;
  if (goal && slope < 0 && cur > goal) eta = addDays(last, Math.ceil((cur - goal) / -slope));
  return { perWeek: round(perWeek, 2), current: round(cur, 1), eta };
}

// ---------- тренування ----------
export const workoutKcal = (met, kg, minutes) => round(met * (kg || 70) * minutes / 60);

export function isWorkoutDay(date, days = [1, 3, 5]) { return days.includes(parseD(date).getDay()); }

// Наступне тренування в ротації A→B→C
export function nextWorkoutKey(history, order = ['A', 'B', 'C']) {
  const done = history.filter(w => w.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
  if (!done.length) return order[0];
  const last = done[done.length - 1].key;
  return order[(order.indexOf(last) + 1) % order.length] || order[0];
}

// Автопрогресія: усі підходи виконано на цільові повтори → +step; досягли max → складніший варіант
export function progress(state, ex, setsDone) {
  const cur = state || { level: 0, target: ex.base };
  const allDone = setsDone.length >= ex.sets && setsDone.every(r => r >= cur.target);
  if (!allDone) return { ...cur, last: 'same' };
  let target = cur.target + ex.step, level = cur.level, last = 'up';
  if (target > ex.max) {
    if (level < ex.levels.length - 1) { level++; target = ex.base; last = 'level'; } else { target = ex.max + ex.step; }
  }
  return { level, target, last };
}

// ---------- серія днів ----------
// Серія = поспіль дні з будь-якою активністю (їжа / витрата / тренування / вода)
export function streak(activeDates, ref = today()) {
  const set = new Set(activeDates);
  let d = set.has(ref) ? ref : addDays(ref, -1), n = 0;
  while (set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
export function bestStreak(activeDates) {
  const s = [...new Set(activeDates)].sort();
  let best = 0, cur = 0, prev = null;
  for (const d of s) { cur = prev && addDays(prev, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  return best;
}

// ---------- автопідказки ----------
export function hints(ctx) {
  const out = [];
  const h = ctx.hour ?? new Date().getHours();
  const { norm, eaten, water, waterGoal: wg, budgets = [], workoutToday, workoutDone, shoppingCount, steps } = ctx;
  if (workoutToday && !workoutDone) out.push({ k: 'info', t: `💪 Сьогодні тренування: ${workoutToday}` });
  if (norm && eaten) {
    const left = norm.kcal - eaten.kcal;
    if (left < -50) out.push({ k: 'bad', t: `🍽 Перевищено норму на ${round(-left)} ккал. Завтра трохи менше — і все ок.` });
    else if (h >= 16 && left > 150) out.push({ k: 'info', t: `🍽 Залишилось ${round(left)} ккал на вечерю` });
    if (h >= 15 && eaten.p < norm.p * 0.5) out.push({ k: 'warn', t: `🥩 Мало білка: ${round(eaten.p)} з ${norm.p} г. Додай сир, яйця чи курку.` });
    if (h >= 12 && eaten.kcal === 0) out.push({ k: 'warn', t: '📝 Ти ще нічого не записав у харчування сьогодні' });
  }
  if (wg && h >= 14 && water < wg * 0.5) out.push({ k: 'warn', t: `💧 Випито лише ${water} мл з ${wg}. Час на склянку води!` });
  for (const b of budgets) {
    const name = b.category === '*' ? 'загальний бюджет' : `бюджет на «${b.category}»`;
    if (b.level === 'over') out.push({ k: 'bad', t: `💸 ${name[0].toUpperCase() + name.slice(1)} вичерпано: ${round(b.pct)}%` });
    else if (b.level === 'warn') out.push({ k: 'warn', t: `💸 ${name[0].toUpperCase() + name.slice(1)} використано на ${round(b.pct)}%` });
  }
  if (shoppingCount) out.push({ k: 'info', t: `🛒 У списку покупок ${shoppingCount} ${plural(shoppingCount, 'позиція', 'позиції', 'позицій')}` });
  if (steps != null && h >= 19 && steps < 6000) out.push({ k: 'warn', t: `🚶 Лише ${steps} кроків. Коротка прогулянка ввечері?` });
  if (workoutDone) out.push({ k: 'good', t: '✅ Тренування виконано. Красава!' });
  return out;
}

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many; if (b > 1 && b < 5) return few; if (b === 1) return one; return many;
}

// ---------- досягнення ----------
export function achievements(s) {
  return [
    { id: 'first-op', icon: '💳', name: 'Перша витрата', ok: s.ops >= 1 },
    { id: 'ops-50', icon: '📒', name: '50 записів у фінансах', ok: s.ops >= 50 },
    { id: 'streak-3', icon: '🔥', name: 'Серія 3 дні', ok: s.best >= 3 },
    { id: 'streak-7', icon: '🔥', name: 'Серія 7 днів', ok: s.best >= 7 },
    { id: 'streak-30', icon: '🏆', name: 'Серія 30 днів', ok: s.best >= 30 },
    { id: 'wo-1', icon: '💪', name: 'Перше тренування', ok: s.workouts >= 1 },
    { id: 'wo-10', icon: '🥇', name: '10 тренувань', ok: s.workouts >= 10 },
    { id: 'kg-1', icon: '⚖️', name: '−1 кг', ok: s.lost >= 1 },
    { id: 'kg-5', icon: '🎯', name: '−5 кг', ok: s.lost >= 5 },
    { id: 'water', icon: '💧', name: 'Норма води', ok: s.waterGoalDays >= 1 },
  ];
}
