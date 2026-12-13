// Покупки: «Треба купити» / «Куплено», відділи, ціна → автоматична витрата, часті товари
import * as db from '../db.js';
import * as C from '../calc.js';
import { DEPTS, DEPT_ICON, STARTER_FOODS, HOUSEHOLD } from '../data/foods.js';
import { esc, toast, openSheet, closeSheet, numpadHtml, numpadPress, npValue, confirmSheet } from '../ui.js';
import { accounts, budgetAlert } from './finance.js';

let showBought = false;
const rerender = () => window.dispatchEvent(new Event('app:render'));
const norm = s => s.trim().toLowerCase();

// Відділ визначаємо автоматично: з історії, з довідника продуктів або побутових товарів
export function guessDept(name) {
  const n = norm(name);
  const hist = db.raw('shopping').filter(i => norm(i.name) === n && i.dept).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  if (hist) return hist.dept;
  const f = [...db.all('products'), ...STARTER_FOODS].find(f => norm(f.name) === n) || [...db.all('products'), ...STARTER_FOODS].find(f => norm(f.name).startsWith(n) || n.startsWith(norm(f.name).split(' ')[0]));
  if (f?.dept) return f.dept;
  if (HOUSEHOLD.some(h => norm(h) === n)) return 'Побутове';
  return 'Інше';
}

// Часті товари: найчастіше куплені, яких зараз немає у списку
function frequent() {
  const cnt = {};
  for (const i of db.raw('shopping')) if (i.done || i.deleted) cnt[i.name] = (cnt[i.name] || 0) + 1;
  const active = new Set(db.all('shopping').filter(i => !i.done).map(i => norm(i.name)));
  return Object.entries(cnt).filter(([n]) => !active.has(norm(n))).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n]) => n);
}

export async function addItem(name, extra = {}) {
  name = name.trim(); if (!name) return;
  const dup = db.all('shopping').find(i => !i.done && norm(i.name) === norm(name));
  if (dup) { if (extra.qty) await db.put('shopping', { ...dup, qty: [dup.qty, extra.qty].filter(Boolean).join(' + ') }); return dup; }
  return db.put('shopping', { name: name[0].toUpperCase() + name.slice(1), dept: extra.dept || guessDept(name), qty: extra.qty || '', done: false, ...extra });
}

export default {
  title: 'Покупки',
  render() {
    const items = db.all('shopping');
    const todo = items.filter(i => !i.done), done = items.filter(i => i.done).sort((a, b) => (b.boughtAt || '').localeCompare(a.boughtAt || ''));
    const groups = DEPTS.map(d => [d, todo.filter(i => (i.dept || 'Інше') === d)]).filter(([, a]) => a.length);
    const freq = frequent();
    const names = [...new Set([...db.raw('shopping').map(i => i.name), ...db.all('products').map(p => p.name), ...STARTER_FOODS.map(f => f.name), ...HOUSEHOLD])];
    const monthSpent = C.sumOps(db.all('ops').filter(o => o.source === 'shopping'), 'expense', C.monthStart(C.today()), C.today());
    return `<div class="card" style="padding:12px">
        <div class="row"><input class="in" id="shopInput" list="shopNames" placeholder="Додати товар… (напр. «Молоко 2»)" data-enter="addFromInput" autocomplete="off"><button class="btn sm" data-action="addFromInput">＋</button></div>
        <datalist id="shopNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        ${freq.length ? `<div class="sub" style="margin-top:10px">Часто купуєш</div><div class="chips">${freq.map(n => `<button class="chip" data-action="addName" data-n="${esc(n)}">＋ ${esc(n)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="sec-h"><h2>Треба купити · ${todo.length}</h2></div>${monthSpent ? `<div class="sub" style="margin:0 2px">Витрачено на покупки цього місяця: ${C.money(monthSpent)}</div>` : ''}
      ${groups.length ? groups.map(([d, arr]) => `<div class="card" style="padding:6px 14px"><div class="sub" style="padding-top:6px">${DEPT_ICON[d] || '📦'} ${esc(d)}</div>
        <ul class="list">${arr.map(i => `<li class="item"><button class="check" data-action="buy" data-id="${i.id}" aria-label="Куплено"></button>
          <div class="main" data-action="edit" data-id="${i.id}"><div class="t">${esc(i.name)}</div>${i.qty ? `<div class="s">${esc(i.qty)}</div>` : ''}</div></li>`).join('')}</ul></div>`).join('')
        : '<div class="card empty">Список порожній 🎉<br>Додай товар вище або з меню на тиждень.</div>'}
      ${todo.length > 1 ? '<button class="btn sec" data-action="buyMany">🧾 Купив усе одним чеком</button>' : ''}
      ${done.length ? `<div class="sec-h"><h2>Куплено · ${done.length}</h2><button class="link" data-action="toggleBought">${showBought ? 'Сховати' : 'Показати'}</button></div>
        ${showBought ? `<div class="card" style="padding:4px 14px"><ul class="list">${done.slice(0, 50).map(i => `<li class="item"><button class="check on" data-action="unbuy" data-id="${i.id}" aria-label="Повернути"></button>
          <div class="main"><div class="t" style="text-decoration:line-through;color:var(--muted)">${esc(i.name)}</div><div class="s">${i.boughtAt ? C.humanDay(i.boughtAt.slice(0, 10)) : ''}</div></div>${i.price ? `<div class="amt muted">${C.money(i.price)}</div>` : ''}</li>`).join('')}</ul>
          <button class="btn danger sm" data-action="clearBought" style="margin:8px 0">Очистити куплені</button></div>` : ''}` : ''}`;
  },
  actions: {
    addFromInput: async () => {
      const inp = document.getElementById('shopInput'); const v = inp.value.trim(); if (!v) return;
      const m = v.match(/^(.*?)\s+(\d+(?:[.,]\d+)?\s*(?:шт|кг|г|л|мл|уп|пач)?\.?)$/i);
      inp.value = ''; inp.blur();
      await addItem(m ? m[1] : v, m ? { qty: m[2] } : {});
    },
    addName: el => addItem(el.dataset.n),
    buy: el => buySheet([db.get('shopping', el.dataset.id)]),
    buyMany: () => buySheet(db.all('shopping').filter(i => !i.done)),
    unbuy: async el => { const i = db.get('shopping', el.dataset.id); await db.put('shopping', { ...i, done: false, boughtAt: '' }); if (i.opId && db.get('ops', i.opId)) toast('Витрату за товар залишено у фінансах'); },
    edit: el => editSheet(db.get('shopping', el.dataset.id)),
    toggleBought: () => { showBought = !showBought; rerender(); },
    clearBought: async () => { if (await confirmSheet('Очистити список куплених?', 'Очистити')) { for (const i of db.all('shopping').filter(i => i.done)) await db.del('shopping', i.id); } },
  },
};

// Позначка «куплено» → ціна → автоматична витрата (Продукти або Дім)
function buySheet(list) {
  if (!list.length) return;
  const multi = list.length > 1;
  let amount = '', account = accounts().find(a => a.id === 'acc-card')?.id || accounts()[0]?.id;
  const sel = new Set(list.map(i => i.id));
  const draw = s => {
    s.innerHTML = `<h2>${multi ? 'Покупка одним чеком' : '✅ ' + esc(list[0].name)}</h2>
      ${multi ? `<div class="chips" style="flex-wrap:wrap">${list.map(i => `<button class="chip ${sel.has(i.id) ? 'on' : ''}" data-act="tog" data-id="${i.id}">${esc(i.name)}</button>`).join('')}</div>` : ''}
      <div class="sub" style="text-align:center">Скільки заплатив? Буде додано витрату автоматично</div>
      <div class="amount-display">${amount || '0'} ₴</div>
      <div class="chips">${accounts().map(a => `<button class="chip ${account === a.id ? 'on' : ''}" data-act="acc" data-v="${a.id}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>
      ${numpadHtml()}
      <div class="grid2"><button class="btn sec" data-act="noPrice">Без ціни</button><button class="btn" data-act="ok">Куплено</button></div>`;
  };
  const finish = async withPrice => {
    const items = list.filter(i => sel.has(i.id)); if (!items.length) return toast('Обери товари');
    const price = withPrice ? npValue(amount) : 0;
    if (withPrice && !price) return toast('Введи суму або натисни «Без ціни»');
    let opId = '';
    const cat = items.every(i => i.dept === 'Побутове') ? 'Дім' : 'Продукти';
    if (price) {
      const op = await db.put('ops', { type: 'expense', amount: C.round(price, 2), category: cat, account, date: C.today(), source: 'shopping',
        note: items.map(i => i.name).join(', ').slice(0, 120) });
      opId = op.id;
    }
    const now = new Date().toISOString();
    for (const i of items) await db.put('shopping', { ...i, done: true, boughtAt: now, price: items.length === 1 ? price : '', opId });
    closeSheet();
    toast(price ? `Куплено · витрата ${C.money(price)} у «${cat}»` : 'Куплено', async () => {
      if (opId) await db.del('ops', opId);
      for (const i of items) await db.put('shopping', { ...i, done: false, boughtAt: '', price: '', opId: '' });
    });
    if (price) budgetAlert(cat);
  };
  openSheet('', {
    init: draw,
    tog: (el, s) => { const id = el.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); el.classList.toggle('on'); },
    acc: (el, s) => { account = el.dataset.v; s.querySelectorAll('[data-act=acc]').forEach(b => b.classList.toggle('on', b === el)); },
    np: (el, s) => { amount = numpadPress(amount, el.dataset.k); s.querySelector('.amount-display').textContent = (amount || '0') + ' ₴'; },
    ok: () => finish(true),
    noPrice: () => finish(false),
  });
}

function editSheet(i) {
  openSheet(`<h2>Товар</h2>
    <label class="f"><span>Назва</span><input class="in" name="name" value="${esc(i.name)}"></label>
    <label class="f"><span>Кількість</span><input class="in" name="qty" value="${esc(i.qty || '')}" placeholder="напр. 2 шт, 1 кг"></label>
    <label class="f"><span>Відділ</span><select class="in" name="dept">${DEPTS.map(d => `<option ${d === i.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
    <button class="btn" data-act="save">Зберегти</button><button class="btn danger" data-act="del" style="margin-top:8px">Видалити</button>`, {
    save: async (el, s) => {
      const name = s.querySelector('[name=name]').value.trim(); if (!name) return;
      await db.put('shopping', { ...i, name, qty: s.querySelector('[name=qty]').value.trim(), dept: s.querySelector('[name=dept]').value }); closeSheet();
    },
    del: async () => { await db.del('shopping', i.id); closeSheet(); toast('Видалено', () => db.put('shopping', { ...i })); },
  });
}
