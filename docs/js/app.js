// Головний модуль: роутер, таб-бар, блокування, перерендер при змінах даних
import * as db from './db.js';
import { toast, initSheet, closeSheet, sheetOpen, $, $$ } from './ui.js';
import * as auth from './auth.js';
import { startAutoSync, scheduleSync, onStatus } from './sync.js';
import today from './views/today.js';
import finance from './views/finance.js';
import shopping from './views/shopping.js';
import food from './views/food.js';
import workouts from './views/workouts.js';
import settings from './views/settings.js';

const VIEWS = { today, finance, shopping, workouts, food, settings };
let current = 'today';

// ---------- рендер ----------
let pendingRender = false;
export function render(force = false) {
  const view = VIEWS[current];
  const root = $('#view');
  // не перебиваємо введення тексту фоновою синхронізацією
  const ae = document.activeElement;
  if (!force && ae && root.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) { pendingRender = true; return; }
  pendingRender = false;
  const y = window.scrollY;
  $('#title').textContent = view.title;
  root.innerHTML = view.render();
  view.mount?.(root);
  $$('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.nav === current));
  window.scrollTo(0, y);
}
export function go(name, keepScroll = false) {
  if (!VIEWS[name]) name = 'today';
  if (location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
  const changed = current !== name;
  current = name;
  render();
  if (changed && !keepScroll) window.scrollTo(0, 0);
}

// ---------- делегування подій ----------
function wire() {
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-nav]');
    const act = e.target.closest('[data-action]');
    if (act && nav && nav.contains(act)) return;
    if (nav) { closeSheet(); go(nav.dataset.nav); return; }
  });
  const root = $('#view');
  root.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el || !root.contains(el)) return;
    const fn = VIEWS[current].actions?.[el.dataset.action];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  root.addEventListener('change', e => { const fn = VIEWS[current].actions?.[e.target.dataset.change]; if (fn) fn(e.target, e); });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const fn = VIEWS[current].actions?.[e.target.dataset.enter];
    if (fn) { e.preventDefault(); fn(e.target, e); }
  });
  root.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) render(); }, 50));
  window.addEventListener('hashchange', () => go(location.hash.replace('#/', '')));
  window.addEventListener('app:render', () => render(true));
}

// ---------- блокування PIN / Face ID ----------
let locked = false, pinBuf = '';
async function showLock() {
  if (!(await auth.hasPin())) return;
  locked = true; pinBuf = '';
  const face = await auth.faceIdEnabled();
  const el = $('#lock');
  el.innerHTML = `<div style="font-size:2.4rem">🔒</div><h2>Мій день</h2><div class="muted">Введи PIN-код</div>
    <div class="dots">${'<i></i>'.repeat(4)}</div>
    <div class="numpad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', face ? '🙂' : '', '0', '⌫'].map(k => `<button ${k ? '' : 'style="visibility:hidden"'} data-k="${k}">${k === '🙂' ? '<span style="font-size:1.1rem">Face ID</span>' : k}</button>`).join('')}</div>`;
  el.classList.remove('hidden');
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => lockKey(b.dataset.k));
  if (face) setTimeout(tryFace, 300);
}
async function tryFace() { if (locked && await auth.faceIdUnlock()) unlock(); }
async function lockKey(k) {
  if (k === '🙂') return tryFace();
  pinBuf = k === '⌫' ? pinBuf.slice(0, -1) : (pinBuf + k).slice(0, 4);
  $$('#lock .dots i').forEach((d, i) => d.classList.toggle('on', i < pinBuf.length));
  if (pinBuf.length === 4) {
    if (await auth.checkPin(pinBuf)) unlock();
    else { const d = $('#lock .dots'); d.classList.add('shake'); navigator.vibrate?.(200); setTimeout(() => { d.classList.remove('shake'); pinBuf = ''; $$('#lock .dots i').forEach(x => x.classList.remove('on')); }, 400); }
  }
}
function unlock() { locked = false; $('#lock').classList.add('hidden'); $('#lock').innerHTML = ''; }
export const lockNow = showLock;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000 && !locked) showLock();
});

// ---------- стартові дані ----------
async function seed() {
  if (!db.get('accounts', 'acc-cash') && !db.raw('accounts').length) {
    await db.put('accounts', { id: 'acc-cash', name: 'Готівка', icon: '💵', start: 0, order: 1 }, { silent: true });
    await db.put('accounts', { id: 'acc-card', name: 'Картка', icon: '💳', start: 0, order: 2 }, { silent: true });
  }
}

async function main() {
  await db.open();
  initSheet(); wire();
  await showLock();
  await seed();
  db.onChange(() => { render(); scheduleSync(); });
  onStatus(s => { const d = $('#syncDot'); d.className = 'sync-dot ' + (s.status === 'off' ? '' : s.status); d.title = s.msg; if (current === 'settings' && !sheetOpen()) render(); });
  go(location.hash.replace('#/', '') || 'today');
  startAutoSync();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Доступне оновлення — перезапусти застосунок'); });
      });
    }).catch(() => { });
  }
  // оновлювати «Сьогодні» опівночі та раз на хвилину (підказки залежать від часу)
  setInterval(() => { if (!sheetOpen() && current === 'today') render(); }, 60000);
}
main().catch(e => { document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f87171;padding:16px;white-space:pre-wrap">Помилка запуску: ${e.message}</pre>`); console.error(e); });
