// Синхронізація з Google Таблицею через Apps Script. Офлайн-черга в outbox.
import { outbox, clearOutbox, applyRemote, meta, setMeta } from './db.js';

let state = { status: 'off', msg: 'Не налаштовано', pending: 0, last: null };
const subs = new Set();
export const onStatus = fn => { subs.add(fn); fn(state); };
const set = s => { state = { ...state, ...s }; subs.forEach(f => f(state)); };
export const getStatus = () => state;

export async function config() { return { url: await meta('syncUrl', ''), token: await meta('syncToken', '') }; }
export async function saveConfig(url, token) { await setMeta('syncUrl', url.trim()); await setMeta('syncToken', token.trim()); await setMeta('lastPull', ''); }

async function call(url, payload) {
  const r = await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Помилка сервера');
  return j;
}

export async function ping() {
  const { url, token } = await config();
  if (!url || !token) throw new Error('Вкажи URL і токен');
  return call(url, { token, action: 'ping' });
}

let running = false;
export async function syncNow() {
  if (running) return;
  const { url, token } = await config();
  const queue = await outbox();
  set({ pending: queue.length });
  if (!url || !token) return set({ status: 'off', msg: 'Синхронізація не налаштована' });
  if (!navigator.onLine) return set({ status: 'pending', msg: `Офлайн. У черзі: ${queue.length}` });
  running = true;
  try {
    // 1) відправити чергу пакетами
    for (let i = 0; i < queue.length; i += 150) {
      const batch = queue.slice(i, i + 150);
      await call(url, { token, action: 'push', ops: batch.map(q => ({ store: q.store, rec: q.rec })) });
      await clearOutbox(batch.map(q => q.seq));
    }
    // 2) забрати зміни з інших пристроїв
    const since = await meta('lastPull', '');
    const res = await call(url, { token, action: 'pull', since });
    if (res.changes?.length) await applyRemote(res.changes);
    await setMeta('lastPull', res.serverTime);
    const left = (await outbox()).length;
    set({ status: left ? 'pending' : 'ok', msg: 'Синхронізовано', pending: left, last: new Date().toISOString() });
  } catch (e) {
    set({ status: 'err', msg: 'Помилка: ' + e.message, pending: (await outbox()).length });
  } finally { running = false; }
}

let timer;
export function startAutoSync() {
  syncNow();
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  clearInterval(timer); timer = setInterval(syncNow, 60000);
}
// Після локальних змін — відкладена синхронізація
let debounce;
export function scheduleSync() { clearTimeout(debounce); debounce = setTimeout(syncNow, 2500); outbox().then(q => set({ pending: q.length, status: state.status === 'off' ? 'off' : 'pending' })); }
