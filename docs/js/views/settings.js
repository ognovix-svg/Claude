// Налаштування: синхронізація, безпека, профіль, дані
import * as db from '../db.js';
import * as C from '../calc.js';
import * as auth from '../auth.js';
import { config, saveConfig, syncNow, ping, getStatus } from '../sync.js';
import { esc, toast, openSheet, closeSheet, formVal, numpadHtml, confirmSheet } from '../ui.js';
import { profileSheet, productSheet } from './food.js';

const rerender = () => window.dispatchEvent(new Event('app:render'));
let cfg = { url: '', token: '' }, sec = { pin: false, face: false, faceOk: false }, pending = 0;
async function refresh() {
  cfg = await config();
  sec = { pin: await auth.hasPin(), face: await auth.faceIdEnabled(), faceOk: await auth.faceIdSupported() };
  pending = (await db.outbox()).length;
}

export default {
  title: 'Налаштування',
  render() {
    const st = getStatus();
    if (!this._loaded) { this._loaded = true; refresh().then(rerender); }
    return `<div class="card"><h2>☁️ Синхронізація з Google Таблицею</h2>
        <div class="row" style="gap:8px"><span class="sync-dot ${st.status === 'off' ? '' : st.status}"></span><span>${esc(st.msg)}</span></div>
        <div class="sub" style="margin:4px 0 10px">${st.last ? 'Остання синхронізація: ' + new Date(st.last).toLocaleString('uk-UA') + ' · ' : ''}У черзі: ${pending}</div>
        <label class="f"><span>URL веб-застосунку Apps Script</span><input class="in" name="url" value="${esc(cfg.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" autocapitalize="off"></label>
        <label class="f"><span>Секретний токен</span><input class="in" name="token" type="password" value="${esc(cfg.token)}" placeholder="з журналу функції setup()" autocomplete="off" autocapitalize="off"></label>
        <div class="grid2"><button class="btn" data-action="saveSync">Зберегти й перевірити</button><button class="btn sec" data-action="syncNow">Синхронізувати</button></div>
        <div class="sub" style="margin-top:8px">URL і токен зберігаються лише на цьому пристрої. Покрокова інструкція — у файлі SETUP.md репозиторію.</div></div>
      <div class="card"><h2>🔒 Безпека</h2>
        <ul class="list"><li class="item"><div class="main"><div class="t">PIN-код</div><div class="s">${sec.pin ? 'Увімкнено · автоблокування через 5 хв у фоні' : 'Вимкнено'}</div></div>
          <button class="btn sm ${sec.pin ? 'sec' : ''}" data-action="pin">${sec.pin ? 'Змінити' : 'Увімкнути'}</button></li>
        ${sec.pin ? `<li class="item"><div class="main"><div class="t">Face ID</div><div class="s">${sec.faceOk ? (sec.face ? 'Увімкнено' : 'Розблокування обличчям замість PIN') : 'Недоступно в цьому браузері — працює PIN'}</div></div>
          ${sec.faceOk ? `<button class="btn sm ${sec.face ? 'sec' : ''}" data-action="face">${sec.face ? 'Вимкнути' : 'Увімкнути'}</button>` : ''}</li>
          <li class="item"><div class="main"><div class="t">Вимкнути PIN</div></div><button class="btn sm danger" data-action="removePin">Вимкнути</button></li>` : ''}</ul></div>
      <div class="card"><h2>👤 Профіль і довідники</h2>
        <button class="btn sec" data-action="profile">Профіль харчування</button>
        <button class="btn sec" data-action="product" style="margin-top:8px">＋ Свій продукт у довідник</button>
        ${db.all('products').length ? `<div class="sub" style="margin-top:10px">Мої продукти</div><ul class="list">${db.all('products').map(p => `<li class="item" data-action="editProduct" data-id="${p.id}"><div class="main"><div class="t">${esc(p.name)}</div><div class="s">${p.kcal} ккал · Б ${p.p} · Ж ${p.f} · В ${p.c}</div></div></li>`).join('')}</ul>` : ''}
        ${db.all('templates').length ? `<div class="sub" style="margin-top:10px">Шаблони їжі (натисни, щоб видалити)</div><div class="chips" style="flex-wrap:wrap">${db.all('templates').map(t => `<button class="chip" data-action="delTpl" data-id="${t.id}">✕ ${esc(t.name)}</button>`).join('')}</div>` : ''}</div>
      <div class="card"><h2>💾 Дані</h2>
        <div class="sub" style="margin-bottom:10px">Записів: ${db.STORES.reduce((s, x) => s + db.all(x).length, 0)}. Щоденний бекап також робить Google Таблиця.</div>
        <div class="grid2"><button class="btn sec" data-action="export">⬇️ Експорт JSON</button><button class="btn sec" data-action="import">⬆️ Імпорт</button></div>
        <input type="file" id="importFile" accept="application/json,.json" class="hidden" data-change="importFile">
        <button class="btn danger" data-action="wipe" style="margin-top:8px">Стерти дані на цьому пристрої</button></div>
      <div class="card"><h2>📲 Встановлення на iPhone</h2><div class="sub">Safari → кнопка «Поділитися» → «На екран Додому». Застосунок працює офлайн, зміни відправляться в таблицю, коли з'явиться інтернет.</div></div>
      <div class="empty" style="font-size:.8rem">Мій день · v1.0</div>`;
  },
  mount() { },
  actions: {
    saveSync: async () => {
      const url = document.querySelector('[name=url]').value.trim(), token = document.querySelector('[name=token]').value.trim();
      document.activeElement?.blur();
      if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return toast('URL має починатися з https://script.google.com/');
      await saveConfig(url, token); cfg = { url, token };
      if (!url) { toast('Синхронізацію вимкнено'); return rerender(); }
      try { await ping(); toast('✅ З\'єднання є! Синхронізую…'); await syncNow(); } catch (e) { toast('Помилка: ' + e.message); }
      await refresh(); rerender();
    },
    syncNow: async () => { await syncNow(); await refresh(); rerender(); toast(getStatus().msg); },
    pin: () => pinSheet(),
    removePin: async () => { if (await confirmSheet('Вимкнути PIN-код?', 'Вимкнути')) { await auth.removePin(); await refresh(); rerender(); toast('PIN вимкнено'); } },
    face: async () => {
      try { if (sec.face) await auth.disableFaceId(); else { await auth.enableFaceId(); toast('Face ID увімкнено'); } } catch (e) { toast('Не вдалося: ' + (e.message || e.name)); }
      await refresh(); rerender();
    },
    profile: () => profileSheet(),
    product: () => productSheet({}),
    editProduct: el => productSheet(db.get('products', el.dataset.id)),
    delTpl: async el => { const t = db.get('templates', el.dataset.id); if (await confirmSheet(`Видалити шаблон «${t.name}»?`)) await db.del('templates', t.id); },
    export: () => {
      const blob = new Blob([JSON.stringify(db.exportAll(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `miy-den-${C.today()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    import: () => document.getElementById('importFile').click(),
    importFile: async el => {
      const f = el.files[0]; if (!f) return;
      try { const n = await db.importAll(JSON.parse(await f.text())); toast(`Імпортовано записів: ${n}`); } catch (e) { toast('Не вдалося прочитати файл'); }
      el.value = '';
    },
    wipe: async () => {
      if (!(await confirmSheet('Стерти всі дані на цьому пристрої? Дані в Google Таблиці залишаться.', 'Стерти'))) return;
      await db.wipe(); location.reload();
    },
  },
};

function pinSheet() {
  let first = '', buf = '';
  const draw = s => {
    s.innerHTML = `<h2 style="text-align:center">${first ? 'Повтори PIN' : 'Новий PIN (4 цифри)'}</h2>
      <div class="dots" style="justify-content:center;margin:12px 0">${[0, 1, 2, 3].map(i => `<i class="${i < buf.length ? 'on' : ''}"></i>`).join('')}</div>${numpadHtml()}`;
    s.querySelector('[data-k=","]').style.visibility = 'hidden';
  };
  openSheet('', {
    init: draw,
    np: async (el, s) => {
      const k = el.dataset.k; if (k === ',') return;
      buf = k === '⌫' ? buf.slice(0, -1) : (buf + k).slice(0, 4); draw(s);
      if (buf.length < 4) return;
      if (!first) { first = buf; buf = ''; setTimeout(() => draw(s), 150); return; }
      if (first !== buf) { toast('PIN не збігається'); first = ''; buf = ''; return draw(s); }
      await auth.setPin(buf); closeSheet(); toast('PIN встановлено'); await refresh(); rerender();
    },
  });
}
