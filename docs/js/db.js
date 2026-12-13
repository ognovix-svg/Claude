// Локальне сховище: IndexedDB + кеш у пам'яті + черга синхронізації (outbox)
export const STORES = ['ops', 'accounts', 'budgets', 'recurring', 'goals', 'shopping', 'products',
  'templates', 'recipes', 'menu', 'foodlog', 'water', 'weight', 'measures', 'steps', 'workouts', 'kv'];

const DB_NAME = 'miy-den';
const DB_VER = 1;
let idb;
const cache = {};
const listeners = new Set();

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
export const nowIso = () => new Date().toISOString();

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export async function open() {
  idb = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  for (const s of STORES) {
    const rows = await req(idb.transaction(s).objectStore(s).getAll());
    cache[s] = new Map(rows.map(r => [r.id, r]));
  }
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let notifyTimer;
function notify(store) { clearTimeout(notifyTimer); notifyTimer = setTimeout(() => listeners.forEach(f => f(store)), 0); }

// ---- читання (тільки не видалені) ----
export function all(store) { return [...cache[store].values()].filter(r => !r.deleted); }
export function get(store, id) { const r = cache[store].get(id); return r && !r.deleted ? r : undefined; }
export function raw(store) { return [...cache[store].values()]; }

// ---- запис ----
async function writeLocal(store, rec) {
  cache[store].set(rec.id, rec);
  await req(idb.transaction(store, 'readwrite').objectStore(store).put(rec));
}

export async function put(store, rec, { sync = true, silent = false } = {}) {
  const r = { ...rec, id: rec.id || uid(), updatedAt: nowIso(), deleted: false };
  if (!r.createdAt) r.createdAt = r.updatedAt;
  await writeLocal(store, r);
  if (sync) await enqueue(store, r);
  if (!silent) notify(store);
  return r;
}

export async function del(store, id) {
  const cur = cache[store].get(id);
  if (!cur) return;
  const r = { ...cur, deleted: true, updatedAt: nowIso() };
  await writeLocal(store, r);
  await enqueue(store, r);
  notify(store);
}

// Застосування змін із сервера (last-write-wins)
export async function applyRemote(changes) {
  let n = 0;
  for (const { store, rec } of changes) {
    if (!cache[store] || !rec || !rec.id) continue;
    const cur = cache[store].get(rec.id);
    if (cur && cur.updatedAt >= rec.updatedAt) continue;
    await writeLocal(store, rec); n++;
  }
  if (n) notify('*');
  return n;
}

// ---- синхронізовані налаштування (kv) ----
export function kv(key, def) { const r = get('kv', key); return r ? r.value : def; }
export function setKv(key, value) { return put('kv', { id: key, value }); }

// ---- локальні мета-дані (не синхронізуються: PIN, токен, стан синхронізації) ----
export async function meta(key, def) { const v = await req(idb.transaction('meta').objectStore('meta').get(key)); return v === undefined ? def : v; }
export async function setMeta(key, value) { await req(idb.transaction('meta', 'readwrite').objectStore('meta').put(value, key)); }

// ---- outbox ----
async function enqueue(store, rec) { await req(idb.transaction('outbox', 'readwrite').objectStore('outbox').add({ store, rec })); }
export async function outbox() { return req(idb.transaction('outbox').objectStore('outbox').getAll()); }
export async function clearOutbox(seqs) {
  const tx = idb.transaction('outbox', 'readwrite'); const os = tx.objectStore('outbox');
  seqs.forEach(s => os.delete(s));
  await new Promise(r => { tx.oncomplete = r; });
}

// ---- експорт / імпорт ----
export function exportAll() { const out = { app: 'miy-den', exportedAt: nowIso(), data: {} }; for (const s of STORES) out.data[s] = raw(s); return out; }
export async function importAll(json) {
  const changes = [];
  for (const s of STORES) for (const rec of (json.data?.[s] || [])) changes.push({ store: s, rec });
  const n = await applyRemote(changes);
  for (const c of changes) await enqueue(c.store, c.rec);
  return n;
}
export async function wipe() {
  for (const s of [...STORES, 'outbox', 'meta']) await req(idb.transaction(s, 'readwrite').objectStore(s).clear());
  for (const s of STORES) cache[s] = new Map();
}
