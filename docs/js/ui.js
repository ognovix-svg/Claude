// Спільні UI-помічники: екранування, toast, bottom sheet, numpad, кільця, SVG-графіки
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- toast з «Скасувати» ----------
let toastTimer;
export function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Скасувати</button>' : ''}`;
  t.classList.remove('hidden');
  if (undo) t.querySelector('button').onclick = () => { undo(); hideToast(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, undo ? 5000 : 2500);
}
const hideToast = () => $('#toast').classList.add('hidden');

// ---------- bottom sheet ----------
// handlers: { actionName(el, sheetEl, event) }. Кнопки всередині — data-act="actionName".
let sheetHandlers = {}, sheetOnClose = null;
export function openSheet(html, handlers = {}, { onClose } = {}) {
  const w = $('#sheet'), s = w.querySelector('.sheet');
  s.innerHTML = html; sheetHandlers = handlers; sheetOnClose = onClose || null;
  w.classList.remove('hidden'); s.scrollTop = 0;
  handlers.init?.(s);
  return s;
}
export function closeSheet() {
  $('#sheet').classList.add('hidden'); $('#sheet .sheet').innerHTML = '';
  const f = sheetOnClose; sheetOnClose = null; sheetHandlers = {}; f?.();
}
export const sheetOpen = () => !$('#sheet').classList.contains('hidden');
export function initSheet() {
  const w = $('#sheet');
  w.querySelector('.sheet-backdrop').addEventListener('click', closeSheet);
  const s = w.querySelector('.sheet');
  s.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || !s.contains(el)) return;
    const h = sheetHandlers[el.dataset.act];
    if (h) { e.preventDefault(); h(el, s, e); }
  });
  s.addEventListener('input', e => sheetHandlers.input?.(e.target, s, e));
  s.addEventListener('change', e => sheetHandlers.change?.(e.target, s, e));
}
export const formVal = (s, name) => { const el = s.querySelector(`[name="${name}"]`); return el ? el.value.trim() : ''; };
export const formNum = (s, name) => { const v = parseFloat(formVal(s, name).replace(',', '.')); return isFinite(v) ? v : null; };

export function confirmSheet(text, okText = 'Видалити') {
  return new Promise(res => {
    let done = false;
    openSheet(`<h2>${esc(text)}</h2><div class="grid2"><button class="btn sec" data-act="no">Ні</button><button class="btn danger" data-act="yes">${esc(okText)}</button></div>`,
      { yes: () => { done = true; closeSheet(); res(true); }, no: () => closeSheet() }, { onClose: () => { if (!done) res(false); } });
  });
}

// ---------- numpad ----------
export const numpadHtml = (id = 'np') => `<div class="numpad" data-np="${id}">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map(k => `<button type="button" data-act="np" data-k="${k}">${k}</button>`).join('')}</div>`;
// Повертає новий рядок суми після натискання клавіші
export function numpadPress(cur, k) {
  if (k === '⌫') return cur.slice(0, -1);
  if (k === ',') return cur.includes(',') ? cur : (cur || '0') + ',';
  if (cur.includes(',') && cur.split(',')[1].length >= 2) return cur;
  if (cur === '0') return k;
  if (cur.replace(',', '').length >= 9) return cur;
  return cur + k;
}
export const npValue = s => parseFloat((s || '0').replace(',', '.')) || 0;

// ---------- кільце прогресу ----------
export function ring(pct, { size = 120, stroke = 11, color = 'var(--accent)', inner = '', sub = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  const col = pct > 100 ? 'var(--red)' : color;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card2)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${sub ? '47%' : '53%'}" text-anchor="middle" dominant-baseline="middle" fill="var(--text)" font-size="${size / 5.2}" font-weight="800">${esc(inner)}</text>
    ${sub ? `<text x="50%" y="66%" text-anchor="middle" fill="var(--muted)" font-size="${size / 10}">${esc(sub)}</text>` : ''}
  </svg>`;
}
export const bar = (pct, level = '') => `<div class="bar ${level}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;

// ---------- лінійний графік ----------
// series: [{points:[{x:number, y:number}], color, width, dash}] ; labels: [{x, text}]
export function lineChart(series, { h = 160, w = 340, labels = [], yFmt = v => v, goal = null } = {}) {
  const pts = series.flatMap(s => s.points);
  if (pts.length < 2) return '<div class="empty">Мало даних для графіка</div>';
  let ys = pts.map(p => p.y); if (goal != null) ys.push(goal);
  const xs = pts.map(p => p.x);
  let minY = Math.min(...ys), maxY = Math.max(...ys);
  if (maxY - minY < 1) { minY -= 0.5; maxY += 0.5; }
  const pad = (maxY - minY) * 0.12; minY -= pad; maxY += pad;
  const minX = Math.min(...xs), maxX = Math.max(...xs) || 1;
  const L = 34, R = 8, T = 8, B = 20;
  const sx = x => L + (maxX === minX ? 0 : (x - minX) / (maxX - minX)) * (w - L - R);
  const sy = y => T + (1 - (y - minY) / (maxY - minY)) * (h - T - B);
  const grid = [0, 0.5, 1].map(k => { const v = minY + (maxY - minY) * k; return `<line x1="${L}" x2="${w - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line)"/><text x="${L - 4}" y="${sy(v) + 4}" text-anchor="end" fill="var(--dim)" font-size="10">${esc(yFmt(v))}</text>`; }).join('');
  const goalLine = goal != null ? `<line x1="${L}" x2="${w - R}" y1="${sy(goal)}" y2="${sy(goal)}" stroke="var(--green)" stroke-dasharray="4 4"/>` : '';
  const lines = series.map(s => {
    if (!s.points.length) return '';
    const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
    const dots = s.dots ? s.points.map(p => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="2.6" fill="${s.color}"/>`).join('') : '';
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.5}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>${dots}`;
  }).join('');
  const lab = labels.map(l => `<text x="${sx(l.x)}" y="${h - 4}" text-anchor="middle" fill="var(--dim)" font-size="10">${esc(l.text)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}">${grid}${goalLine}${lines}${lab}</svg>`;
}

// ---------- стовпчики ----------
// items: [{label, value, color?}]
export function barChart(items, { h = 140, w = 340, fmt = v => v } = {}) {
  if (!items.length) return '<div class="empty">Немає даних</div>';
  const max = Math.max(...items.map(i => i.value), 1), B = 18, T = 14, bw = (w - 8) / items.length;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}">${items.map((it, i) => {
    const bh = (h - B - T) * it.value / max, x = 4 + i * bw + bw * 0.18, y = h - B - bh;
    return `<rect x="${x}" y="${y}" width="${bw * 0.64}" height="${Math.max(bh, it.value ? 2 : 0)}" rx="4" fill="${it.color || 'var(--accent)'}"/>
      ${it.value ? `<text x="${x + bw * 0.32}" y="${y - 3}" text-anchor="middle" fill="var(--muted)" font-size="9">${esc(fmt(it.value))}</text>` : ''}
      <text x="${x + bw * 0.32}" y="${h - 5}" text-anchor="middle" fill="var(--dim)" font-size="10">${esc(it.label)}</text>`;
  }).join('')}</svg>`;
}

// ---------- кругова (донат) за категоріями ----------
export const PALETTE = ['#7c5cff', '#34d399', '#fbbf24', '#60a5fa', '#f87171', '#fb923c', '#a48bff', '#2dd4bf', '#f472b6', '#94a3b8'];
export function donut(entries, { size = 140, stroke = 22 } = {}) {
  const total = entries.reduce((s, e) => s + e[1], 0);
  if (!total) return '';
  const r = (size - stroke) / 2, c = 2 * Math.PI * r; let off = 0;
  const segs = entries.map((e, i) => {
    const len = c * e[1] / total;
    const s = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="${stroke}" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    off += len; return s;
  }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${segs}</svg>`;
}

// ---------- звук і вібрація для тренувань ----------
let actx;
export function beep(freq = 880, ms = 160, vol = 0.25) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = freq; o.type = 'sine'; g.gain.value = vol;
    o.connect(g); g.connect(actx.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + ms / 1000); o.stop(actx.currentTime + ms / 1000 + 0.02);
  } catch { /* без звуку */ }
}
export const unlockAudio = () => beep(440, 30, 0.001);
export const vibrate = p => { try { navigator.vibrate?.(p); } catch { } };
