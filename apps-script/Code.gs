/**
 * «Мій день» — бекенд синхронізації на Google Apps Script.
 * Покрокова інструкція — у SETUP.md.
 *
 * Протокол (POST, тіло — JSON як text/plain):
 *   {token, action:'ping'}
 *   {token, action:'push', ops:[{store, rec}]}       → upsert за id (last-write-wins за updatedAt)
 *   {token, action:'pull', since:'ISO'}              → {changes:[{store, rec}], serverTime}
 *   {token, action:'steps', date:'YYYY-MM-DD', steps} → кроки з Apple Shortcuts
 * GET ?token=…&action=pull&since=… — те саме, що pull.
 */

// ---------- аркуші ----------
const SHEETS = {
  ops:      { name: 'Операції',   cols: ['Дата', 'Тип', 'Сума', 'Категорія', 'Рахунок', 'На рахунок', 'Нотатка'] },
  shopping: { name: 'Покупки',    cols: ['Назва', 'Відділ', 'Кількість', 'Куплено', 'Дата покупки', 'Ціна'] },
  workouts: { name: 'Тренування', cols: ['Дата', 'Програма', 'Статус', 'Хвилин', 'Ккал'] },
  foodlog:  { name: 'Харчування', cols: ['Дата', 'Прийом', 'Продукт', 'Грам', 'Ккал', 'Білки', 'Жири', 'Вуглеводи'] },
  weight:   { name: 'Вага',       cols: ['Дата', 'Кг'] },
  measures: { name: 'Заміри',     cols: ['Дата', 'Талія', 'Груди', 'Стегна', 'Рука', 'Шия'] },
  water:    { name: 'Вода',       cols: ['Дата', 'Мл'] },
  steps:    { name: 'Кроки',      cols: ['Дата', 'Кроки'] },
};
const META_COLS = ['id', 'updatedAt', 'syncedAt', 'json'];
const DATA_SHEET = '_Дані';       // решта сутностей: рахунки, бюджети, продукти, шаблони, налаштування…
const DATA_COLS = ['id', 'тип', 'updatedAt', 'syncedAt', 'json'];
const TOMB_SHEET = '_Видалене';   // «надгробки» видалених записів, щоб видалення синхронізувалось
const TOMB_COLS = ['id', 'тип', 'updatedAt', 'syncedAt', 'json'];
const REPORT_SHEET = 'Звіт';
const BACKUP_FOLDER = 'Мій день — бекапи';
const BACKUP_KEEP = 30;

const TYPE_UA = { expense: 'Витрата', income: 'Дохід', transfer: 'Переказ' };
const MEAL_UA = { breakfast: 'Сніданок', lunch: 'Обід', dinner: 'Вечеря', snack: 'Перекус' };
const STATUS_UA = { done: 'Виконано', skipped: 'Пропущено' };

// ---------- вхідні точки ----------
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out({ ok: false, error: 'Некоректний JSON' }); }
  return handle(body);
}
function doGet(e) { return handle(e.parameter || {}); }

function handle(p) {
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || p.token !== token) return out({ ok: false, error: 'Невірний токен' });
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    switch (p.action) {
      case 'ping': return out({ ok: true, serverTime: new Date().toISOString() });
      case 'push': return out({ ok: true, applied: push(p.ops || []) });
      case 'pull': return out({ ok: true, ...pull(p.since || '') });
      case 'steps': return out({ ok: true, applied: pushSteps(p.date, p.steps) });
      default: return out({ ok: false, error: 'Невідома дія' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  } finally { lock.releaseLock(); }
}
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// ---------- запис ----------
function push(ops) {
  const ss = SpreadsheetApp.getActive();
  const now = new Date().toISOString();
  const ctx = { ss, now, tables: {}, accounts: null };
  let n = 0;
  for (const op of ops) {
    if (!op || !op.store || !op.rec || !op.rec.id) continue;
    if (upsert(ctx, op.store, op.rec)) n++;
  }
  for (const k in ctx.tables) flush(ctx.tables[k]);
  return n;
}

function pushSteps(date, steps) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('Невірна дата');
  const v = Math.round(Number(steps) || 0);
  const now = new Date().toISOString();
  return push([{ store: 'steps', rec: { id: date, date: date, steps: v, updatedAt: now, createdAt: now, deleted: false, source: 'shortcuts' } }]);
}

// Таблиця в пам'яті: читаємо аркуш один раз, змінюємо, записуємо одним викликом
function table(ctx, sheetName, headers) {
  if (ctx.tables[sheetName]) return ctx.tables[sheetName];
  const sh = ensureSheet(ctx.ss, sheetName, headers);
  const last = sh.getLastRow();
  const values = last > 1 ? sh.getRange(2, 1, last - 1, headers.length).getValues() : [];
  const idCol = headers.indexOf('id');
  const index = {};
  values.forEach((r, i) => { if (r[idCol]) index[r[idCol]] = i; });
  return (ctx.tables[sheetName] = { sh, headers, values, index, idCol, dirty: false, removed: new Set() });
}
function flush(t) {
  if (!t.dirty) return;
  const rows = t.values.filter((r, i) => !t.removed.has(i));
  const sh = t.sh, w = t.headers.length;
  const last = sh.getLastRow();
  const need = rows.length + 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need + 500); // нові рядки успадковують формат
  if (last > 1) sh.getRange(2, 1, last - 1, w).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, w).setValues(rows);
}

function existingUpdatedAt(t, id) {
  const i = t.index[id];
  if (i === undefined || t.removed.has(i)) return null;
  return String(t.values[i][t.headers.indexOf('updatedAt')] || '');
}
function setRow(t, id, row) {
  const i = t.index[id];
  if (i !== undefined && !t.removed.has(i)) t.values[i] = row;
  else { t.index[id] = t.values.length; t.values.push(row); }
  t.dirty = true;
}
function removeRow(t, id) { const i = t.index[id]; if (i !== undefined) { t.removed.add(i); delete t.index[id]; t.dirty = true; } }

function upsert(ctx, store, rec) {
  const map = SHEETS[store];
  const main = map ? table(ctx, map.name, map.cols.concat(META_COLS)) : table(ctx, DATA_SHEET, DATA_COLS);
  const tomb = table(ctx, TOMB_SHEET, TOMB_COLS);
  const cur = existingUpdatedAt(main, rec.id) || existingUpdatedAt(tomb, rec.id);
  if (cur && cur >= rec.updatedAt) return false; // на сервері новіше
  const json = JSON.stringify(rec);
  if (rec.deleted) {
    removeRow(main, rec.id);
    setRow(tomb, rec.id, [rec.id, store, rec.updatedAt, ctx.now, json]);
  } else {
    removeRow(tomb, rec.id);
    const readable = map ? toRow(ctx, store, rec) : [rec.id, store];
    setRow(main, rec.id, map ? readable.concat([rec.id, rec.updatedAt, ctx.now, json]) : [rec.id, store, rec.updatedAt, ctx.now, json]);
  }
  return true;
}

function d(s) { if (!s) return ''; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : ''; }
function accName(ctx, id) {
  if (!id) return '';
  if (!ctx.accounts) {
    ctx.accounts = {};
    const t = table(ctx, DATA_SHEET, DATA_COLS);
    t.values.forEach(r => { if (r[1] === 'accounts') { try { const a = JSON.parse(r[4]); ctx.accounts[a.id] = a.name; } catch (e) { } } });
  }
  return ctx.accounts[id] || id;
}
function toRow(ctx, store, r) {
  switch (store) {
    case 'ops': return [d(r.date), TYPE_UA[r.type] || r.type, Number(r.amount) || 0, r.category || '', accName(ctx, r.account), accName(ctx, r.toAccount), r.note || ''];
    case 'shopping': return [r.name || '', r.dept || '', r.qty || '', r.done ? 'так' : 'ні', d(r.boughtAt), r.price || ''];
    case 'workouts': return [d(r.date), r.key || '', STATUS_UA[r.status] || r.status, r.durationMin || 0, r.kcal || 0];
    case 'foodlog': return [d(r.date), MEAL_UA[r.meal] || r.meal, r.name || '', r.grams || 0, r.kcal || 0, r.p || 0, r.f || 0, r.c || 0];
    case 'weight': return [d(r.date), r.kg || ''];
    case 'measures': return [d(r.date), r.waist || '', r.chest || '', r.hips || '', r.arm || '', r.neck || ''];
    case 'water': return [d(r.date), r.ml || 0];
    case 'steps': return [d(r.date), r.steps || 0];
  }
  return [];
}

// ---------- читання змін ----------
function pull(since) {
  const ss = SpreadsheetApp.getActive();
  // запас 2 с: запис, зроблений у ту ж мить, не загубиться (повтори відсіює last-write-wins)
  const serverTime = new Date(Date.now() - 2000).toISOString();
  const changes = [];
  const scan = (sheetName, width, syncCol, jsonCol, storeOf) => {
    const sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().forEach(r => {
      if (!r[jsonCol] || (since && String(r[syncCol]) <= since)) return;
      try { changes.push({ store: storeOf(r), rec: JSON.parse(r[jsonCol]) }); } catch (e) { }
    });
  };
  for (const store in SHEETS) {
    const w = SHEETS[store].cols.length + META_COLS.length, base = SHEETS[store].cols.length;
    scan(SHEETS[store].name, w, base + 2, base + 3, () => store);
  }
  scan(DATA_SHEET, DATA_COLS.length, 3, 4, r => r[1]);
  scan(TOMB_SHEET, TOMB_COLS.length, 3, 4, r => r[1]);
  return { changes, serverTime };
}

// ---------- налаштування таблиці ----------
function ensureSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#ede9fe');
    sh.setFrozenRows(1);
    // службові стовпці — простий текст, щоб Таблиця не перетворювала id «2026-01-05» чи ISO-час на дати
    headers.forEach((h, i) => { if (['id', 'тип', 'updatedAt', 'syncedAt', 'json'].indexOf(h) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return sh;
}

/** Запусти один раз: створює аркуші, токен, «Звіт» і щоденний бекап. Токен буде в журналі виконання. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  for (const k in SHEETS) {
    const s = SHEETS[k], sh = ensureSheet(ss, s.name, s.cols.concat(META_COLS));
    const n = s.cols.length;
    sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setNumberFormat('dd.mm.yyyy');
    if (k === 'shopping') sh.getRange(2, 5, sh.getMaxRows() - 1, 1).setNumberFormat('dd.mm.yyyy');
    sh.hideColumns(n + 1, META_COLS.length); // службові стовпці
  }
  ['Операції'].forEach(name => ss.getSheetByName(name).getRange('C2:C').setNumberFormat('#,##0.00 ₴'));
  const data = ensureSheet(ss, DATA_SHEET, DATA_COLS), tomb = ensureSheet(ss, TOMB_SHEET, TOMB_COLS);
  data.hideSheet(); tomb.hideSheet();
  buildReport(ss);
  const first = ss.getSheetByName('Аркуш1') || ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);

  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('TOKEN');
  if (!token) { token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); props.setProperty('TOKEN', token); }

  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailyBackup').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(3).create();

  Logger.log('✅ Готово. Твій секретний токен (встав у застосунку → Налаштування):\n' + token);
}

/** Показати токен ще раз */
function showToken() { Logger.log(PropertiesService.getScriptProperties().getProperty('TOKEN')); }
/** Згенерувати новий токен (старий перестане працювати) */
function resetToken() { PropertiesService.getScriptProperties().deleteProperty('TOKEN'); setup(); }

function buildReport(ss) {
  let sh = ss.getSheetByName(REPORT_SHEET);
  if (!sh) sh = ss.insertSheet(REPORT_SHEET, 0); else sh.clear();
  const O = "'Операції'!", F = "'Харчування'!", T = "'Тренування'!", W = "'Вага'!", S = "'Кроки'!";
  const rows = [
    ['Звіт «Мій день»', '', '', '', '', '', '', ''],
    ['Оновлюється автоматично', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['Період', 'З', 'По', 'Витрати', 'Доходи', 'Різниця', 'Ккал/день', 'Тренувань'],
    ['Цей тиждень', '=TODAY()-WEEKDAY(TODAY(),2)+1', '=B5+6'],
    ['Минулий тиждень', '=B5-7', '=B6+6'],
    ['Цей місяць', '=EOMONTH(TODAY(),-1)+1', '=EOMONTH(TODAY(),0)'],
    ['Минулий місяць', '=EOMONTH(TODAY(),-2)+1', '=EOMONTH(TODAY(),-1)'],
  ];
  sh.getRange(1, 1, rows.length, 8).setValues(rows.map(r => r.concat(Array(8 - r.length).fill(''))));
  for (let r = 5; r <= 8; r++) {
    const rng = (col) => `${col},">="&$B${r},${col},"<="&$C${r}`;
    sh.getRange(r, 4).setFormula(`=SUMIFS(${O}C:C,${O}B:B,"Витрата",${rng(O + 'A:A')})`);
    sh.getRange(r, 5).setFormula(`=SUMIFS(${O}C:C,${O}B:B,"Дохід",${rng(O + 'A:A')})`);
    sh.getRange(r, 6).setFormula(`=E${r}-D${r}`);
    sh.getRange(r, 7).setFormula(`=IFERROR(ROUND(SUMIFS(${F}E:E,${rng(F + 'A:A')})/COUNTUNIQUE(FILTER(${F}A2:A,${F}A2:A>=$B${r},${F}A2:A<=$C${r}))),0)`);
    sh.getRange(r, 8).setFormula(`=COUNTIFS(${T}C:C,"Виконано",${rng(T + 'A:A')})`);
  }
  sh.getRange('B5:C8').setNumberFormat('dd.mm.yyyy');
  sh.getRange('D5:F8').setNumberFormat('#,##0 ₴');

  sh.getRange('A10').setValue('Порівняння витрат з минулим місяцем (за ту ж кількість днів)');
  sh.getRange('A11').setFormula(`=IFERROR(TEXT(D7/SUMIFS(${O}C:C,${O}B:B,"Витрата",${O}A:A,">="&B8,${O}A:A,"<="&MIN(C8,B8+DAY(TODAY())-1))-1,"+0%;-0%"),"—")`);
  sh.getRange('A12').setValue('Середня витрата на день цього місяця');
  sh.getRange('B12').setFormula('=ROUND(D7/DAY(TODAY()))').setNumberFormat('#,##0 ₴');

  sh.getRange('A14').setValue('Вага: остання / мінімальна / темп за 28 днів, кг/тиждень');
  sh.getRange('A15').setFormula(`=IFERROR(INDEX(SORT(FILTER(${W}A2:B,${W}A2:A<>""),1,FALSE),1,2),"")`);
  sh.getRange('B15').setFormula(`=IFERROR(MIN(FILTER(${W}B2:B,${W}B2:B<>"")),"")`);
  sh.getRange('C15').setFormula(`=IFERROR(ROUND(SLOPE(FILTER(${W}B2:B,${W}A2:A>=TODAY()-28,${W}A2:A<>""),FILTER(${W}A2:A,${W}A2:A>=TODAY()-28,${W}A2:A<>""))*7,2),"")`);
  sh.getRange('A16').setValue('Кроки за 7 днів (середнє)');
  sh.getRange('B16').setFormula(`=IFERROR(ROUND(AVERAGEIFS(${S}B:B,${S}A:A,">="&TODAY()-6)),"")`);

  sh.getRange('A18').setValue('Витрати цього місяця за категоріями');
  sh.getRange('A19').setFormula(`=IFERROR(QUERY(${O}A2:D,"select D, sum(C) where B = 'Витрата' and A >= date '"&TEXT(B7,"yyyy-mm-dd")&"' and A <= date '"&TEXT(C7,"yyyy-mm-dd")&"' group by D order by sum(C) desc label D 'Категорія', sum(C) 'Сума'",0),"Немає витрат")`);

  sh.getRange('E18').setValue('Витрати за останні 6 місяців');
  sh.getRange('E19:F19').setValues([['Місяць', 'Витрати']]);
  for (let i = 0; i < 6; i++) {
    const r = 20 + i, k = 5 - i;
    sh.getRange(r, 5).setFormula(`=EOMONTH(TODAY(),${-k - 1})+1`).setNumberFormat('mmmm yyyy');
    sh.getRange(r, 6).setFormula(`=SUMIFS(${O}C:C,${O}B:B,"Витрата",${O}A:A,">="&E${r},${O}A:A,"<="&EOMONTH(E${r},0))`).setNumberFormat('#,##0 ₴');
  }
  sh.getRange('A1').setFontSize(16).setFontWeight('bold');
  sh.getRange('A4:H4').setFontWeight('bold').setBackground('#ede9fe');
  ['A10', 'A12', 'A14', 'A16', 'A18', 'E18'].forEach(a => sh.getRange(a).setFontWeight('bold'));
  sh.setColumnWidth(1, 200);
}

// ---------- щоденний бекап на Google Диск ----------
function dailyBackup() {
  const ss = SpreadsheetApp.getActive();
  const data = {};
  const add = (store, json) => { try { (data[store] = data[store] || []).push(JSON.parse(json)); } catch (e) { } };
  for (const store in SHEETS) {
    const sh = ss.getSheetByName(SHEETS[store].name); if (!sh || sh.getLastRow() < 2) continue;
    const w = SHEETS[store].cols.length + META_COLS.length;
    sh.getRange(2, w, sh.getLastRow() - 1, 1).getValues().forEach(r => r[0] && add(store, r[0]));
  }
  const dsh = ss.getSheetByName(DATA_SHEET);
  if (dsh && dsh.getLastRow() > 1) dsh.getRange(2, 1, dsh.getLastRow() - 1, DATA_COLS.length).getValues().forEach(r => r[4] && add(r[1], r[4]));
  const json = JSON.stringify({ app: 'miy-den', exportedAt: new Date().toISOString(), data });
  const it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
  const name = 'miy-den-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') + '.json';
  folder.createFile(name, json, 'application/json');
  // залишаємо останні BACKUP_KEEP файлів
  const files = []; const fi = folder.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(BACKUP_KEEP).forEach(f => f.setTrashed(true));
}
