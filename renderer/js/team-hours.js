// ── Horas da equipe por dia — cálculo da Dashboard Equipe ─
//
// Funções puras (sem DOM nem Firestore): transformam as tarefas em linhas
// "tarefa × dia × horas" e agregam essas linhas para os gráficos.
//
// De onde vêm as horas de cada dia:
// 1. `dailyHours` — registro diário gravado pelo timer ({ 'AAAA-MM-DD': horas });
// 2. o que o registro não cobre (horas antigas ou digitadas à mão) é dividido
//    igualmente entre o início e a conclusão da tarefa (ou hoje, se não acabou);
// 3. se as horas foram reduzidas à mão abaixo do registrado, os dias
//    registrados diminuem na mesma proporção — o total sempre bate com
//    `hoursInvested`.
// Sub-tarefas ficam de fora: as horas delas já fazem parte da tarefa pai.

import { taskSectorId } from './store.js';
import { responsibleOf, localDayISO } from './utils.js';

export const NONE  = '__none';    // sem setor / sem responsável / sem categoria…
export const OTHER = '__other';   // itens agrupados em "Outros"

// Dimensões que os gráficos podem usar (nome → campo da linha)
export const DIMENSIONS = ['sector', 'user', 'requester', 'activityType', 'category', 'status', 'priority'];

// ── Datas (AAAA-MM-DD, aritmética em UTC para não sofrer com horário de verão) ─

const toUTC   = day => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);
const DAY_MS  = 86400000;

export const addDays = (day, n) => fromUTC(toUTC(day) + n * DAY_MS);

export function dayRange(from, to) {
  const out = [];
  for (let ms = toUTC(from), end = toUTC(to); ms <= end; ms += DAY_MS) out.push(fromUTC(ms));
  return out;
}

const weekday = day => new Date(toUTC(day)).getUTCDay();   // 0 = domingo
const weekStart = day => addDays(day, -((weekday(day) + 6) % 7));
const isoDay = iso => (iso ? localDayISO(new Date(iso)) : null);

// ── Horas de uma tarefa por dia ───────────────────────────

export function taskDayHours(task, today = localDayISO()) {
  const out = new Map();
  const total = task?.hoursInvested ?? 0;
  if (task?.type === 'subtask' || !(total > 0)) return out;

  const logged = Object.entries(task.dailyHours ?? {}).filter(([, h]) => h > 0);
  const sumLogged = logged.reduce((s, [, h]) => s + h, 0);

  if (sumLogged >= total - 1e-9 && sumLogged > 0) {
    const scale = total / sumLogged;
    logged.forEach(([d, h]) => out.set(d, h * scale));
    return out;
  }

  logged.forEach(([d, h]) => out.set(d, h));
  const end   = task.endDate || (task.status === 'Concluído' ? isoDay(task.updatedAt) : null) || today;
  let start   = task.startDate || isoDay(task.createdAt) || end;
  if (start > end) start = end;
  const days  = dayRange(start, end);
  const share = (total - sumLogged) / days.length;
  days.forEach(d => out.set(d, (out.get(d) ?? 0) + share));
  return out;
}

// ── Linhas tarefa × dia ───────────────────────────────────

export function buildEntries(tasks, users, today = localDayISO()) {
  const entries = [];
  for (const t of tasks) {
    const byDay = taskDayHours(t, today);
    if (!byDay.size) continue;
    const base = {
      taskId:       t.id,
      sector:       taskSectorId(t, users) ?? NONE,
      user:         (users.some(u => u.id === responsibleOf(t)) && responsibleOf(t)) || NONE,
      requester:    t.requesterId || NONE,
      activityType: t.activityTypeId || NONE,
      category:     t.categoryId || NONE,
      status:       t.status || NONE,
      priority:     t.priority || NONE,
    };
    [...byDay].sort(([a], [b]) => a.localeCompare(b))
      .forEach(([day, hours]) => entries.push({ day, hours, ...base }));
  }
  return entries;
}

// Filtros: { from, to, sectors, users, types, categories, statuses } — lista vazia = todos
const FILTER_FIELDS = {
  sectors: 'sector', users: 'user', requesters: 'requester', types: 'activityType',
  categories: 'category', statuses: 'status', priorities: 'priority',
};

export function filterEntries(entries, filters = {}) {
  const active = Object.entries(FILTER_FIELDS)
    .filter(([k]) => filters[k]?.length)
    .map(([k, field]) => [field, new Set(filters[k])]);
  return entries.filter(e =>
    (!filters.from || e.day >= filters.from) &&
    (!filters.to   || e.day <= filters.to) &&
    active.every(([field, set]) => set.has(e[field])));
}

// ── Agregação para os gráficos ────────────────────────────

function bucketOf(day, granularity) {
  if (granularity === 'week')  return weekStart(day);
  if (granularity === 'month') return day.slice(0, 7);
  return day;
}

export function timeBuckets(from, to, granularity = 'day') {
  return [...new Set(dayRange(from, to).map(d => bucketOf(d, granularity)))];
}

// Soma (horas) ou conta tarefas distintas por célula.
function makeCell(measure) {
  return measure === 'tasks'
    ? { add: (c = new Set(), e) => c.add(e.taskId), value: c => (c ? c.size : 0) }
    : { add: (c = 0, e) => c + e.hours, value: c => c ?? 0 };
}

// Mantém as `limit` chaves de maior valor; o resto vira OTHER.
function topKeys(totals, limit) {
  const keys = [...totals.keys()].sort((a, b) => totals.get(b) - totals.get(a));
  if (!limit || keys.length <= limit) return { keys, keyOf: k => k };
  const kept = new Set(keys.slice(0, limit));
  return { keys: [...kept, OTHER], keyOf: k => (kept.has(k) ? k : OTHER) };
}

function totalsBy(entries, dim, cell) {
  const acc = new Map();
  entries.forEach(e => acc.set(e[dim], cell.add(acc.get(e[dim]), e)));
  return new Map([...acc].map(([k, c]) => [k, cell.value(c)]));
}

// opts: { x: 'time' | dimensão, granularity, seriesDim, measure: 'hours'|'tasks', from, to, limit }
// → { xKeys, series: [{ key, data }] } — chaves (ids); os nomes ficam com quem desenha.
export function aggregate(entries, { x = 'time', granularity = 'day', seriesDim = null,
  measure = 'hours', from, to, limit = 0 } = {}) {
  const cell = makeCell(measure);

  let xKeys, xKeyOf;
  if (x === 'time') {
    const days = entries.map(e => e.day).sort();
    xKeys  = timeBuckets(from ?? days[0] ?? localDayISO(), to ?? days.at(-1) ?? localDayISO(), granularity);
    xKeyOf = e => bucketOf(e.day, granularity);
  } else {
    const top = topKeys(totalsBy(entries, x, cell), seriesDim ? 0 : limit);
    xKeys  = top.keys;
    xKeyOf = e => top.keyOf(e[x]);
  }

  let sKeys = ['total'], sKeyOf = () => 'total';
  if (seriesDim) {
    const top = topKeys(totalsBy(entries, seriesDim, cell), limit);
    sKeys  = top.keys;
    sKeyOf = e => top.keyOf(e[seriesDim]);
  }

  const xIndex = new Map(xKeys.map((k, i) => [k, i]));
  const cells  = new Map(sKeys.map(k => [k, new Array(xKeys.length).fill(undefined)]));
  entries.forEach(e => {
    const i = xIndex.get(xKeyOf(e));
    if (i === undefined) return;
    const row = cells.get(sKeyOf(e));
    row[i] = cell.add(row[i], e);
  });

  const round = v => Math.round(v * 1e6) / 1e6;
  return {
    xKeys,
    series: sKeys.map(key => ({ key, data: cells.get(key).map(c => round(cell.value(c))) })),
  };
}

// ── Indicadores do período ────────────────────────────────

export function kpis(entries, tasks, { from, to }) {
  const totalHours = entries.reduce((s, e) => s + e.hours, 0);
  const workdays   = dayRange(from, to).filter(d => ![0, 6].includes(weekday(d))).length;
  return {
    totalHours,
    avgPerWorkday: workdays ? totalHours / workdays : totalHours,
    people: new Set(entries.filter(e => e.hours > 0 && e.user !== NONE).map(e => e.user)).size,
    completed: tasks.filter(t => t.type !== 'subtask' && t.status === 'Concluído' &&
      t.endDate && t.endDate >= from && t.endDate <= to).length,
  };
}

// ── Nomes ─────────────────────────────────────────────────

const NONE_LABEL = {
  sector: 'Sem setor', user: 'Sem responsável', requester: 'Sem solicitante',
  activityType: 'Sem tipo', category: 'Sem categoria', status: 'Sem status', priority: 'Sem prioridade',
};

// ref: { sectors, users, activityTypes, categories }
export function keyLabel(dim, key, ref) {
  if (key === OTHER) return 'Outros';
  if (key === 'total') return 'Total';
  if (key === NONE) return NONE_LABEL[dim] ?? '—';
  const find = list => list?.find(i => i.id === key)?.name ?? key;
  switch (dim) {
    case 'sector':       return find(ref.sectors);
    case 'user':
    case 'requester':    return find(ref.users);
    case 'activityType': return find(ref.activityTypes);
    case 'category':     return find(ref.categories);
    default:             return key;
  }
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function bucketLabel(key, granularity = 'day') {
  if (granularity === 'month') return `${MONTHS[+key.slice(5, 7) - 1]}/${key.slice(0, 4)}`;
  const ddmm = `${key.slice(8, 10)}/${key.slice(5, 7)}`;
  return granularity === 'week' ? `Sem. ${ddmm}` : ddmm;
}
