// План этажа: метры, x — восток, z — юг. Комнаты — прямоугольники, между ними стены 0,3 м.
export interface Room { id: string; n: string; r: [number, number, number, number]; h: number; wall: string; floor: string; ceil?: string; verb: number; step: 'tile' | 'lino' | 'concrete' }
export const ROOMS: Room[] = [
  { id: 'lobby', n: 'Вестибюль', r: [0, -8.3, 9, -.3], h: 3.4, wall: 'wall_green', floor: 'tile_floor', verb: .5, step: 'tile' },
  { id: 'recep', n: 'Регистратура', r: [9.3, -6.3, 15, -.3], h: 3, wall: 'wall_ochre', floor: 'lino', verb: .2, step: 'lino' },
  { id: 'ward1', n: 'Палата 1', r: [15.3, -6.8, 21.3, -.3], h: 3, wall: 'wall_blue', floor: 'lino', verb: .25, step: 'lino' },
  { id: 'ward2', n: 'Палата 2', r: [21.6, -6.8, 27.6, -.3], h: 3, wall: 'wall_ochre', floor: 'lino', verb: .25, step: 'lino' },
  { id: 'ward3', n: 'Палата 3', r: [27.9, -6.8, 33.9, -.3], h: 3, wall: 'wall_blue', floor: 'lino', verb: .25, step: 'lino' },
  { id: 'dining', n: 'Столовая', r: [34.2, -8.3, 44, -.3], h: 3.4, wall: 'wall_green', floor: 'tile_floor', verb: .45, step: 'tile' },
  { id: 'hall', n: 'Коридор', r: [0, 0, 44, 3], h: 2.9, wall: 'wall_green', floor: 'lino', verb: .5, step: 'lino' },
  { id: 'archive', n: 'Архив', r: [0, 3.3, 8, 10], h: 3, wall: 'wall_ochre', floor: 'concrete', verb: .15, step: 'concrete' },
  { id: 'proc', n: 'Процедурная', r: [8.3, 3.3, 15, 10], h: 3, wall: 'tile_white', floor: 'tile_floor', verb: .5, step: 'tile' },
  { id: 'shower', n: 'Душевая', r: [15.3, 3.3, 22, 10], h: 3, wall: 'tile_white', floor: 'tile_white', verb: .7, step: 'tile' },
  { id: 'laundry', n: 'Прачечная', r: [22.3, 3.3, 29, 10], h: 3, wall: 'concrete', floor: 'concrete', verb: .4, step: 'concrete' },
  { id: 'power', n: 'Щитовая', r: [29.3, 3.3, 34, 10], h: 3, wall: 'concrete', floor: 'concrete', verb: .3, step: 'concrete' },
  { id: 'lifthall', n: 'Лифтовый холл', r: [34.3, 3.3, 44, 7.5], h: 2.9, wall: 'wall_blue', floor: 'tile_floor', verb: .5, step: 'tile' },
  { id: 'service', n: 'Служебный ход', r: [0, 10.3, 34, 12.4], h: 2.5, wall: 'concrete', floor: 'concrete', verb: .55, step: 'concrete' },
  { id: 'lift', n: 'Лифт', r: [38.1, 7.8, 40.3, 9.9], h: 2.3, wall: 'enamel', floor: 'lino', ceil: 'enamel', verb: .1, step: 'lino' },
];
export const roomOf = (x: number, z: number) => ROOMS.find(r => x >= r.r[0] - .16 && x <= r.r[2] + .16 && z >= r.r[1] - .16 && z <= r.r[3] + .16);
export const room = (id: string) => ROOMS.find(r => r.id === id)!;

// Проёмы. ax: 'z' — стена поперёк оси z (проём смотрит на север/юг), 'x' — на запад/восток. a — комната с меньшей координатой.
export type Lock = 'key' | 'bolt' | 'shut';
export interface Gap { id: string; a: string; b: string; ax: 'x' | 'z'; p: number; at: number; w: number; h: number; kind: 'door' | 'arch' | 'crawl' | 'lift'; glass?: boolean; lock?: Lock; key?: string; from?: string; hint?: string; name?: string }
const shut = 'Заперто. Ключа к этой двери нет.';
export const GAPS: Gap[] = [
  { id: 'lobby', a: 'lobby', b: 'hall', ax: 'z', p: 4.5, at: -.15, w: 2.6, h: 2.5, kind: 'arch' },
  { id: 'recep2', a: 'lobby', b: 'recep', ax: 'x', p: -4, at: 9.15, w: 1.05, h: 2.1, kind: 'door' },
  { id: 'recep', a: 'recep', b: 'hall', ax: 'z', p: 12, at: -.15, w: 1.05, h: 2.1, kind: 'door', name: 'РЕГИСТРАТУРА' },
  { id: 'ward1', a: 'ward1', b: 'hall', ax: 'z', p: 18.3, at: -.15, w: 1.05, h: 2.1, kind: 'door', lock: 'shut', hint: shut, name: 'ПАЛАТА 1' },
  { id: 'ward2', a: 'ward2', b: 'hall', ax: 'z', p: 24.6, at: -.15, w: 1.05, h: 2.1, kind: 'door', lock: 'shut', hint: shut, name: 'ПАЛАТА 2' },
  { id: 'ward3', a: 'ward3', b: 'hall', ax: 'z', p: 30.9, at: -.15, w: 1.05, h: 2.1, kind: 'door', lock: 'shut', hint: shut, name: 'ПАЛАТА 3' },
  { id: 'w12', a: 'ward1', b: 'ward2', ax: 'x', p: -5, at: 21.45, w: 1.05, h: 2.1, kind: 'arch' },
  { id: 'crawl', a: 'ward3', b: 'dining', ax: 'x', p: -5.6, at: 34.05, w: 1.0, h: 1.12, kind: 'crawl' },
  { id: 'dining', a: 'dining', b: 'hall', ax: 'z', p: 39, at: -.15, w: 1.05, h: 2.1, kind: 'door', lock: 'bolt', from: 'dining', hint: 'Заложена изнутри на засов. Нужен другой путь.', name: 'СТОЛОВАЯ' },
  { id: 'archive', a: 'hall', b: 'archive', ax: 'z', p: 4, at: 3.15, w: 1.05, h: 2.1, kind: 'door', lock: 'key', key: 'k_arch', hint: 'Архив заперт. Ключ должен быть в регистратуре.', name: 'АРХИВ' },
  { id: 'proc', a: 'hall', b: 'proc', ax: 'z', p: 11.6, at: 3.15, w: 1.05, h: 2.1, kind: 'door', glass: true, lock: 'shut', hint: shut, name: 'ПРОЦЕДУРНАЯ' },
  { id: 'shower', a: 'hall', b: 'shower', ax: 'z', p: 18.6, at: 3.15, w: 1.05, h: 2.1, kind: 'door', lock: 'shut', hint: shut, name: 'ДУШЕВАЯ' },
  { id: 'laundry', a: 'hall', b: 'laundry', ax: 'z', p: 25.6, at: 3.15, w: 1.05, h: 2.1, kind: 'door', lock: 'shut', hint: shut, name: 'ПРАЧЕЧНАЯ' },
  { id: 'power', a: 'hall', b: 'power', ax: 'z', p: 31.6, at: 3.15, w: 1.05, h: 2.1, kind: 'door', lock: 'bolt', from: 'power', hint: 'Щитовая. Закрыта изнутри. Есть вход со служебного хода.', name: 'ЩИТОВАЯ' },
  { id: 'lifthall', a: 'hall', b: 'lifthall', ax: 'z', p: 39.2, at: 3.15, w: 3, h: 2.45, kind: 'arch' },
  { id: 'archive2', a: 'archive', b: 'service', ax: 'z', p: 4, at: 10.15, w: 1.05, h: 2.1, kind: 'door', lock: 'bolt', from: 'archive', hint: 'Засов с другой стороны.' },
  { id: 'proc2', a: 'proc', b: 'service', ax: 'z', p: 11.6, at: 10.15, w: 1.05, h: 2.1, kind: 'door' },
  { id: 'shower2', a: 'shower', b: 'service', ax: 'z', p: 18.6, at: 10.15, w: 1.05, h: 2.1, kind: 'door' },
  { id: 'laundry2', a: 'laundry', b: 'service', ax: 'z', p: 25.6, at: 10.15, w: 1.05, h: 2.1, kind: 'door' },
  { id: 'power2', a: 'power', b: 'service', ax: 'z', p: 31.6, at: 10.15, w: 1.05, h: 2.1, kind: 'door', lock: 'key', key: 'k_power', hint: 'Щитовая заперта. Ключ, судя по журналу, в прачечной.', name: 'ЩИТОВАЯ' },
  { id: 'lift', a: 'lifthall', b: 'lift', ax: 'z', p: 39.2, at: 7.65, w: 1.3, h: 2.1, kind: 'lift', lock: 'shut', hint: 'Лифт обесточен.' },
];
// Предметы обстановки: [тип, x, z, поворот в четвертях, …]. Лицом: 0 → +z, 1 → +x, 2 → −z, 3 → −x
export type P = [string, number, number, number, number?];
// размер (ширина, глубина, высота) и признак «закрывает обзор»
export const SIZE: Record<string, [number, number, number, boolean]> = {
  bed: [.95, 2.05, .9, false], gurney: [.7, 1.95, .95, false], locker: [.62, .5, 1.95, true], cabinet: [.85, .42, 1.8, true], shelf: [2, .5, 2.3, true], desk: [1.4, .7, .78, false], table: [1.2, .8, .76, false],
  chair: [.45, .45, .9, false], bench: [1.7, .45, .8, false], sink: [.55, .42, .9, false], washer: [.85, .85, 1.25, false], wheelchair: [.62, .9, .95, false], iv: [.3, .3, 1.9, false], radiator: [1.1, .16, .75, false],
  counter: [2.8, .7, .92, false], fridge: [.72, .7, 1.75, true], wallbox: [.1, 1.6, 2.05, true], panel: [1.7, .4, 2.1, true], gen: [1.1, 1.7, 1.2, false], stand: [.42, .42, .62, false], screen: [1.5, .12, 1.75, true], boxes: [.7, .6, .8, false], tub: [.78, 1.7, .62, false], column: [.5, .5, 3.4, true],
};
export const PROPS: P[] = [
  ['bench', .36, -5.4, 1], ['bench', .36, -2.7, 1], ['column', 2.3, -4.2, 0], ['column', 6.7, -4.2, 0], ['wheelchair', 7.9, -7.3, 3], ['radiator', 1.8, -8.2, 0], ['radiator', 7.2, -8.2, 0], ['chair', 8.55, -1.3, 3], ['boxes', 8.5, -6.1, 0],
  ['desk', 13.6, -4.3, 3], ['chair', 14.45, -4.3, 3], ['cabinet', 10, -6.07, 0], ['cabinet', 10.95, -6.07, 0], ['locker', 14.72, -1.1, 3], ['radiator', 13, -6.2, 0], ['stand', 9.6, -1, 1],
  ['bed', 16.4, -5.75, 1], ['bed', 16.4, -3.4, 1], ['bed', 20.2, -2.6, 3], ['stand', 15.6, -4.57, 1], ['stand', 21.05, -3.6, 3], ['iv', 17.75, -6.45, 0], ['radiator', 18.6, -6.7, 0], ['chair', 19.8, -6.2, 0],
  ['bed', 26.5, -5.75, 3], ['bed', 26.5, -3.4, 3], ['bed', 22.7, -2.3, 1], ['stand', 27.3, -4.57, 3], ['wheelchair', 24.3, -6, 0], ['screen', 24.6, -4, 1], ['radiator', 25, -6.7, 0], ['iv', 25.1, -2.7, 0],
  ['bed', 29, -5.75, 1], ['bed', 29, -3.4, 1], ['bed', 32.8, -2.9, 3], ['stand', 28.2, -4.57, 1], ['radiator', 31, -6.7, 0], ['chair', 33.5, -1.2, 3], ['stand', 33.6, -4, 3],
  ['table', 36.2, -2.4, 0], ['table', 41.9, -2.4, 0], ['table', 37.4, -5.1, 0], ['table', 41.4, -5.1, 0], ['chair', 36.2, -3.2, 0], ['chair', 41.7, -1.7, 2], ['chair', 37.7, -5.9, 0], ['chair', 41, -4.35, 2], ['chair', 42.6, -5.2, 3], ['counter', 38.9, -7.93, 0], ['counter', 42.2, -7.93, 0], ['fridge', 36.6, -7.93, 0], ['locker', 43.72, -6.3, 3], ['radiator', 43.9, -3.6, 3],
  ['locker', 7.3, 2.73, 2], ['bench', 15.1, .26, 0], ['gurney', 14.5, 2.6, 1], ['locker', 22.1, 2.73, 2], ['wheelchair', 28.4, 2.45, 2], ['locker', 35.2, 2.73, 2], ['bench', 34.6, .26, 0], ['radiator', 7.4, .1, 0], ['radiator', 21.4, .1, 0], ['stand', 27.9, .25, 0], ['boxes', 43.5, .5, 0], ['iv', 9.4, .35, 0],
  ['shelf', 1.7, 5.1, 1], ['shelf', 1.7, 7.7, 1], ['shelf', 6.3, 5.1, 3], ['shelf', 6.3, 7.7, 3], ['desk', 4, 6.5, 0], ['chair', 4.2, 7.25, 2], ['boxes', .5, 9.5, 0], ['boxes', 7.5, 9.5, 0], ['cabinet', 7.75, 3.9, 3],
  ['gurney', 9.95, 6.6, 0], ['cabinet', 8.53, 4.6, 1], ['cabinet', 8.53, 8, 1], ['sink', 14.77, 4.5, 3], ['tub', 14.5, 8.6, 0], ['screen', 13.1, 8.4, 1], ['desk', 14.6, 6.2, 3], ['locker', 8.58, 9.35, 1], ['iv', 10.7, 5.6, 0], ['stand', 9.2, 6.2, 1],
  ['sink', 15.53, 5, 1], ['sink', 15.53, 6.1, 1], ['sink', 15.53, 7.2, 1], ['wallbox', 21.2, 4.75, 1], ['wallbox', 21.2, 6.35, 1], ['wallbox', 21.2, 7.95, 1], ['bench', 16.2, 9.7, 2], ['locker', 21.7, 9.35, 3],
  ['washer', 22.77, 4.4, 1], ['washer', 22.77, 5.5, 1], ['washer', 22.77, 6.6, 1], ['table', 27.4, 6.6, 1], ['shelf', 28.72, 4.6, 3], ['locker', 28.7, 9.3, 3], ['boxes', 22.8, 9.4, 1], ['tub', 28.3, 7.2, 0],
  ['panel', 33.76, 6.4, 3], ['gen', 30.1, 6.4, 0], ['boxes', 29.8, 9.4, 0], ['cabinet', 29.55, 4.1, 1],
  ['bench', 36, 7.24, 2], ['locker', 43.72, 5.2, 3], ['chair', 42.9, 7, 2], ['radiator', 34.4, 5.2, 1], ['stand', 41.6, 7.2, 2],
  ['locker', 7.9, 12.13, 2], ['boxes', 14.6, 12.05, 0], ['locker', 22, 12.13, 2], ['boxes', 28.3, 12.05, 1], ['gurney', 1.2, 11.9, 1],
];
export interface Item { id: string; kind: 'key' | 'fuse' | 'note' | 'bat' | 'use'; x: number; y: number; z: number; n: string; rot?: number; r?: number }
export const ITEMS: Item[] = [
  { id: 'k_arch', kind: 'key', x: 13.55, y: .8, z: -4.75, n: 'Взять ключ от архива' },
  { id: 'n_log', kind: 'note', x: 13.5, y: .8, z: -3.95, n: 'Читать журнал', rot: 1.4 },
  { id: 'phone', kind: 'use', x: 9.62, y: .8, z: -1, n: 'Поднять трубку' },
  { id: 'file', kind: 'use', x: 4, y: .8, z: 6.4, n: 'Взять личное дело' },
  { id: 'fuse1', kind: 'fuse', x: 21.05, y: .66, z: -3.6, n: 'Взять предохранитель' },
  { id: 'fuse2', kind: 'fuse', x: 15.62, y: 1.0, z: 6.1, n: 'Взять предохранитель' },
  { id: 'fuse3', kind: 'fuse', x: 39.6, y: .95, z: -7.85, n: 'Взять предохранитель' },
  { id: 'k_power', kind: 'key', x: 27.35, y: .79, z: 6.4, n: 'Взять ключ от щитовой' },
  { id: 'n_ward', kind: 'note', x: 27.3, y: .64, z: -4.57, n: 'Читать', rot: .3 }, { id: 'n_draw', kind: 'note', x: 28.2, y: .64, z: -4.57, n: 'Смотреть рисунок', rot: -.4 }, { id: 'n_proc', kind: 'note', x: 14.5, y: .8, z: 6.2, n: 'Читать', rot: 1.7 }, { id: 'n_dining', kind: 'note', x: 41.3, y: .78, z: -5.1, n: 'Читать', rot: .5 }, { id: 'n_laundry', kind: 'note', x: 27.5, y: .78, z: 6.95, n: 'Читать', rot: 1.2 },
  { id: 'b1', kind: 'bat', x: 9.25, y: .64, z: 6.2, n: 'Взять батарейку' }, { id: 'b2', kind: 'bat', x: 36.4, y: .78, z: -2.3, n: 'Взять батарейку' }, { id: 'b3', kind: 'bat', x: 27.85, y: .64, z: .25, n: 'Взять батарейку' }, { id: 'b4', kind: 'bat', x: 15.6, y: .64, z: -4.57, n: 'Взять батарейку' }, { id: 'b5', kind: 'bat', x: 14.6, y: .82, z: 12.05, n: 'Взять батарейку' },
  { id: 'panel', kind: 'use', x: 33.5, y: 1.35, z: 6.4, n: 'Вставить предохранители', r: 2 },
  { id: 'call', kind: 'use', x: 40.25, y: 1.2, z: 7.45, n: 'Вызвать лифт' },
  { id: 'ride', kind: 'use', x: 40.2, y: 1.2, z: 8.5, n: 'Нажать кнопку «1»' },
  { id: 'exit', kind: 'use', x: 4.5, y: 1.2, z: -8.25, n: 'Открыть входную дверь' },
];
export const NOTES: Record<string, { t: string; p: string }> = {
  n_log: { t: 'Журнал дежурств', p: '3 марта. Ночью по коридору ходил новый санитар. В штате у нас его нет.\n\n9 марта. Он стучит в двери палат. Один стук на каждого больного. Считает.\n\n14 марта. Света он не любит, но на свет идёт. И на шаги. Если замереть в шкафу, проходит мимо.\n\n17 марта. Предохранители раздала: один в первой палате, второй в душевой, третий на кухне. Ключ от щитовой в прачечной. Без света лифт не поедет, и он отсюда не выйдет.\n\nТамара' },
  n_ward: { t: 'Записка на тумбочке', p: 'Вчера он стукнул пять раз и долго стоял.\n\nНас пятеро. Он ждёт шестого.' },
  n_draw: { t: 'Детский рисунок', p: 'Пять человечков держатся за руки. Рядом шестой, вдвое выше остальных, без лица.\n\nВнизу печатными буквами: «раз два три четыре пять».' },
  n_proc: { t: 'Процедурный лист', p: 'Больной № 5. Жалобы: не может закрыть глаза.\n\nГоворит, что, пока смотришь прямо на него, он не движется. Проверили. Это неправда.' },
  n_dining: { t: 'Меню на обороте', p: 'Дверь заложила. Он умеет открывать двери, но ему нужно время, чтобы понять, как они устроены.\n\nСекунда. Иногда полторы.' },
  n_laundry: { t: 'Последняя запись', p: 'Лифт едет минуту. Минуту надо где-то бегать.\n\nНе прячься там, где он тебя видел.\n\nИ не бери дело номер шесть. Пока оно на полке, счёт не сходится.\n\nТ.' },
  file: { t: 'Личное дело № 6', p: 'Фамилия: твоя.\nИмя: твоё.\nФотография вырезана.\n\nДата поступления не заполнена.' },
};
// Лампы: дневного света под потолком. s: off | on | flick; red — аварийные, загораются в третьем акте
export interface Lamp { id: string; x: number; z: number; y: number; ax: 'x' | 'z'; s: 'off' | 'on' | 'flick'; red?: boolean }
export const LAMPS: Lamp[] = [
  { id: 'l_lobby', x: 4.5, z: -4.2, y: 3.36, ax: 'x', s: 'flick' }, { id: 'l_recep', x: 12.2, z: -3.4, y: 2.96, ax: 'x', s: 'on' }, { id: 'l_arch', x: 4, z: 6.6, y: 2.96, ax: 'x', s: 'flick' },
  ...[3, 9, 15, 21, 27, 33, 42].map(x => ({ id: 'h' + x, x, z: 1.5, y: 2.86, ax: 'x' as const, s: (x === 9 ? 'flick' : 'off') as 'flick' | 'off' })),
  { id: 'l_w1', x: 18.3, z: -3.6, y: 2.96, ax: 'x', s: 'off' }, { id: 'l_w2', x: 24.6, z: -3.6, y: 2.96, ax: 'x', s: 'off' }, { id: 'l_w3', x: 30.9, z: -3.6, y: 2.96, ax: 'x', s: 'off' }, { id: 'l_din', x: 39, z: -4.3, y: 3.36, ax: 'x', s: 'off' }, { id: 'l_proc', x: 11.6, z: 6.6, y: 2.96, ax: 'z', s: 'off' }, { id: 'l_show', x: 18.4, z: 6.4, y: 2.96, ax: 'z', s: 'flick' }, { id: 'l_laun', x: 25.6, z: 6.6, y: 2.96, ax: 'z', s: 'off' }, { id: 'l_pow', x: 31.7, z: 6.6, y: 2.96, ax: 'z', s: 'off' }, { id: 'l_lh', x: 39.2, z: 5.4, y: 2.86, ax: 'x', s: 'off' }, { id: 'l_lift', x: 39.2, z: 8.85, y: 2.27, ax: 'x', s: 'off' },
  ...[6, 18, 30, 39.2].map(x => ({ id: 'r' + x, x, z: 1.5, y: 2.6, ax: 'x' as const, s: 'off' as const, red: true })), ...[5, 16, 29].map(x => ({ id: 's' + x, x, z: 11.35, y: 2.3, ax: 'x' as const, s: 'off' as const, red: true })), { id: 'rl', x: 36, z: 5.4, y: 2.6, ax: 'x', s: 'off', red: true },
];
export const WINDOWS: { room: string; side: 'n' | 'e'; p: number; w: number; board?: boolean }[] = [
  { room: 'lobby', side: 'n', p: 1.8, w: 1.5 }, { room: 'lobby', side: 'n', p: 7.2, w: 1.5, board: true }, { room: 'recep', side: 'n', p: 13, w: 1.4, board: true }, { room: 'ward1', side: 'n', p: 18.6, w: 1.8 }, { room: 'ward2', side: 'n', p: 25, w: 1.8, board: true }, { room: 'ward3', side: 'n', p: 31, w: 1.8 }, { room: 'dining', side: 'e', p: -3.6, w: 1.8 }, { room: 'dining', side: 'e', p: -1.4, w: 1.2, board: true }, { room: 'lifthall', side: 'e', p: 6.6, w: 1.2, board: true },
];
// Точки обхода Санитара
export const WAY: [string, number, number][] = [['lobby', 4.5, -5.6], ['recep', 11.8, -2.6], ['ward1', 18.6, -4], ['ward2', 24, -5], ['ward3', 31, -5], ['dining', 39.4, -6.4], ['hall', 2, 1.5], ['hall', 13.5, 1.5], ['hall', 24, 1.4], ['hall', 37, 1.5], ['hall', 42.5, 1.6], ['archive', 4, 8.8], ['proc', 12, 7.6], ['shower', 18.6, 7], ['laundry', 25.4, 7.4], ['lifthall', 38, 5.4], ['service', 2.6, 11.3], ['service', 17, 11.3], ['service', 32, 11.3]];
