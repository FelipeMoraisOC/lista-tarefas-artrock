// ── Estado da Dashboard Equipe — filtro macro e filtros de cada gráfico ─
//
// Regras:
// - o filtro macro é só de PERÍODO e vale para todos os gráficos;
// - cada gráfico pode ter o próprio período e filtros (setor, pessoa, tipo,
//   categoria, status) e opções (setor do gráfico, agrupar por dia/semana/mês),
//   sem afetar os outros;
// - aplicar ou resetar o macro troca o período de TODOS os gráficos (eles
//   voltam a seguir o macro); filtros e opções de cada gráfico continuam.
//
// Funções puras: recebem um estado e devolvem outro (nunca alteram o recebido).
// O estado de trabalho fica no localStorage (por usuário) e volta ao reabrir o app.

import { addDays } from './team-hours.js';
import { formatDate } from './utils.js';

export const PRESET_DAYS  = [7, 14, 30];
export const DEFAULT_DAYS = 14;
const MAX_DAYS = 366;
const STORAGE_PREFIX = 'artrock:team-dash:';

const FILTER_KEYS = ['sectors', 'users', 'types', 'categories', 'statuses'];

export const emptyFilters = () => Object.fromEntries(FILTER_KEYS.map(k => [k, []]));
const emptyChart = () => ({ period: null, filters: emptyFilters(), options: {} });

// ── Período ───────────────────────────────────────────────

export const lastDays = days => ({ mode: 'last', days });

function normPeriod(p) {
  return p.mode === 'range' ? { mode: 'range', from: p.from, to: p.to } : lastDays(p.days);
}

export function validatePeriod(p) {
  if (!p || (p.mode !== 'last' && p.mode !== 'range')) return 'Período inválido.';
  if (p.mode === 'last') {
    return Number.isInteger(p.days) && p.days >= 1 && p.days <= MAX_DAYS
      ? null : `Informe um número de dias entre 1 e ${MAX_DAYS}.`;
  }
  if (!p.from || !p.to) return 'Preencha as duas datas do período.';
  if (p.from > p.to) return 'A data final precisa ser igual ou depois da inicial.';
  return null;
}

export function resolvePeriod(p, today) {
  if (p.mode === 'range') return { from: p.from, to: p.to };
  return { from: addDays(today, -(p.days - 1)), to: today };
}

export function periodLabel(p) {
  if (p.mode === 'range') return `${formatDate(p.from)} – ${formatDate(p.to)}`;
  return p.days === 1 ? 'Hoje' : `Últimos ${p.days} dias`;
}

export const samePeriod = (a, b) => JSON.stringify(normPeriod(a)) === JSON.stringify(normPeriod(b));

// ── Estado ────────────────────────────────────────────────

export function defaultState(presetDays = DEFAULT_DAYS) {
  return { macro: lastDays(PRESET_DAYS.includes(presetDays) ? presetDays : DEFAULT_DAYS), charts: {} };
}

export function chartOf(state, id) {
  const c = state.charts[id];
  if (!c) return emptyChart();
  return { period: c.period ?? null, filters: { ...emptyFilters(), ...c.filters }, options: { ...c.options } };
}

// Período efetivo de um gráfico: o próprio ou o do macro.
export const chartPeriodDef = (state, id) => chartOf(state, id).period ?? state.macro;
export const chartPeriod    = (state, id, today) => resolvePeriod(chartPeriodDef(state, id), today);

// patch: { period?, filters?, options? } — filtros/opções são mesclados aos atuais.
export function setChart(state, id, patch) {
  const cur = chartOf(state, id);
  const next = {
    period:  'period' in patch ? (patch.period ? normPeriod(patch.period) : null) : cur.period,
    filters: { ...cur.filters, ...(patch.filters ?? {}) },
    options: { ...cur.options, ...(patch.options ?? {}) },
  };
  return { ...state, charts: { ...state.charts, [id]: next } };
}

export function clearChart(state, id) {
  return { ...state, charts: { ...state.charts, [id]: { ...emptyChart(), options: chartOf(state, id).options } } };
}

export function removeChart(state, id) {
  const { [id]: _removed, ...charts } = state.charts;
  return { ...state, charts };
}

export function applyMacro(state, macro) {
  const charts = Object.fromEntries(Object.entries(state.charts).map(([id, c]) => [id, { ...c, period: null }]));
  return { ...state, macro: normPeriod(macro), charts };
}

export const resetFilters = (state, presetDays) => applyMacro(state, defaultState(presetDays).macro);

// Quantos filtros estão em uso (período próprio conta como um; cada campo preenchido, um).
export function activeFilterCount(chart) {
  return (chart.period ? 1 : 0) + FILTER_KEYS.filter(k => chart.filters[k]?.length).length;
}

// ── Guardar no aparelho ───────────────────────────────────

export function isValidState(s) {
  return !!s && typeof s === 'object' && !validatePeriod(s.macro) &&
    !!s.charts && typeof s.charts === 'object' &&
    Object.values(s.charts).every(c => c && typeof c === 'object' && (!c.period || !validatePeriod(c.period)));
}

export function loadState(uid, presetDays) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_PREFIX + uid) ?? 'null');
    if (isValidState(saved)) return saved;
  } catch { /* corrompido ou sem storage: começa do padrão */ }
  return defaultState(presetDays);
}

export function saveState(uid, state) {
  try {
    localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(state));
  } catch { /* sem storage: vale só enquanto a tela estiver aberta */ }
}

