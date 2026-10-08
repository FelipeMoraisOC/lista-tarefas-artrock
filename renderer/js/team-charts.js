// ── Gráficos da Dashboard Equipe — definições e modelos ───
//
// Os gráficos padrão e os personalizados usam a mesma definição:
//   { id, title, kind: 'pie'|'bar', measure: 'hours'|'tasks',
//     dim,                     // agrupar por (setor, pessoa, categoria…)
//     axis: 'time'|'dim',      // barras: linha do tempo ou pelo agrupamento
//     stackDim,                // barras pelo agrupamento: empilhar por (opcional)
//     horizontal, limit, wide, sectorPick }
// `chartModel()` transforma definição + linhas filtradas em um modelo pronto
// para desenhar (components/chart.js) e exportar (views/team-export.js).

import { aggregate, keyLabel, bucketLabel, NONE, OTHER } from './team-hours.js';
import { PALETTE, OTHER_COLOR } from './components/chart.js';

export const NONE_COLOR = '#B8B8B8';

export const DIM_LABELS = {
  sector: 'Setor', user: 'Pessoa (responsável)', requester: 'Solicitante',
  activityType: 'Tipo de atividade', category: 'Categoria', status: 'Status', priority: 'Prioridade',
};

export const STATUSES   = ['Para Fazer', 'Em Andamento', 'Concluído'];
export const PRIORITIES = ['Alta', 'Média', 'Baixa'];

export const DEFAULT_CHARTS = [
  { id: 'setor-dia',  title: 'Horas por dia por setor', kind: 'bar', axis: 'time', dim: 'sector', wide: true },
  { id: 'setor',      title: 'Horas por setor', kind: 'pie', dim: 'sector' },
  { id: 'tipo',       title: 'Horas por tipo de atividade', kind: 'pie', dim: 'activityType' },
  { id: 'cat-dia',    title: 'Horas por categoria por dia', kind: 'bar', axis: 'time', dim: 'category', wide: true, sectorPick: true },
  { id: 'pessoa',     title: 'Horas por pessoa', kind: 'bar', axis: 'dim', dim: 'user', stackDim: 'sector', horizontal: true },
  { id: 'ranking-cat', title: 'Ranking de categorias (10 mais)', kind: 'bar', axis: 'dim', dim: 'category', horizontal: true, limit: 10, topOnly: true },
].map(d => ({ measure: 'hours', ...d, builtIn: true }));

export const isTimeChart = def => def.kind === 'bar' && def.axis === 'time';

// Normaliza uma definição personalizada vinda do construtor ou da conta.
export function customDef(raw) {
  const kind = raw.kind === 'pie' ? 'pie' : 'bar';
  const dim  = DIM_LABELS[raw.dim] ? raw.dim : 'sector';
  const def  = {
    id: raw.id, title: String(raw.title ?? '').trim() || 'Gráfico sem título',
    kind, dim, measure: raw.measure === 'tasks' ? 'tasks' : 'hours',
  };
  if (kind === 'bar') {
    def.axis = raw.axis === 'dim' ? 'dim' : 'time';
    if (def.axis === 'dim') {
      if (DIM_LABELS[raw.stackDim] && raw.stackDim !== dim) def.stackDim = raw.stackDim;
      def.horizontal = !!raw.horizontal;
    }
  }
  return def;
}

// Ordem do cadastro de cada dimensão (define as cores: a mesma ordem, as mesmas cores).
function registryOrder(dim, ref) {
  switch (dim) {
    case 'sector':       return ref.sectors.map(s => s.id);
    case 'user':
    case 'requester':    return ref.users.map(u => u.id);
    case 'activityType': return ref.activityTypes.map(a => a.id);
    case 'category':     return ref.categories.map(c => c.id);
    case 'status':       return STATUSES;
    case 'priority':     return PRIORITIES;
    default:             return [];
  }
}

export function colorsFor(dim, keys, ref) {
  const order = registryOrder(dim, ref);
  const rank  = k => { const i = order.indexOf(k); return i === -1 ? Infinity : i; };
  const real  = keys.filter(k => k !== OTHER && k !== NONE && k !== 'total').sort((a, b) => rank(a) - rank(b));
  const color = new Map(real.map((k, i) => [k, PALETTE[i % PALETTE.length]]));
  return keys.map(k => (k === OTHER ? OTHER_COLOR : k === NONE ? NONE_COLOR : color.get(k) ?? PALETTE[0]));
}

// def + linhas já filtradas + período → modelo para desenhar/exportar.
// { kind, unit, labels, series: [{ key, label, data, color }], colors (pizza), stacked, horizontal }
export function chartModel(def, entries, { from, to }, ref, { granularity = 'day' } = {}) {
  const unit = def.measure === 'tasks' ? 'tasks' : 'hours';

  if (def.kind === 'pie') {
    const r = aggregate(entries, { x: def.dim, measure: unit, limit: def.limit ?? 7 });
    return {
      kind: 'pie', unit,
      labels: r.xKeys.map(k => keyLabel(def.dim, k, ref)),
      series: [{ key: 'total', label: 'Total', data: r.series[0].data, color: PALETTE[0] }],
      colors: colorsFor(def.dim, r.xKeys, ref),
    };
  }

  if (def.axis === 'time') {
    const r = aggregate(entries, { x: 'time', granularity, seriesDim: def.dim, measure: unit, from, to, limit: 7 });
    const colors = colorsFor(def.dim, r.series.map(s => s.key), ref);
    return {
      kind: 'bar', unit, stacked: true, horizontal: false,
      labels: r.xKeys.map(k => bucketLabel(k, granularity)),
      series: r.series.map((s, i) => ({ ...s, label: keyLabel(def.dim, s.key, ref), color: colors[i] })),
    };
  }

  const r = aggregate(entries, { x: def.dim, seriesDim: def.stackDim ?? null, measure: unit, limit: def.stackDim ? 7 : (def.limit ?? 15) });
  if (def.topOnly && r.xKeys.at(-1) === OTHER) {   // ranking: só os primeiros, sem a barra "Outros"
    r.xKeys = r.xKeys.slice(0, -1);
    r.series.forEach(s => { s.data = s.data.slice(0, -1); });
  }
  const colors = def.stackDim ? colorsFor(def.stackDim, r.series.map(s => s.key), ref) : [PALETTE[0]];
  return {
    kind: 'bar', unit, stacked: !!def.stackDim, horizontal: !!def.horizontal,
    labels: r.xKeys.map(k => keyLabel(def.dim, k, ref)),
    series: r.series.map((s, i) => ({
      ...s, label: def.stackDim ? keyLabel(def.stackDim, s.key, ref) : (unit === 'tasks' ? 'Tarefas' : 'Horas'),
      color: colors[i],
    })),
  };
}

export const modelIsEmpty = model => !model.series.some(s => s.data.some(v => v > 0));
