// ── Dashboard Equipe (somente setor Admin) ────────────────
//
// Para onde vai o tempo da equipe: indicadores, 6 gráficos padrão e gráficos
// personalizados. Um filtro macro de período vale para todos; cada gráfico
// tem o próprio filtro (painel suspenso). Regras do estado em
// team-dashboard-state.js; cálculo das horas em team-hours.js.
//
// Fica salvo: o estado de trabalho (macro + filtros) neste aparelho; os
// gráficos personalizados, os presets e o PRESET padrão na conta do admin.

import {
  getTasks, getUsers, getSectors, getActivityTypes, getCategories, getCurrentUser,
  getTeamDashboardPrefs, saveTeamDashboardPrefs,
} from '../store.js';
import { buildEntries, filterEntries, kpis, NONE } from '../team-hours.js';
import {
  DEFAULT_CHARTS, DIM_LABELS, STATUSES, chartModel, customDef, isTimeChart, modelIsEmpty,
} from '../team-charts.js';
import * as S from '../team-dashboard-state.js';
import { renderChartModel } from '../components/chart.js';
import { openPopover, closePopover, togglePopover } from '../components/popover.js';
import { openShell, closeModal, openConfirm, esc } from './modals.js';
import { showToast, formatHours, formatDatetime, localDayISO, generateId } from '../utils.js';

let ctx = null;

const GRANULARITY = { day: 'Dia', week: 'Semana', month: 'Mês' };
const FILTER_GROUPS = [
  { key: 'sectors',    label: 'Setores',            field: 'sector' },
  { key: 'users',      label: 'Pessoas',            field: 'user' },
  { key: 'types',      label: 'Tipos de atividade', field: 'activityType' },
  { key: 'categories', label: 'Categorias',         field: 'category' },
  { key: 'statuses',   label: 'Status',             field: 'status' },
];

const ICON_FILTER = '<svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true"><path d="M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z"/></svg>';
const ICON_MORE   = '<svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-hidden="true"><path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>';

// ── Entrada ───────────────────────────────────────────────

export async function initTeamDashboard(container) {
  closePopover({ restoreFocus: false });
  destroyCharts(ctx?.container);

  const [tasks, users, sectors, activityTypes, categories, user, prefs] = await Promise.all([
    getTasks(), getUsers(), getSectors(), getActivityTypes(), getCategories(), getCurrentUser(),
    getTeamDashboardPrefs(),
  ]);
  const today = localDayISO();
  const ref = {
    sectors: sectors.filter(s => s.id !== 'ALL'),
    users: [...users].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'pt-BR')),
    activityTypes,
    categories,
  };

  ctx = {
    container, tasks, user, prefs, today, ref,
    entries: buildEntries(tasks, users, today),
    state:   S.loadState(user.id, prefs.defaultDays),
    custom:  (prefs.customCharts ?? []).map(customDef),
    models:  new Map(),   // id → { title, periodLabel, filtersText, model } (exportar)
  };

  container.innerHTML = `
    <div class="td-page">
      ${toolbarHtml()}
      <section class="stats-row td-kpis" aria-label="Indicadores do período geral"></section>
      <div class="td-grid" id="td-default-grid">${DEFAULT_CHARTS.map(cardHtml).join('')}</div>
      <section class="td-custom" aria-labelledby="td-custom-title">
        <div class="td-section-head">
          <h2 class="td-section-title" id="td-custom-title">Gráficos personalizados</h2>
          <button type="button" class="btn btn-primary btn-sm" data-action="new-chart">+ Novo gráfico</button>
        </div>
        <div class="td-grid" id="td-custom-grid"></div>
      </section>
    </div>`;

  // Eventos na raiz da tela (nova a cada abertura): #main-content é reaproveitado pelas outras telas
  const page = container.querySelector('.td-page');
  page.addEventListener('click', onClick);
  page.addEventListener('input', onInput);
  renderAll();
}

const allDefs = () => [...DEFAULT_CHARTS, ...ctx.custom];
const defById = id => allDefs().find(d => d.id === id);
const $ = sel => ctx.container.querySelector(sel);
const attr = s => String(s).replace(/["\\]/g, '\\$&');   // valor seguro dentro de [atributo="…"]
const cardOf = id => ctx.container.querySelector(`[data-chart="${attr(id)}"]`);
const saveLocal = () => S.saveState(ctx.user.id, ctx.state);

function destroyCharts(root) {
  root?.querySelectorAll('canvas').forEach(c => { if (c._ci) { c._ci.destroy(); delete c._ci; } });
}

function renderAll() {
  syncMacroInputs();
  renderKpis();
  DEFAULT_CHARTS.forEach(renderChart);
  renderCustomGrid();
}

// ── Barra do filtro macro ─────────────────────────────────

function toolbarHtml() {
  return `
    <section class="td-toolbar" aria-label="Período geral">
      <fieldset class="td-macro">
        <legend class="td-macro-legend">Período de todos os gráficos</legend>
        <div class="td-macro-options">
          <label class="td-radio">
            <input type="radio" name="td-macro-mode" id="td-macro-last" value="last" />
            Últimos
            <input type="number" class="form-input td-days" id="td-macro-days" min="1" max="366" step="1" aria-label="Quantidade de dias" />
            dias
          </label>
          <label class="td-radio">
            <input type="radio" name="td-macro-mode" id="td-macro-range" value="range" />
            De
            <input type="date" class="form-input td-date" id="td-macro-from" aria-label="Período: de" />
            até
            <input type="date" class="form-input td-date" id="td-macro-to" aria-label="Período: até" />
          </label>
        </div>
        <p class="td-error" id="td-macro-error" role="alert" hidden></p>
      </fieldset>
      <div class="td-toolbar-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="macro-apply">Aplicar</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="macro-reset">Resetar filtros</button>
      </div>
      <div class="td-toolbar-end">
        <div class="td-pop-anchor">
          <button type="button" class="btn btn-ghost btn-sm" data-action="presets" aria-expanded="false" aria-controls="td-presets-pop">Presets ▾</button>
          <div class="td-pop td-pop-end" id="td-presets-pop" role="dialog" aria-label="Presets salvos" hidden></div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-action="preset-save">Salvar preset</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="export">Exportar</button>
      </div>
    </section>`;
}

function syncMacroInputs() {
  const m = ctx.state.macro;
  $('#td-macro-last').checked  = m.mode === 'last';
  $('#td-macro-range').checked = m.mode === 'range';
  $('#td-macro-days').value = m.mode === 'last' ? m.days : '';
  $('#td-macro-from').value = m.mode === 'range' ? m.from : '';
  $('#td-macro-to').value   = m.mode === 'range' ? m.to : '';
  showError($('#td-macro-error'), '');
}

function readPeriod(mode, daysEl, fromEl, toEl) {
  return mode === 'range'
    ? { mode: 'range', from: fromEl.value, to: toEl.value }
    : { mode: 'last', days: Number(daysEl.value) };
}

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = !msg;
}

function applyMacro() {
  const mode  = $('#td-macro-range').checked ? 'range' : 'last';
  const macro = readPeriod(mode, $('#td-macro-days'), $('#td-macro-from'), $('#td-macro-to'));
  const err = S.validatePeriod(macro);
  if (err) { showError($('#td-macro-error'), err); return; }
  ctx.state = S.applyMacro(ctx.state, macro);
  saveLocal();
  renderAll();
}

function resetMacro() {
  ctx.state = S.resetFilters(ctx.state, ctx.prefs.defaultDays);
  saveLocal();
  renderAll();
}

// ── Indicadores ───────────────────────────────────────────

function renderKpis() {
  const period = S.resolvePeriod(ctx.state.macro, ctx.today);
  const k = kpis(filterEntries(ctx.entries, period), ctx.tasks, period);
  const label = S.periodLabel(ctx.state.macro);
  const item = (title, value) => `
    <div class="stat-card">
      <div class="stat-label">${title}</div>
      <div class="stat-value">${value}</div>
      <div class="stat-sub">${esc(label)}</div>
    </div>`;
  $('.td-kpis').innerHTML =
    item('Horas no período', formatHours(k.totalHours)) +
    item('Média por dia útil', formatHours(k.avgPerWorkday)) +
    item('Pessoas com horas', k.people) +
    item('Tarefas concluídas', k.completed);
  ctx.kpis = { label, rows: [
    ['Horas no período', formatHours(k.totalHours)],
    ['Média por dia útil', formatHours(k.avgPerWorkday)],
    ['Pessoas com horas', k.people],
    ['Tarefas concluídas', k.completed],
  ] };
}

// ── Cartões de gráfico ────────────────────────────────────

function cardHtml(def) {
  const id = esc(def.id);
  return `
    <section class="td-card${def.wide ? ' td-wide' : ''}" data-chart="${id}" aria-labelledby="td-t-${id}">
      <header class="td-card-head">
        <div class="td-card-titles">
          <h2 class="td-card-title" id="td-t-${id}">${esc(def.title)}</h2>
          <span class="td-period"></span>
        </div>
        <div class="td-card-actions td-pop-anchor">
          <button type="button" class="btn btn-ghost btn-sm td-filter-btn" data-action="filters" data-id="${id}"
            aria-expanded="false" aria-controls="td-pop-${id}">
            ${ICON_FILTER} Filtros <span class="td-filter-count"></span>
          </button>
          ${def.builtIn ? '' : `
          <button type="button" class="btn btn-ghost btn-sm btn-icon td-more-btn" data-action="more" data-id="${id}"
            aria-expanded="false" aria-controls="td-menu-${id}" aria-label="Mais ações: ${esc(def.title)}" title="Mais ações">${ICON_MORE}</button>
          <div class="td-pop td-pop-end td-menu" id="td-menu-${id}" role="group" aria-label="Ações do gráfico" hidden>
            <button type="button" class="td-menu-item" data-action="edit" data-id="${id}">Editar</button>
            <button type="button" class="td-menu-item" data-action="duplicate" data-id="${id}">Duplicar</button>
            <button type="button" class="td-menu-item td-menu-danger" data-action="delete" data-id="${id}">Excluir</button>
          </div>`}
          <div class="td-pop td-pop-end td-filter-pop" id="td-pop-${id}" role="dialog" aria-label="Filtros: ${esc(def.title)}" hidden></div>
        </div>
      </header>
      <div class="chart-wrap td-chart"><canvas role="img"></canvas></div>
      <p class="td-empty" hidden>Sem registros no período e filtros escolhidos.</p>
    </section>`;
}

const daysIn = ({ from, to }) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;

// Setor do gráfico "categoria por dia": o escolhido ou o de mais horas no período.
function pickedSector(chart, entries) {
  if (chart.options.sectorId) return chart.options.sectorId;
  const total = new Map();
  entries.filter(e => e.sector !== NONE).forEach(e => total.set(e.sector, (total.get(e.sector) ?? 0) + e.hours));
  return [...total].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ctx.ref.sectors[0]?.id ?? null;
}

const nameIn = (list, id) => list.find(i => i.id === id)?.name ?? id;

function filtersText(def, chart, sectorId, granularity) {
  const parts = [];
  if (def.sectorPick && sectorId) parts.push(`Setor: ${nameIn(ctx.ref.sectors, sectorId)}`);
  const lists = { sectors: ctx.ref.sectors, users: ctx.ref.users, types: ctx.ref.activityTypes, categories: ctx.ref.categories };
  FILTER_GROUPS.forEach(g => {
    const vals = chart.filters[g.key];
    if (!vals?.length || (def.sectorPick && g.key === 'sectors')) return;
    parts.push(`${g.label}: ${vals.map(v => (lists[g.key] ? nameIn(lists[g.key], v) : v)).join(', ')}`);
  });
  if (isTimeChart(def) && granularity !== 'day') parts.push(`Agrupado por ${GRANULARITY[granularity].toLowerCase()}`);
  return parts.join(' · ');
}

function renderChart(def) {
  const card = cardOf(def.id);
  if (!card) return;
  const chart     = S.chartOf(ctx.state, def.id);
  const periodDef = S.chartPeriodDef(ctx.state, def.id);
  const period    = S.resolvePeriod(periodDef, ctx.today);
  const inPeriod  = filterEntries(ctx.entries, period);

  const filters = { ...chart.filters };
  let title = def.title, sectorId = null;
  if (def.sectorPick) {
    sectorId = pickedSector(chart, inPeriod);
    filters.sectors = sectorId ? [sectorId] : [];
    if (sectorId) title += ` — ${nameIn(ctx.ref.sectors, sectorId)}`;
  }
  const granularity = chart.options.granularity ?? (daysIn(period) > 62 ? 'week' : 'day');
  const entries = filterEntries(inPeriod, filters);
  const model = chartModel(def, entries, period, ctx.ref, { granularity });

  const own = !!chart.period;
  const label = S.periodLabel(periodDef);
  card.querySelector('.td-card-title').textContent = title;
  const chip = card.querySelector('.td-period');
  chip.textContent = label;
  chip.classList.toggle('is-own', own);
  chip.title = own ? 'Período próprio deste gráfico' : 'Período geral';
  const count = S.activeFilterCount(chart);
  card.querySelector('.td-filter-count').textContent = count ? String(count) : '';
  card.querySelector('.td-filter-btn').setAttribute('aria-label',
    `Filtros: ${def.title}${count ? ` (${count} em uso)` : ''}`);

  const empty = modelIsEmpty(model);
  card.querySelector('.td-empty').hidden = !empty;

  // Altura: barras horizontais crescem com a quantidade de itens
  const wrap = card.querySelector('.td-chart');
  const rows = model.labels.length;
  wrap.style.height = model.kind === 'bar' && model.horizontal
    ? `${Math.max(220, rows * 30 + 70)}px`
    : (def.wide ? '300px' : '280px');

  const canvas = card.querySelector('canvas');
  canvas.setAttribute('aria-label', `${title}, ${label}${empty ? ': sem registros' : ''}`);
  renderChartModel(canvas, model);

  const text = filtersText(def, chart, sectorId, granularity);
  ctx.models.set(def.id, { title, periodLabel: label, filtersText: text, model, canvas });
}

// ── Painel de filtros de um gráfico ───────────────────────

function filterPanelHtml(def) {
  const chart = S.chartOf(ctx.state, def.id);
  const p  = chart.period;
  const f  = `f-${def.id}`;
  const fx = esc(f);
  const lists = {
    sectors:    ctx.ref.sectors.map(s => [s.id, s.name]),
    users:      ctx.ref.users.filter(u => !u.external).map(u => [u.id, u.name]),   // responsáveis: só usuários do sistema
    types:      ctx.ref.activityTypes.map(a => [a.id, a.name]),
    categories: ctx.ref.categories.map(c => [c.id, c.name]),
    statuses:   STATUSES.map(s => [s, s]),
  };
  const group = g => `
    <fieldset class="td-fgroup">
      <legend class="td-flabel">${g.label}</legend>
      <div class="td-checks">
        ${lists[g.key].map(([value, name]) => `
          <label class="td-check"><input type="checkbox" name="${fx}-${g.key}" value="${esc(value)}"
            ${chart.filters[g.key].includes(value) ? 'checked' : ''} /> ${esc(name)}</label>`).join('')}
      </div>
    </fieldset>`;

  const sectorNow = def.sectorPick ? pickedSector(chart, filterEntries(ctx.entries, S.chartPeriod(ctx.state, def.id, ctx.today))) : null;
  const gran = chart.options.granularity ?? '';

  return `
    <div class="td-pop-head">
      <span class="td-pop-title">Filtros deste gráfico</span>
    </div>
    <fieldset class="td-fgroup">
      <legend class="td-flabel">Período</legend>
      <label class="td-radio"><input type="radio" name="${fx}-pmode" id="${fx}-pfollow" value="follow" ${!p ? 'checked' : ''} />
        Seguir o período geral (${esc(S.periodLabel(ctx.state.macro))})</label>
      <label class="td-radio"><input type="radio" name="${fx}-pmode" id="${fx}-plast" value="last" ${p?.mode === 'last' ? 'checked' : ''} />
        Últimos <input type="number" class="form-input td-days" id="${fx}-days" min="1" max="366" step="1"
          value="${p?.mode === 'last' ? p.days : ''}" aria-label="Quantidade de dias" /> dias</label>
      <label class="td-radio td-radio-wrap"><input type="radio" name="${fx}-pmode" id="${fx}-prange" value="range" ${p?.mode === 'range' ? 'checked' : ''} />
        De <input type="date" class="form-input td-date" id="${fx}-from" value="${p?.mode === 'range' ? p.from : ''}" aria-label="Período: de" />
        até <input type="date" class="form-input td-date" id="${fx}-to" value="${p?.mode === 'range' ? p.to : ''}" aria-label="Período: até" /></label>
    </fieldset>
    ${def.sectorPick ? `
      <div class="td-fgroup">
        <label class="td-flabel" for="${fx}-sector">Setor do gráfico</label>
        <select class="form-select" id="${fx}-sector">
          ${ctx.ref.sectors.map(s => `<option value="${esc(s.id)}" ${s.id === sectorNow ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>` : ''}
    ${isTimeChart(def) ? `
      <div class="td-fgroup">
        <label class="td-flabel" for="${fx}-gran">Agrupar por</label>
        <select class="form-select" id="${fx}-gran">
          <option value="" ${!gran ? 'selected' : ''}>Automático (dia; semana acima de 62 dias)</option>
          ${Object.entries(GRANULARITY).map(([v, l]) => `<option value="${v}" ${gran === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>` : ''}
    ${FILTER_GROUPS.filter(g => !(def.sectorPick && g.key === 'sectors')).map(group).join('')}
    <p class="td-error" role="alert" hidden></p>
    <div class="td-pop-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-action="filter-clear" data-id="${esc(def.id)}">Limpar</button>
      <button type="button" class="btn btn-primary btn-sm" data-action="filter-apply" data-id="${esc(def.id)}">Aplicar</button>
    </div>`;
}

function openFilters(def, button) {
  const panel = cardOf(def.id).querySelector('.td-filter-pop');
  if (!panel.hidden) { closePopover(); return; }
  panel.innerHTML = filterPanelHtml(def);
  openPopover(button, panel);
}

function applyChartFilters(def) {
  const panel = cardOf(def.id).querySelector('.td-filter-pop');
  const f = `f-${def.id}`;
  const byId = suffix => panel.querySelector(`[id="${attr(f + suffix)}"]`);
  const mode = panel.querySelector(`input[name="${attr(f)}-pmode"]:checked`)?.value ?? 'follow';
  const period = mode === 'follow' ? null : readPeriod(mode, byId('-days'), byId('-from'), byId('-to'));
  const err = period ? S.validatePeriod(period) : null;
  if (err) { showError(panel.querySelector('.td-error'), err); return; }

  const filters = {};
  FILTER_GROUPS.forEach(g => {
    filters[g.key] = [...panel.querySelectorAll(`input[name="${attr(f)}-${g.key}"]:checked`)].map(i => i.value);
  });
  const options = {};
  if (def.sectorPick) options.sectorId = byId('-sector').value || undefined;
  if (isTimeChart(def)) options.granularity = byId('-gran').value || undefined;

  ctx.state = S.setChart(ctx.state, def.id, { period, filters, options });
  saveLocal();
  closePopover();
  renderChart(def);
}

function clearChartFilters(def) {
  ctx.state = S.clearChart(ctx.state, def.id);
  saveLocal();
  closePopover();
  renderChart(def);
}

// ── Gráficos personalizados ───────────────────────────────

function renderCustomGrid() {
  const grid = $('#td-custom-grid');
  destroyCharts(grid);
  grid.innerHTML = ctx.custom.length
    ? ctx.custom.map(cardHtml).join('')
    : `<div class="td-custom-empty">Nenhum gráfico personalizado ainda. Use <strong>+ Novo gráfico</strong> para montar um de pizza ou de barras.</div>`;
  ctx.custom.forEach(renderChart);
  [...ctx.models.keys()].forEach(id => { if (!defById(id)) ctx.models.delete(id); });
}

async function persistCustom() {
  await saveTeamDashboardPrefs({ customCharts: ctx.custom });
  ctx.prefs.customCharts = ctx.custom;
}

function builderHtml(def) {
  const d = def ?? { kind: 'pie', dim: 'sector', measure: 'hours', axis: 'time' };
  const dimOptions = (selected, withNone = false) =>
    (withNone ? `<option value="" ${!selected ? 'selected' : ''}>Não empilhar</option>` : '') +
    Object.entries(DIM_LABELS).map(([v, l]) => `<option value="${v}" ${selected === v ? 'selected' : ''}>${l}</option>`).join('');
  return `
    <div class="tc-topbar">
      <div class="tc-topbar-left"><span class="tc-section-title" id="tb-title">${def ? 'Editar gráfico' : 'Novo gráfico'}</span></div>
      <div class="tc-topbar-right"><button type="button" class="tc-icon-btn" id="tb-close" aria-label="Fechar" title="Fechar">✕</button></div>
    </div>
    <div class="tc-body tc-body-single">
      <div class="tc-main td-builder">
        <div class="td-builder-form">
          <div class="form-group">
            <label class="form-label req" for="tb-name">Título</label>
            <input type="text" class="form-input" id="tb-name" maxlength="80" value="${esc(def?.title ?? '')}" />
          </div>
          <fieldset class="form-group td-fgroup">
            <legend class="form-label">Tipo</legend>
            <div class="td-inline">
              <label class="td-radio"><input type="radio" name="tb-kind" value="pie" ${d.kind === 'pie' ? 'checked' : ''} /> Pizza</label>
              <label class="td-radio"><input type="radio" name="tb-kind" value="bar" ${d.kind === 'bar' ? 'checked' : ''} /> Barras</label>
            </div>
          </fieldset>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="tb-measure">Medida</label>
              <select class="form-select" id="tb-measure">
                <option value="hours" ${d.measure !== 'tasks' ? 'selected' : ''}>Horas</option>
                <option value="tasks" ${d.measure === 'tasks' ? 'selected' : ''}>Nº de tarefas</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="tb-dim">Agrupar por</label>
              <select class="form-select" id="tb-dim">${dimOptions(d.dim)}</select>
            </div>
          </div>
          <div id="tb-bar-opts">
            <fieldset class="form-group td-fgroup">
              <legend class="form-label">Eixo das barras</legend>
              <div class="td-inline">
                <label class="td-radio"><input type="radio" name="tb-axis" value="time" ${d.axis !== 'dim' ? 'checked' : ''} /> Linha do tempo (por dia)</label>
                <label class="td-radio"><input type="radio" name="tb-axis" value="dim" ${d.axis === 'dim' ? 'checked' : ''} /> Pelo agrupamento</label>
              </div>
            </fieldset>
            <div class="form-row" id="tb-dim-opts">
              <div class="form-group">
                <label class="form-label" for="tb-stack">Empilhar por</label>
                <select class="form-select" id="tb-stack">${dimOptions(d.stackDim ?? '', true)}</select>
              </div>
              <label class="form-group td-check td-check-inline"><input type="checkbox" id="tb-horizontal" ${d.horizontal ? 'checked' : ''} /> Barras deitadas</label>
            </div>
          </div>
          <p class="form-hint">A prévia usa o período geral (${esc(S.periodLabel(ctx.state.macro))}). Depois de criado, o gráfico tem o próprio filtro, como os demais.</p>
          <p class="td-error" id="tb-error" role="alert" hidden></p>
        </div>
        <div class="td-builder-preview">
          <div class="chart-wrap" style="height:260px"><canvas id="tb-preview" role="img" aria-label="Prévia do gráfico"></canvas></div>
        </div>
      </div>
    </div>
    <div class="tc-footer">
      <button type="button" class="tc-btn" id="tb-cancel">Cancelar</button>
      <button type="button" class="tc-btn tc-btn-primary" id="tb-save">Salvar</button>
    </div>`;
}

function openBuilder(existing = null) {
  closePopover({ restoreFocus: false });
  openShell(builderHtml(existing), 'td-builder-modal', { labelledBy: 'tb-title' });
  const m = document.getElementById('_modal');
  const q = sel => m.querySelector(sel);

  const read = () => ({
    id: existing?.id,
    title: q('#tb-name').value,
    kind: q('input[name="tb-kind"]:checked')?.value,
    measure: q('#tb-measure').value,
    dim: q('#tb-dim').value,
    axis: q('input[name="tb-axis"]:checked')?.value,
    stackDim: q('#tb-stack').value || null,
    horizontal: q('#tb-horizontal').checked,
  });

  const preview = () => {
    const raw = read();
    q('#tb-bar-opts').hidden = raw.kind !== 'bar';
    q('#tb-dim-opts').hidden = raw.axis !== 'dim';
    const def = customDef(raw);
    const period = S.resolvePeriod(ctx.state.macro, ctx.today);
    const days = daysIn(period);
    renderChartModel(q('#tb-preview'),
      chartModel(def, filterEntries(ctx.entries, period), period, ctx.ref, { granularity: days > 62 ? 'week' : 'day' }));
  };

  m.addEventListener('change', preview);
  q('#tb-close').onclick  = closeModal;
  q('#tb-cancel').onclick = closeModal;
  q('#tb-save').onclick = async () => {
    const raw = read();
    if (!raw.title.trim()) { showError(q('#tb-error'), 'Informe o título do gráfico.'); q('#tb-name').focus(); return; }
    const def = customDef({ ...raw, id: existing?.id ?? generateId('cc') });
    const before = ctx.custom;
    ctx.custom = existing ? ctx.custom.map(c => (c.id === def.id ? def : c)) : [...ctx.custom, def];
    q('#tb-save').disabled = true;
    try {
      await persistCustom();
    } catch (err) {
      ctx.custom = before;
      q('#tb-save').disabled = false;
      showToast(`Não foi possível salvar o gráfico: ${esc(err.message)}`, 'error');
      return;
    }
    closeModal();
    renderCustomGrid();
    showToast(existing ? 'Gráfico atualizado.' : 'Gráfico criado.', 'success');
  };
  preview();
  q('#tb-name').focus();
}

async function duplicateChart(def) {
  closePopover({ restoreFocus: false });
  const copy = { ...def, id: generateId('cc'), title: `${def.title} (cópia)` };
  const at = ctx.custom.findIndex(c => c.id === def.id);
  const before = ctx.custom;
  ctx.custom = [...ctx.custom.slice(0, at + 1), copy, ...ctx.custom.slice(at + 1)];
  try {
    await persistCustom();
  } catch (err) {
    ctx.custom = before;
    showToast(`Não foi possível duplicar: ${esc(err.message)}`, 'error');
    return;
  }
  ctx.state = S.setChart(ctx.state, copy.id, S.chartOf(ctx.state, def.id));
  saveLocal();
  renderCustomGrid();
  showToast('Gráfico duplicado.', 'success');
}

async function deleteChart(def) {
  closePopover({ restoreFocus: false });
  const ok = await openConfirm({
    title: 'Excluir gráfico',
    message: `Excluir o gráfico <strong>${esc(def.title)}</strong>? Esta ação não pode ser desfeita.`,
    confirmLabel: 'Excluir',
    danger: true,
  });
  if (!ok) return;
  const before = ctx.custom;
  ctx.custom = ctx.custom.filter(c => c.id !== def.id);
  try {
    await persistCustom();
  } catch (err) {
    ctx.custom = before;
    showToast(`Não foi possível excluir: ${esc(err.message)}`, 'error');
    return;
  }
  ctx.state = S.removeChart(ctx.state, def.id);
  saveLocal();
  renderCustomGrid();
  showToast('Gráfico excluído.', 'success');
}

// ── Presets ───────────────────────────────────────────────

function presetsPanelHtml() {
  const list = ctx.prefs.presets ?? [];
  if (!list.length) return '<p class="td-pop-empty">Nenhum preset salvo. Use <strong>Salvar preset</strong> para guardar as configurações atuais.</p>';
  return `
    <ul class="td-preset-list">
      ${list.map(p => `
        <li class="td-preset">
          <div class="td-preset-info">
            <span class="td-preset-name">${esc(p.name)}</span>
            <span class="td-preset-date">${esc(formatDatetime(p.savedAt))}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="preset-load" data-id="${esc(p.id)}" aria-label="Carregar o preset ${esc(p.name)}">Carregar</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="preset-delete" data-id="${esc(p.id)}" aria-label="Excluir o preset ${esc(p.name)}">Excluir</button>
        </li>`).join('')}
    </ul>`;
}

function openPresets(button) {
  const panel = $('#td-presets-pop');
  if (!panel.hidden) { closePopover(); return; }
  panel.innerHTML = presetsPanelHtml();
  openPopover(button, panel);
}

async function persistPresets(presets) {
  await saveTeamDashboardPrefs({ presets });
  ctx.prefs.presets = presets;
}

function openSavePreset() {
  closePopover({ restoreFocus: false });
  openShell(`
    <div class="tc-topbar">
      <div class="tc-topbar-left"><span class="tc-section-title" id="tp-title">Salvar preset</span></div>
      <div class="tc-topbar-right"><button type="button" class="tc-icon-btn" id="tp-close" aria-label="Fechar" title="Fechar">✕</button></div>
    </div>
    <div class="tc-body tc-body-single">
      <div class="tc-main">
        <p class="form-hint td-preset-hint">Guarda o período geral, os filtros de cada gráfico e os gráficos personalizados.</p>
        <div class="form-group">
          <label class="form-label req" for="tp-name">Nome do preset</label>
          <input type="text" class="form-input" id="tp-name" maxlength="60" />
        </div>
        <p class="td-error" id="tp-error" role="alert" hidden></p>
      </div>
    </div>
    <div class="tc-footer">
      <button type="button" class="tc-btn" id="tp-cancel">Cancelar</button>
      <button type="button" class="tc-btn tc-btn-primary" id="tp-save">Salvar</button>
    </div>`, 'td-preset-modal', { labelledBy: 'tp-title' });

  const q = sel => document.querySelector(`#_modal ${sel}`);
  q('#tp-close').onclick  = closeModal;
  q('#tp-cancel').onclick = closeModal;
  q('#tp-name').addEventListener('keydown', e => { if (e.key === 'Enter') q('#tp-save').click(); });
  q('#tp-save').onclick = async () => {
    const name = q('#tp-name').value.trim();
    if (!name) { showError(q('#tp-error'), 'Informe um nome para o preset.'); return; }
    const presets  = ctx.prefs.presets ?? [];
    const existing = presets.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      const ok = await openConfirm({
        title: 'Substituir preset',
        message: `Já existe um preset chamado <strong>${esc(existing.name)}</strong>. Substituir pelas configurações atuais?`,
        confirmLabel: 'Substituir',
      });
      if (!ok) return;
    }
    const preset = {
      id: existing?.id ?? generateId('pr'), name, savedAt: new Date().toISOString(),
      state: ctx.state, customCharts: ctx.custom,
    };
    try {
      await persistPresets(existing ? presets.map(p => (p.id === existing.id ? preset : p)) : [...presets, preset]);
    } catch (err) {
      showToast(`Não foi possível salvar o preset: ${esc(err.message)}`, 'error');
      return;
    }
    closeModal();
    showToast(`Preset "${esc(name)}" salvo.`, 'success');
  };
  q('#tp-name').focus();
}

async function loadPreset(id) {
  closePopover({ restoreFocus: false });
  const preset = ctx.prefs.presets.find(p => p.id === id);
  if (!preset) return;
  const ok = await openConfirm({
    title: 'Carregar preset',
    message: `Carregar <strong>${esc(preset.name)}</strong>? O período, os filtros e os gráficos personalizados atuais serão substituídos.`,
    confirmLabel: 'Carregar',
  });
  if (!ok) return;
  if (!S.isValidState(preset.state)) { showToast('Este preset está corrompido e não pode ser carregado.', 'error'); return; }

  const before = ctx.custom;
  ctx.custom = (preset.customCharts ?? []).map(customDef);
  try {
    await persistCustom();
  } catch (err) {
    ctx.custom = before;
    showToast(`Não foi possível carregar o preset: ${esc(err.message)}`, 'error');
    return;
  }
  ctx.state = preset.state;
  saveLocal();
  renderAll();
  showToast(`Preset "${esc(preset.name)}" carregado.`, 'success');
}

async function deletePreset(id) {
  closePopover({ restoreFocus: false });
  const preset = ctx.prefs.presets.find(p => p.id === id);
  if (!preset) return;
  const ok = await openConfirm({
    title: 'Excluir preset',
    message: `Excluir o preset <strong>${esc(preset.name)}</strong>?`,
    confirmLabel: 'Excluir',
    danger: true,
  });
  if (!ok) return;
  try {
    await persistPresets(ctx.prefs.presets.filter(p => p.id !== id));
  } catch (err) {
    showToast(`Não foi possível excluir o preset: ${esc(err.message)}`, 'error');
    return;
  }
  showToast(`Preset "${esc(preset.name)}" excluído.`, 'success');
}

// ── Exportar ──────────────────────────────────────────────

function openExport() {
  closePopover({ restoreFocus: false });
  const items = [
    { id: 'kpis', title: 'Indicadores' },
    ...allDefs().map(d => ({ id: d.id, title: ctx.models.get(d.id)?.title ?? d.title })),
  ];
  openShell(`
    <div class="tc-topbar">
      <div class="tc-topbar-left"><span class="tc-section-title" id="te-title">Exportar dashboard</span></div>
      <div class="tc-topbar-right"><button type="button" class="tc-icon-btn" id="te-close" aria-label="Fechar" title="Fechar">✕</button></div>
    </div>
    <div class="tc-body tc-body-single">
      <div class="tc-main td-export">
        <fieldset class="form-group td-fgroup">
          <legend class="form-label">O que exportar</legend>
          <label class="td-radio"><input type="radio" name="te-scope" value="all" checked /> Todos os gráficos</label>
          <label class="td-radio"><input type="radio" name="te-scope" value="pick" /> Selecionar gráficos</label>
          <div class="td-checks td-export-list" id="te-list">
            ${items.map(i => `<label class="td-check"><input type="checkbox" name="te-item" value="${esc(i.id)}" disabled /> ${esc(i.title)}</label>`).join('')}
          </div>
        </fieldset>
        <fieldset class="form-group td-fgroup">
          <legend class="form-label">Formato</legend>
          <div class="td-inline">
            <label class="td-radio"><input type="radio" name="te-format" value="pdf" checked /> PDF</label>
            <label class="td-radio"><input type="radio" name="te-format" value="xlsx" /> Excel</label>
          </div>
        </fieldset>
        <p class="td-error" id="te-error" role="alert" hidden></p>
      </div>
    </div>
    <div class="tc-footer">
      <button type="button" class="tc-btn" id="te-cancel">Cancelar</button>
      <button type="button" class="tc-btn tc-btn-primary" id="te-go">Exportar</button>
    </div>`, 'td-export-modal', { labelledBy: 'te-title' });

  const m = document.getElementById('_modal');
  const q = sel => m.querySelector(sel);
  const boxes = () => [...m.querySelectorAll('input[name="te-item"]')];
  m.addEventListener('change', e => {
    if (e.target.name !== 'te-scope') return;
    const pick = e.target.value === 'pick';
    boxes().forEach(b => { b.disabled = !pick; });
  });
  q('#te-close').onclick  = closeModal;
  q('#te-cancel').onclick = closeModal;
  q('#te-go').onclick = async () => {
    const pick = q('input[name="te-scope"]:checked').value === 'pick';
    const ids = pick ? boxes().filter(b => b.checked).map(b => b.value) : items.map(i => i.id);
    if (!ids.length) { showError(q('#te-error'), 'Selecione ao menos um gráfico.'); return; }
    const format = q('input[name="te-format"]:checked').value;

    const go = q('#te-go');
    go.disabled = true;
    go.textContent = 'Gerando...';
    try {
      const { exportDashboard } = await import('./team-export.js');
      await exportDashboard(format, {
        macroLabel: S.periodLabel(ctx.state.macro),
        generatedAt: new Date(),
        day: ctx.today,
        kpis: ids.includes('kpis') ? ctx.kpis.rows : null,
        charts: ids.filter(id => id !== 'kpis').map(id => ctx.models.get(id)).filter(Boolean),
      });
      closeModal();
      showToast(format === 'pdf' ? 'PDF gerado.' : 'Planilha do Excel gerada.', 'success');
    } catch (err) {
      console.error('[dashboard-equipe] exportar', err);
      go.disabled = false;
      go.textContent = 'Exportar';
      showToast(`Não foi possível exportar: ${esc(err.message)}`, 'error');
    }
  };
}

// ── Eventos ───────────────────────────────────────────────

function onInput(e) {
  // Digitar em "Últimos N dias" ou nas datas marca a opção correspondente
  const t = e.target;
  if (t.id === 'td-macro-days') $('#td-macro-last').checked = true;
  if (t.id === 'td-macro-from' || t.id === 'td-macro-to') $('#td-macro-range').checked = true;
  const pop = t.closest('.td-filter-pop');
  if (pop && t.type !== 'checkbox' && t.type !== 'radio') {
    const suffix = t.id.endsWith('-days') ? 'plast' : (t.id.endsWith('-from') || t.id.endsWith('-to')) ? 'prange' : null;
    const radio = suffix && pop.querySelector(`[id="${attr(t.id.replace(/-(days|from|to)$/, '-' + suffix))}"]`);
    if (radio) radio.checked = true;
  }
}

function onClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn || !ctx) return;
  const def = btn.dataset.id ? defById(btn.dataset.id) : null;

  switch (btn.dataset.action) {
    case 'macro-apply':    applyMacro(); break;
    case 'macro-reset':    resetMacro(); break;
    case 'filters':        if (def) openFilters(def, btn); break;
    case 'filter-apply':   if (def) applyChartFilters(def); break;
    case 'filter-clear':   if (def) clearChartFilters(def); break;
    case 'more':           if (def) togglePopover(btn, cardOf(def.id).querySelector('.td-menu')); break;
    case 'edit':           if (def) openBuilder(def); break;
    case 'duplicate':      if (def) duplicateChart(def); break;
    case 'delete':         if (def) deleteChart(def); break;
    case 'new-chart':      openBuilder(); break;
    case 'presets':        openPresets(btn); break;
    case 'preset-save':    openSavePreset(); break;
    case 'preset-load':    loadPreset(btn.dataset.id); break;
    case 'preset-delete':  deletePreset(btn.dataset.id); break;
    case 'export':         openExport(); break;
  }
}
