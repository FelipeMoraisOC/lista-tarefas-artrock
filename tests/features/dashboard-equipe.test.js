// Funcionalidade: Dashboard Equipe (somente setor Admin) — para onde vai o
// tempo da equipe. Os gráficos são conferidos pelo que é entregue ao Chart.js
// (um Chart falso guarda a configuração de cada gráfico desenhado).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { __doc, __seed } from 'firebase/firestore';
import { initTeamDashboard } from '../../renderer/js/views/team-dashboard.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import { mountAppShell, $, $$, click, typeInto, choose, check, text, modal, waitFor, lastToast, pressKey } from '../helpers/dom.js';

// Bibliotecas de exportação falsas: registram o que seria gerado
const exported = vi.hoisted(() => ({ pdf: [], sheets: [], images: 0 }));

vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor(opts) {
      exported.pdf.push(['new', opts]);
      this.internal = { pageSize: { getWidth: () => 297, getHeight: () => 210 } };
      for (const m of ['setFont', 'setFontSize', 'setTextColor', 'text', 'addImage', 'addPage']) {
        this[m] = (...args) => { exported.pdf.push([m, ...args]); return this; };
      }
    }
    output() { return new Blob(['%PDF']); }
  },
}));

vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      addWorksheet(name) {
        const ws = { name, rows: [], addRow(r) { this.rows.push(r); return {}; }, addImage() { exported.images++; } };
        exported.sheets.push(ws);
        return ws;
      }
      addImage() { return 1; }
      get xlsx() { return { writeBuffer: async () => new ArrayBuffer(8) }; }
    },
  },
}));

class FakeChart {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    FakeChart.instances.push(this);
  }
  destroy() { this.destroyed = true; }
}

const NOW = new Date(2026, 9, 7, 12, 0);   // 07/10/2026, meio-dia (horário local)
const admin = USERS.admin;

// Horas registradas por dia (como o timer grava)
const TASKS = () => [
  makeTask({ id: 't1', hoursInvested: 3, dailyHours: { '2026-10-06': 2, '2026-10-07': 1 } }),                       // Ana — T.I — bug
  makeTask({ id: 't2', hoursInvested: 4, dailyHours: { '2026-10-05': 4 }, responsibleId: USERS.sales.id,
    activityTypeId: 'at-venda', categoryId: 'c-cliente', status: 'Concluído', endDate: '2026-10-05' }),               // Carla — Vendas
  makeTask({ id: 't3', hoursInvested: 5, dailyHours: { '2026-09-10': 5 }, categoryId: 'c-feature' }),                // Ana — T.I — fora dos 14 dias
  makeTask({ id: 't4', hoursInvested: 1.5, dailyHours: { '2026-10-01': 1.5 }, responsibleId: USERS.manager.id,
    activityTypeId: 'at-gestao', categoryId: 'c-okr' }),                                                             // Eva — Gestão
];

let main;

async function open({ tasks = TASKS(), as = admin, prefs } = {}) {
  seedWorld({ tasks, users: Object.values(USERS).map(u => (u.id === as.id && prefs ? { ...u, teamDashboard: prefs } : u)) });
  signInAs(as);
  main = mountAppShell();
  await initTeamDashboard(main);
}

// Reabre a tela (ex.: voltou do menu) sem apagar o banco nem o aparelho
async function reopen() {
  main = mountAppShell();
  await initTeamDashboard(main);
}

const card     = id => $(`[data-chart="${id}"]`, main);
const chart    = id => FakeChart.instances.filter(c => !c.destroyed && card(id)?.contains(c.canvas)).at(-1);
const labels   = id => chart(id).config.data.labels;
const dataOf   = (id, i = 0) => chart(id).config.data.datasets[i].data;
const series   = id => chart(id).config.data.datasets.map(d => d.label);
const kpi      = label => text($$('.td-kpis .stat-card', main).find(c => text($('.stat-label', c)) === label)?.querySelector('.stat-value'));
const periodOf = id => text($('.td-period', card(id)));

function openFilters(id) {
  click($('[data-action="filters"]', card(id)));
  return $('.td-filter-pop', card(id));
}
const box = (panel, name, value) => $(`input[name$="-${name}"][value="${value}"]`, panel);

function setMacro({ days, from, to }) {
  if (days !== undefined) {
    check($('#td-macro-last', main));
    typeInto($('#td-macro-days', main), String(days));
  } else {
    check($('#td-macro-range', main));
    typeInto($('#td-macro-from', main), from);
    typeInto($('#td-macro-to', main), to);
  }
  click($('[data-action="macro-apply"]', main));
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  FakeChart.instances = [];
  window.Chart = FakeChart;
});

afterEach(() => {
  delete window.Chart;
});

describe('Dashboard Equipe — período padrão e indicadores', () => {
  it('abre nos últimos 14 dias, com os indicadores do período', async () => {
    await open();
    expect($('#td-macro-days', main).value).toBe('14');
    expect(kpi('Horas no período')).toBe('8,5h');           // 3 + 4 + 1,5 (a de 5h é de setembro)
    expect(kpi('Pessoas com horas')).toBe('3');
    expect(kpi('Tarefas concluídas')).toBe('1');
    expect(kpi('Média por dia útil')).toBe('0,85h');        // 8,5h / 10 dias úteis
  });

  it('o PRESET Dashboard Equipe (Configurações) define o período inicial', async () => {
    await open({ prefs: { defaultDays: 7 } });
    expect($('#td-macro-days', main).value).toBe('7');
    expect(periodOf('setor')).toBe('Últimos 7 dias');
    expect(kpi('Horas no período')).toBe('8,5h');           // 01/10 a 07/10
  });
});

describe('Dashboard Equipe — gráficos padrão', () => {
  it('horas por setor (pizza), do maior para o menor', async () => {
    await open();
    expect(chart('setor').config.type).toBe('doughnut');
    expect(labels('setor')).toEqual(['Vendas', 'T.I', 'Gestão']);
    expect(dataOf('setor')).toEqual([4, 3, 1.5]);
  });

  it('horas por dia por setor: uma barra por dia do período, empilhada por setor', async () => {
    await open();
    expect(labels('setor-dia')).toHaveLength(14);
    expect(labels('setor-dia')[0]).toBe('24/09');
    expect(labels('setor-dia').at(-1)).toBe('07/10');
    expect(series('setor-dia')).toEqual(['Vendas', 'T.I', 'Gestão']);
    expect(dataOf('setor-dia', 1).slice(-2)).toEqual([2, 1]);   // T.I em 06/10 e 07/10
  });

  it('horas por tipo de atividade, por pessoa e ranking de categorias', async () => {
    await open();
    expect(labels('tipo')).toEqual(['Prospecção', 'Desenvolvimento', 'Planejamento']);
    expect(labels('pessoa')).toEqual(['Carla Vendas', 'Ana Dev', 'Eva Gestão']);
    expect(chart('pessoa').config.options.indexAxis).toBe('y');
    expect(labels('ranking-cat')).toEqual(['Visita a cliente', 'Correção de bug', 'OKRs']);
  });

  it('categoria por dia: abre no setor com mais horas e pode trocar de setor no filtro', async () => {
    await open();
    expect(text($('.td-card-title', card('cat-dia')))).toBe('Horas por categoria por dia — Vendas');
    expect(series('cat-dia')).toEqual(['Visita a cliente']);

    const panel = openFilters('cat-dia');
    choose($('select[id$="-sector"]', panel), 's1');
    click($('[data-action="filter-apply"]', panel));
    expect(text($('.td-card-title', card('cat-dia')))).toBe('Horas por categoria por dia — T.I');
    expect(series('cat-dia')).toEqual(['Correção de bug']);
  });

  it('sem horas no período: o gráfico avisa', async () => {
    await open({ tasks: [] });
    expect(labels('setor')).toEqual(['Sem dados']);
    expect($('.td-empty', card('setor')).hidden).toBe(false);
  });
});

describe('Dashboard Equipe — filtro de cada gráfico', () => {
  it('fica escondido e abre como um painel ao clicar', async () => {
    await open();
    const btn = $('[data-action="filters"]', card('setor'));
    expect($('.td-filter-pop', card('setor')).hidden).toBe(true);
    click(btn);
    expect($('.td-filter-pop', card('setor')).hidden).toBe(false);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    pressKey(document.activeElement, 'Escape');
    expect($('.td-filter-pop', card('setor')).hidden).toBe(true);
    expect(document.activeElement).toBe(btn);
  });

  it('solicitante externo não aparece em "Pessoas" (só responsáveis do sistema)', async () => {
    seedWorld({ tasks: TASKS(), users: [...Object.values(USERS), { id: 'ext-joana', name: 'Joana Cliente', initials: 'JC', external: true }] });
    signInAs(admin);
    main = mountAppShell();
    await initTeamDashboard(main);
    const panel = openFilters('setor');
    expect(box(panel, 'users', 'ext-joana')).toBeNull();
    expect(box(panel, 'users', USERS.sales.id)).not.toBeNull();
  });

  it('o filtro aplicado num gráfico muda só aquele gráfico', async () => {
    await open();
    const panel = openFilters('setor');
    check(box(panel, 'sectors', 's3'));
    click($('[data-action="filter-apply"]', panel));

    expect(labels('setor')).toEqual(['Vendas']);
    expect(text($('.td-filter-count', card('setor')))).toBe('1');
    expect(labels('tipo')).toEqual(['Prospecção', 'Desenvolvimento', 'Planejamento']);   // os outros não mudam
    expect(labels('pessoa')).toHaveLength(3);
  });

  it('período próprio num gráfico, sem mexer no dos outros', async () => {
    await open();
    const panel = openFilters('setor');
    check($('input[id$="-plast"]', panel));
    typeInto($('input[id$="-days"]', panel), '30');
    click($('[data-action="filter-apply"]', panel));

    expect(dataOf('setor')).toEqual([8, 4, 1.5]);            // T.I ganha as 5h de setembro
    expect(periodOf('setor')).toBe('Últimos 30 dias');
    expect(periodOf('tipo')).toBe('Últimos 14 dias');
  });

  it('"Limpar" volta o gráfico a seguir o período geral, sem filtros', async () => {
    await open();
    let panel = openFilters('setor');
    check(box(panel, 'sectors', 's3'));
    click($('[data-action="filter-apply"]', panel));
    panel = openFilters('setor');
    click($('[data-action="filter-clear"]', panel));
    expect(labels('setor')).toHaveLength(3);
    expect(text($('.td-filter-count', card('setor')))).toBe('');
  });

  it('período inválido no filtro do gráfico: avisa e não aplica', async () => {
    await open();
    const panel = openFilters('setor');
    check($('input[id$="-prange"]', panel));
    typeInto($('input[id$="-from"]', panel), '2026-10-05');
    typeInto($('input[id$="-to"]', panel), '2026-10-01');
    click($('[data-action="filter-apply"]', panel));
    expect(text($('.td-error', panel))).toMatch(/depois da inicial/);
    expect(periodOf('setor')).toBe('Últimos 14 dias');
  });
});

describe('Dashboard Equipe — filtro macro', () => {
  it('aplicar troca o período de TODOS os gráficos e mantém os filtros próprios de cada um', async () => {
    await open();
    let panel = openFilters('setor');
    check(box(panel, 'sectors', 's1'));
    check($('input[id$="-plast"]', panel));
    typeInto($('input[id$="-days"]', panel), '3');
    click($('[data-action="filter-apply"]', panel));

    setMacro({ days: 30 });

    expect(periodOf('setor')).toBe('Últimos 30 dias');
    expect(periodOf('pessoa')).toBe('Últimos 30 dias');
    expect(labels('setor')).toEqual(['T.I']);               // filtro de setor continua
    expect(dataOf('setor')).toEqual([8]);
    expect(kpi('Horas no período')).toBe('13,5h');
  });

  it('período "de–até" aplicado em todos', async () => {
    await open();
    setMacro({ from: '2026-10-05', to: '2026-10-06' });
    expect(periodOf('tipo')).toBe('05/10/2026 – 06/10/2026');
    expect(labels('setor-dia')).toEqual(['05/10', '06/10']);
    expect(kpi('Horas no período')).toBe('6h');
  });

  it('macro inválido: avisa e não muda nada', async () => {
    await open();
    setMacro({ days: 0 });
    expect(text($('#td-macro-error', main))).toMatch(/entre 1 e 366/);
    expect(periodOf('setor')).toBe('Últimos 14 dias');
  });

  it('"Resetar filtros" volta ao PRESET em todos os gráficos', async () => {
    await open({ prefs: { defaultDays: 7 } });
    setMacro({ days: 30 });
    click($('[data-action="macro-reset"]', main));
    expect($('#td-macro-days', main).value).toBe('7');
    expect(periodOf('setor')).toBe('Últimos 7 dias');
  });
});

describe('Dashboard Equipe — continua como estava', () => {
  it('ao voltar para a tela (ou reabrir o app), filtros e período continuam', async () => {
    await open();
    setMacro({ days: 30 });
    const panel = openFilters('tipo');
    check(box(panel, 'types', 'at-dev'));
    click($('[data-action="filter-apply"]', panel));

    await reopen();
    expect($('#td-macro-days', main).value).toBe('30');
    expect(labels('tipo')).toEqual(['Desenvolvimento']);
  });
});

describe('Dashboard Equipe — gráficos personalizados', () => {
  async function createChart({ title, kind = 'pie', dim = 'status', axis, measure }) {
    click($('[data-action="new-chart"]', main));
    typeInto($('#tb-name'), title);
    check($(`input[name="tb-kind"][value="${kind}"]`));
    choose($('#tb-dim'), dim);
    if (measure) choose($('#tb-measure'), measure);
    if (axis) check($(`input[name="tb-axis"][value="${axis}"]`));
    click($('#tb-save'));
    await waitFor(() => expect(modal()).toBeNull());
  }
  const customIds = () => $$('#td-custom-grid [data-chart]', main).map(c => c.dataset.chart);
  const saved = () => __doc('users', admin.id).teamDashboard.customCharts;

  it('sem gráficos personalizados: aviso e botão para criar', async () => {
    await open();
    expect(text($('#td-custom-grid', main))).toContain('Nenhum gráfico personalizado');
  });

  it('cria um gráfico de pizza e um de barras; ficam salvos na conta', async () => {
    await open();
    await createChart({ title: 'Horas por status', kind: 'pie', dim: 'status' });
    await createChart({ title: 'Tarefas por prioridade', kind: 'bar', dim: 'priority', axis: 'dim', measure: 'tasks' });

    const [pie, bar] = customIds();
    expect(chart(pie).config.type).toBe('doughnut');
    expect(labels(pie)).toEqual(['Para Fazer', 'Concluído']);
    expect(chart(bar).config.type).toBe('bar');
    expect(labels(bar)).toEqual(['Média']);
    expect(dataOf(bar)).toEqual([3]);
    expect(saved().map(c => c.title)).toEqual(['Horas por status', 'Tarefas por prioridade']);
  });

  it('título é obrigatório', async () => {
    await open();
    click($('[data-action="new-chart"]', main));
    click($('#tb-save'));
    expect(text($('#tb-error'))).toMatch(/título/i);
    expect(modal()).not.toBeNull();
  });

  it('editar, duplicar e excluir', async () => {
    await open();
    await createChart({ title: 'Por status' });
    let [id] = customIds();

    click($('[data-action="more"]', card(id)));
    click($('[data-action="duplicate"]', card(id)));
    await waitFor(() => expect(customIds()).toHaveLength(2));
    expect(saved().map(c => c.title)).toEqual(['Por status', 'Por status (cópia)']);

    click($('[data-action="more"]', card(id)));
    click($('[data-action="edit"]', card(id)));
    expect($('#tb-name').value).toBe('Por status');
    typeInto($('#tb-name'), 'Horas por status');
    click($('#tb-save'));
    await waitFor(() => expect(modal()).toBeNull());
    expect(text($('.td-card-title', card(id)))).toBe('Horas por status');

    click($('[data-action="more"]', card(id)));
    click($('[data-action="delete"]', card(id)));
    click($('#cf-yes'));
    await waitFor(() => expect(customIds()).toHaveLength(1));
    expect(saved().map(c => c.title)).toEqual(['Por status (cópia)']);
  });

  it('também têm filtro próprio, e o macro troca o período deles', async () => {
    await open();
    await createChart({ title: 'Por status' });
    const [id] = customIds();
    const panel = openFilters(id);
    check(box(panel, 'users', USERS.sales.id));
    click($('[data-action="filter-apply"]', panel));
    expect(labels(id)).toEqual(['Concluído']);

    setMacro({ days: 30 });
    expect(periodOf(id)).toBe('Últimos 30 dias');
    expect(labels(id)).toEqual(['Concluído']);
  });
});

describe('Dashboard Equipe — presets', () => {
  async function savePreset(name) {
    click($('[data-action="preset-save"]', main));
    typeInto($('#tp-name'), name);
    click($('#tp-save'));
  }

  it('salva as configurações atuais com um nome e carrega depois', async () => {
    await open();
    setMacro({ days: 30 });
    await savePreset('Mensal');
    await waitFor(() => expect(lastToast()).toContain('Preset "Mensal" salvo'));
    expect(__doc('users', admin.id).teamDashboard.presets.map(p => p.name)).toEqual(['Mensal']);

    setMacro({ days: 7 });
    click($('[data-action="presets"]', main));
    click($('[data-action="preset-load"]', main));
    click($('#cf-yes'));
    await waitFor(() => expect($('#td-macro-days', main).value).toBe('30'));
    expect(periodOf('setor')).toBe('Últimos 30 dias');
  });

  it('nome repetido pede confirmação para substituir', async () => {
    await open();
    await savePreset('Semana');
    await waitFor(() => expect(modal()).toBeNull());
    setMacro({ days: 3 });
    await savePreset('semana');
    expect(text($('#cf-title'))).toBe('Substituir preset');
    click($('#cf-yes'));
    await waitFor(() => expect(__doc('users', admin.id).teamDashboard.presets).toHaveLength(1));
    expect(__doc('users', admin.id).teamDashboard.presets[0].state.macro).toEqual({ mode: 'last', days: 3 });
  });

  it('excluir um preset', async () => {
    await open({ prefs: { presets: [{ id: 'p1', name: 'Antigo', savedAt: '2026-10-01T10:00:00.000Z',
      state: { macro: { mode: 'last', days: 7 }, charts: {} }, customCharts: [] }] } });
    click($('[data-action="presets"]', main));
    click($('[data-action="preset-delete"]', main));
    click($('#cf-yes'));
    await waitFor(() => expect(__doc('users', admin.id).teamDashboard.presets).toEqual([]));
  });
});

describe('Dashboard Equipe — exportar', () => {
  let downloads;

  beforeEach(() => {
    exported.pdf = []; exported.sheets = []; exported.images = 0;
    downloads = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { downloads.push(this.download); });
  });

  const pdfTexts = () => exported.pdf.filter(c => c[0] === 'text').map(c => c[1]);

  it('abre um modal: todos os gráficos ou só os escolhidos; PDF ou Excel', async () => {
    await open();
    click($('[data-action="export"]', main));
    expect(text($('#te-title'))).toBe('Exportar dashboard');
    const boxes = $$('input[name="te-item"]');
    expect(boxes.map(b => b.closest('label').textContent.trim())).toEqual([
      'Indicadores', 'Horas por dia por setor', 'Horas por setor', 'Horas por tipo de atividade',
      'Horas por categoria por dia — Vendas', 'Horas por pessoa', 'Ranking de categorias (10 mais)',
    ]);
    expect(boxes.every(b => b.disabled)).toBe(true);           // "Todos" marcado
    check($('input[name="te-scope"][value="pick"]'));
    expect(boxes.every(b => !b.disabled)).toBe(true);
  });

  it('PDF com todos os gráficos', async () => {
    await open();
    click($('[data-action="export"]', main));
    click($('#te-go'));
    await waitFor(() => expect(downloads).toEqual(['dashboard-equipe-2026-10-07.pdf']));
    expect(exported.pdf[0]).toEqual(['new', { orientation: 'landscape', unit: 'mm', format: 'a4' }]);
    expect(pdfTexts()).toContain('Indicadores');
    expect(pdfTexts()).toContain('Horas por setor');
    expect(pdfTexts()).toContain('Horas por categoria por dia - Vendas');   // travessão vira hífen no PDF
    expect(modal()).toBeNull();
    expect(lastToast()).toContain('PDF gerado');
  });

  it('Excel só com os gráficos escolhidos: uma aba por gráfico com a tabela de dados', async () => {
    await open();
    click($('[data-action="export"]', main));
    check($('input[name="te-scope"][value="pick"]'));
    check($('input[name="te-item"][value="setor"]'));
    check($('input[name="te-item"][value="pessoa"]'));
    check($('input[name="te-format"][value="xlsx"]'));
    click($('#te-go'));
    await waitFor(() => expect(downloads).toEqual(['dashboard-equipe-2026-10-07.xlsx']));

    expect(exported.sheets.map(w => w.name)).toEqual(['Resumo', 'Horas por setor', 'Horas por pessoa']);
    const setor = exported.sheets[1].rows;
    expect(setor).toContainEqual(['Item', 'Horas']);
    expect(setor).toContainEqual(['Vendas', 4]);
    const pessoa = exported.sheets[2].rows;
    expect(pessoa).toContainEqual(['Item', 'Vendas', 'T.I', 'Gestão', 'Total']);
    expect(pessoa).toContainEqual(['Carla Vendas', 4, 0, 0, 4]);
    expect(exported.sheets[0].rows.flat()).not.toContain('Indicadores');   // não foi escolhido
  });

  it('"Selecionar" sem nada marcado: avisa e não exporta', async () => {
    await open();
    click($('[data-action="export"]', main));
    check($('input[name="te-scope"][value="pick"]'));
    click($('#te-go'));
    expect(text($('#te-error'))).toBe('Selecione ao menos um gráfico.');
    expect(downloads).toEqual([]);
  });
});

