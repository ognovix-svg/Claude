// Фінанси: рахунки, операції, швидке додавання, бюджети, статистика
import * as db from '../db.js';
import * as C from '../calc.js';
import { esc, toast, openSheet, closeSheet, formVal, formNum, numpadHtml, numpadPress, npValue, bar, donut, barChart, PALETTE, confirmSheet } from '../ui.js';

let tab = 'ops', period = 'month', showAll = false;

export const accounts = () => db.all('accounts').sort((a, b) => (a.order || 0) - (b.order || 0));
const accName = id => db.get('accounts', id)?.name || '—';
const accIcon = id => db.get('accounts', id)?.icon || '💼';
const ops = () => db.all('ops');

function opRow(o) {
  const tr = o.type === 'transfer';
  const icon = tr ? '🔁' : C.catIcon(o.category, o.type);
  const title = tr ? `${accName(o.account)} → ${accName(o.toAccount)}` : esc(o.category);
  const sub = [tr ? '<span class="pill transfer">переказ</span>' : esc(accName(o.account)), o.note ? esc(o.note) : ''].filter(Boolean).join(' · ');
  const amt = tr ? `<span class="muted">${C.money(o.amount)}</span>` : o.type === 'income' ? `<span class="green">${C.money(o.amount, true)}</span>` : C.money(-o.amount);
  return `<li class="item" data-action="editOp" data-id="${o.id}"><div class="ico">${icon}</div><div class="main"><div class="t">${title}</div><div class="s">${sub}</div></div><div class="amt">${amt}</div></li>`;
}

function opsTab() {
  const list = ops().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  if (!list.length) return '<div class="card empty">Ще немає операцій.<br>Натисни <b>+</b>, щоб додати першу витрату.</div>';
  const shown = showAll ? list : list.slice(0, 60);
  const groups = {};
  for (const o of shown) (groups[o.date] ||= []).push(o);
  return Object.entries(groups).map(([d, arr]) => {
    const exp = arr.filter(o => o.type === 'expense').reduce((s, o) => s + +o.amount, 0);
    return `<div class="sec-h"><h2 style="font-size:.95rem">${C.humanDay(d)}</h2><span class="muted" style="font-size:.85rem">${exp ? C.money(-exp) : ''}</span></div>
      <div class="card" style="margin-top:6px;padding:4px 14px"><ul class="list">${arr.map(opRow).join('')}</ul></div>`;
  }).join('') + (list.length > shown.length ? `<button class="btn sec" data-action="showAll">Показати всі (${list.length})</button>` : '');
}

function statsTab() {
  const st = C.periodStats(ops(), C.today(), period);
  const diff = st.diffPct == null ? '' : `<span class="${st.diffPct > 0 ? 'red' : 'green'}">${st.diffPct > 0 ? '▲' : '▼'} ${Math.abs(C.round(st.diffPct))}%</span> до мин. ${period === 'month' ? 'місяця' : 'тижня'} (за ту ж кількість днів)`;
  const cats = st.byCat;
  // витрати за останні 6 місяців
  const months = []; let m = C.monthStart(C.today());
  for (let i = 0; i < 6; i++) { months.unshift(m); m = C.prevMonth(m); }
  const bars = months.map(ms => ({ label: C.monthName(ms).slice(0, 3), value: C.sumOps(ops(), 'expense', ms, C.monthEnd(ms)) }));
  return `<div class="seg" style="margin:12px 0">${[['week', 'Тиждень'], ['month', 'Місяць']].map(([k, n]) => `<button class="${period === k ? 'on' : ''}" data-action="period" data-p="${k}">${n}</button>`).join('')}</div>
  <div class="card">
    <div class="sub">${period === 'month' ? C.monthName(st.from) : `${C.humanDate(st.from)} – ${C.humanDate(st.to)}`}</div>
    <div class="grid3" style="margin-top:10px">
      <div class="stat"><div class="l">Витрати</div><div class="v red">${C.money(st.exp)}</div></div>
      <div class="stat"><div class="l">Доходи</div><div class="v green">${C.money(st.inc)}</div></div>
      <div class="stat"><div class="l">Різниця</div><div class="v">${C.money(st.net, true)}</div></div>
    </div>
    <div class="grid2" style="margin-top:10px">
      <div class="stat"><div class="l">Середньо на день</div><div class="v">${C.money(C.round(st.avgDay))}</div></div>
      <div class="stat"><div class="l">Минулий ${period === 'month' ? 'місяць' : 'тиждень'}</div><div class="v">${C.money(st.prevExp)}</div></div>
    </div>
    <div class="sub" style="margin-top:10px">${diff}</div>
  </div>
  <div class="card"><h3>За категоріями</h3>
    ${cats.length ? `<div class="row" style="align-items:center;gap:16px"><div>${donut(cats)}</div><ul class="list" style="flex:1">${cats.slice(0, 6).map(([c, v], i) => `<li class="row between" style="padding:4px 0;font-size:.88rem"><span><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${PALETTE[i]};margin-right:6px"></i>${C.catIcon(c)} ${esc(c)}</span><b>${C.round(v / st.exp * 100)}%</b></li>`).join('')}</ul></div>
    <ul class="list" style="margin-top:8px">${cats.map(([c, v]) => `<li class="item"><div class="ico">${C.catIcon(c)}</div><div class="main"><div class="t">${esc(c)}</div>${bar(v / cats[0][1] * 100)}</div><div class="amt">${C.money(v)}</div></li>`).join('')}</ul>`
    : '<div class="empty">Витрат за період немає</div>'}
  </div>
  ${st.incByCat.length ? `<div class="card"><h3>Доходи</h3><ul class="list">${st.incByCat.map(([c, v]) => `<li class="item"><div class="ico">${C.catIcon(c, 'income')}</div><div class="main"><div class="t">${esc(c)}</div></div><div class="amt green">${C.money(v)}</div></li>`).join('')}</ul></div>` : ''}
  <div class="card"><h3>Витрати за 6 місяців</h3>${barChart(bars, { fmt: v => v >= 1000 ? C.round(v / 1000, 1) + 'k' : C.round(v) })}</div>`;
}

function budgetsTab() {
  const st = C.budgetStatus(db.all('budgets'), ops());
  const left = C.monthBudgetLeft(db.all('budgets'), ops());
  const dLeft = C.daysBetween(C.today(), C.monthEnd(C.today())) + 1;
  return `${left ? `<div class="card"><div class="sub">Залишок бюджету на ${C.monthName(C.today()).split(' ')[0].toLowerCase()}</div><div class="big ${left.left < 0 ? 'red' : ''}">${C.money(left.left)}</div>
    <div class="sub">≈ ${C.money(Math.max(0, C.round(left.left / dLeft)))} на день · ${dLeft} ${C.plural(dLeft, 'день', 'дні', 'днів')} до кінця місяця</div></div>` : ''}
  <div class="card">${st.length ? `<ul class="list">${st.map(b => `<li class="item" data-action="editBudget" data-id="${b.id}" style="display:block">
      <div class="row between"><b>${b.category === '*' ? '💰 Загальний' : C.catIcon(b.category) + ' ' + esc(b.category)}</b><span class="${b.level === 'over' ? 'red' : b.level === 'warn' ? 'yellow' : 'muted'}">${C.money(b.spent)} / ${C.money(b.limit)}</span></div>
      <div style="margin:8px 0 2px">${bar(b.pct, b.level === 'ok' ? '' : b.level)}</div>
      <div class="sub">${b.left >= 0 ? `Залишилось ${C.money(b.left)}` : `Перевищено на ${C.money(-b.left)}`} · ${C.round(b.pct)}%</div></li>`).join('')}</ul>`
    : '<div class="empty">Бюджетів ще немає. Задай ліміт на місяць — загальний або на категорію. Попередження з’являться на 80% і 100%.</div>'}
    <button class="btn sec" data-action="addBudget" style="margin-top:10px">+ Додати бюджет</button></div>`;
}

export default {
  title: 'Фінанси',
  render() {
    const accs = accounts(), bal = C.balances(accs, ops());
    const total = Object.values(bal).reduce((s, v) => s + v, 0);
    const mon = C.periodStats(ops(), C.today(), 'month');
    return `<div class="card"><div class="sub">Загальний баланс</div><div class="big">${C.money(total)}</div>
      <div class="sub">У цьому місяці: <span class="red">${C.money(-mon.exp)}</span> · <span class="green">${C.money(mon.inc, true)}</span></div>
      <div class="chips" style="margin-top:12px">${accs.map(a => `<button class="chip" data-action="editAccount" data-id="${a.id}">${a.icon || '💼'} ${esc(a.name)} · <b>${C.money(bal[a.id])}</b></button>`).join('')}
        <button class="chip" data-action="addAccount">＋ рахунок</button></div>
      <div class="grid2" style="margin-top:6px"><button class="btn sec sm" style="width:100%" data-action="transfer">🔁 Переказ</button><button class="btn sec sm" style="width:100%" data-action="income">＋ Дохід</button></div></div>
      <div class="seg">${[['ops', 'Операції'], ['stats', 'Статистика'], ['budgets', 'Бюджети']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-action="tab" data-t="${k}">${n}</button>`).join('')}</div>
      ${tab === 'ops' ? opsTab() : tab === 'stats' ? statsTab() : budgetsTab()}
      <button class="fab" data-action="add" aria-label="Додати витрату">＋</button>`;
  },
  actions: {
    tab: el => { tab = el.dataset.t; rerender(); },
    period: el => { period = el.dataset.p; rerender(); },
    showAll: () => { showAll = true; rerender(); },
    add: () => opSheet({ type: 'expense' }),
    income: () => opSheet({ type: 'income' }),
    transfer: () => opSheet({ type: 'transfer' }),
    editOp: el => { const o = db.get('ops', el.dataset.id); if (o) opSheet(o); },
    addAccount: () => accountSheet({}),
    editAccount: el => accountSheet(db.get('accounts', el.dataset.id)),
    addBudget: () => budgetSheet({}),
    editBudget: el => budgetSheet(db.get('budgets', el.dataset.id)),
  },
};
const rerender = () => window.dispatchEvent(new Event('app:render'));

// ---------- форма операції (швидке додавання) ----------
export function opSheet(init = {}) {
  const editing = !!init.id;
  const st = { type: init.type || 'expense', amount: init.amount ? String(init.amount).replace('.', ',') : '', category: init.category || '',
    account: init.account || accounts()[0]?.id, toAccount: init.toAccount || accounts()[1]?.id, date: init.date || C.today(), note: init.note || '' };
  const draw = s => {
    const accs = accounts();
    const cats = st.type === 'income' ? C.recentCats(ops(), 'income', 10) : C.recentCats(ops(), 'expense', 13);
    if (!st.category && st.type !== 'transfer') st.category = cats[0];
    const combos = !editing && st.type !== 'transfer' ? C.recentCombos(ops().filter(o => o.type === st.type), 5) : [];
    s.innerHTML = `<h2>${editing ? 'Редагувати' : 'Нова операція'}</h2>
      <div class="seg">${[['expense', 'Витрата'], ['income', 'Дохід'], ['transfer', 'Переказ']].map(([k, n]) => `<button class="${st.type === k ? 'on' : ''}" data-act="type" data-v="${k}">${n}</button>`).join('')}</div>
      ${combos.length ? `<div class="sub" style="margin-top:12px">Повторити одним дотиком</div><div class="chips">${combos.map(o => `<button class="chip" data-act="combo" data-cat="${esc(o.category)}" data-amt="${o.amount}" data-acc="${o.account}">${C.catIcon(o.category, o.type)} ${esc(o.category)} · ${C.money(o.amount)}</button>`).join('')}</div>` : ''}
      <div class="amount-display ${st.type === 'income' ? 'green' : ''}">${st.amount || '0'} ₴</div>
      ${st.type === 'transfer' ? `
        <div class="sub">З рахунку</div><div class="chips">${accs.map(a => `<button class="chip ${st.account === a.id ? 'on' : ''}" data-act="acc" data-v="${a.id}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>
        <div class="sub">На рахунок</div><div class="chips">${accs.map(a => `<button class="chip ${st.toAccount === a.id ? 'on' : ''}" data-act="toAcc" data-v="${a.id}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>`
      : `<div class="chips" style="flex-wrap:wrap">${cats.map(c => `<button class="chip ${st.category === c ? 'on' : ''}" data-act="cat" data-v="${esc(c)}">${C.catIcon(c, st.type)} ${esc(c)}</button>`).join('')}</div>
        <div class="chips">${accs.map(a => `<button class="chip ${st.account === a.id ? 'on' : ''}" data-act="acc" data-v="${a.id}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>`}
      ${numpadHtml()}
      <div class="grid2"><label class="f"><span>Дата</span><input class="in" type="date" name="date" value="${st.date}"></label>
      <label class="f"><span>Нотатка</span><input class="in" name="note" value="${esc(st.note)}" placeholder="необов'язково"></label></div>
      <button class="btn" data-act="save">${editing ? 'Зберегти' : 'Додати'}</button>
      ${editing ? '<button class="btn danger" data-act="del" style="margin-top:8px">Видалити</button>' : ''}`;
  };
  const sync = s => { st.date = formVal(s, 'date') || st.date; st.note = formVal(s, 'note'); };
  const save = async (s, override) => {
    sync(s);
    const amount = override?.amount ?? npValue(st.amount);
    if (!amount) return toast('Введи суму');
    if (st.type === 'transfer' && st.account === st.toAccount) return toast('Обери різні рахунки');
    const rec = { ...(editing ? init : {}), type: st.type, amount: C.round(amount, 2), date: st.date, note: st.note, account: override?.account || st.account,
      category: st.type === 'transfer' ? '' : (override?.category || st.category), toAccount: st.type === 'transfer' ? st.toAccount : '' };
    const saved = await db.put('ops', rec);
    closeSheet();
    toast(editing ? 'Збережено' : `${st.type === 'income' ? 'Дохід' : st.type === 'transfer' ? 'Переказ' : 'Витрата'} ${C.money(amount)}`, editing ? null : () => db.del('ops', saved.id));
    if (st.type === 'expense') budgetAlert(rec.category);
  };
  openSheet('', {
    init: draw,
    type: (el, s) => { sync(s); st.type = el.dataset.v; st.category = ''; draw(s); },
    cat: (el, s) => { sync(s); st.category = el.dataset.v; draw(s); },
    acc: (el, s) => { sync(s); st.account = el.dataset.v; draw(s); },
    toAcc: (el, s) => { sync(s); st.toAccount = el.dataset.v; draw(s); },
    np: (el, s) => { st.amount = numpadPress(st.amount, el.dataset.k); s.querySelector('.amount-display').textContent = (st.amount || '0') + ' ₴'; },
    combo: (el, s) => save(s, { amount: +el.dataset.amt, category: el.dataset.cat, account: el.dataset.acc }),
    save: (el, s) => save(s),
    del: async () => { const id = init.id; await db.del('ops', id); closeSheet(); toast('Видалено', () => db.put('ops', { ...init })); },
  });
}

// Попередження про бюджет після витрати
export function budgetAlert(category) {
  const st = C.budgetStatus(db.all('budgets'), ops()).filter(b => b.category === category || b.category === '*');
  const bad = st.find(b => b.level !== 'ok');
  if (bad) setTimeout(() => toast(`${bad.level === 'over' ? '⛔' : '⚠️'} ${bad.category === '*' ? 'Загальний бюджет' : 'Бюджет «' + bad.category + '»'}: ${C.round(bad.pct)}%`), 2600);
}

// ---------- рахунок ----------
function accountSheet(a = {}) {
  const icons = ['💵', '💳', '🏦', '🐷', '💶', '💲', '🪙', '📈'];
  let icon = a.icon || '💳';
  const bal = a.id ? C.balances([a], ops())[a.id] : 0;
  openSheet(`<h2>${a.id ? 'Рахунок' : 'Новий рахунок'}</h2>
    <label class="f"><span>Назва</span><input class="in" name="name" value="${esc(a.name || '')}" placeholder="Напр. Монобанк"></label>
    <div class="chips">${icons.map(i => `<button class="chip ${i === icon ? 'on' : ''}" data-act="icon" data-v="${i}">${i}</button>`).join('')}</div>
    <label class="f"><span>${a.id ? 'Поточний баланс (змінить стартовий залишок)' : 'Початковий залишок'}</span><input class="in" name="bal" inputmode="decimal" value="${a.id ? C.round(bal, 2) : ''}" placeholder="0"></label>
    <button class="btn" data-act="save">Зберегти</button>
    ${a.id ? '<button class="btn danger" data-act="del" style="margin-top:8px">Видалити рахунок</button>' : ''}`, {
    icon: (el, s) => { icon = el.dataset.v; s.querySelectorAll('[data-act=icon]').forEach(b => b.classList.toggle('on', b === el)); },
    save: async (el, s) => {
      const name = formVal(s, 'name'); if (!name) return toast('Введи назву');
      const want = formNum(s, 'bal') || 0;
      const start = a.id ? (Number(a.start) || 0) + (want - bal) : want;
      await db.put('accounts', { ...a, name, icon, start: C.round(start, 2), order: a.order || Date.now() });
      closeSheet(); toast('Збережено');
    },
    del: async () => {
      if (ops().some(o => o.account === a.id || o.toAccount === a.id)) { closeSheet(); return toast('Є операції з цим рахунком — спершу видали їх'); }
      if (accounts().length <= 1) return toast('Потрібен хоча б один рахунок');
      if (await confirmSheet(`Видалити «${a.name}»?`)) { await db.del('accounts', a.id); toast('Рахунок видалено'); }
    },
  });
}

// ---------- бюджет ----------
function budgetSheet(b = {}) {
  const used = db.all('budgets').filter(x => x.id !== b.id).map(x => x.category);
  const opts = [['*', '💰 Загальний на місяць'], ...C.EXPENSE_CATS.map(([c, i]) => [c, `${i} ${c}`])].filter(([c]) => !used.includes(c));
  openSheet(`<h2>${b.id ? 'Бюджет' : 'Новий бюджет'}</h2>
    <label class="f"><span>Категорія</span><select class="in" name="cat">${opts.map(([c, n]) => `<option value="${esc(c)}" ${b.category === c ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="f"><span>Ліміт на місяць, ₴</span><input class="in" name="limit" inputmode="decimal" value="${b.limit || ''}" placeholder="5000"></label>
    <button class="btn" data-act="save">Зберегти</button>
    ${b.id ? '<button class="btn danger" data-act="del" style="margin-top:8px">Видалити</button>' : ''}`, {
    save: async (el, s) => {
      const limit = formNum(s, 'limit'); if (!limit) return toast('Введи ліміт');
      await db.put('budgets', { ...b, category: formVal(s, 'cat'), limit }); closeSheet(); toast('Бюджет збережено');
    },
    del: async () => { await db.del('budgets', b.id); closeSheet(); toast('Видалено', () => db.put('budgets', { ...b })); },
  });
}
