// Cálculo de horas por dia da Dashboard Equipe (renderer/js/team-hours.js)

import { describe, it, expect } from 'vitest';
import {
  taskDayHours, buildEntries, filterEntries, aggregate, kpis, dayRange, NONE, OTHER,
} from '../../renderer/js/team-hours.js';
import { makeTask, makeSubtask, USERS } from '../helpers/world.js';

const TODAY = '2026-10-07';
const asObj = map => Object.fromEntries([...map].map(([d, h]) => [d, Math.round(h * 1e6) / 1e6]));

describe('horas de uma tarefa por dia', () => {
  it('usa o registro diário quando ele cobre todas as horas', () => {
    const t = makeTask({ hoursInvested: 3, dailyHours: { '2026-10-01': 1, '2026-10-02': 2 } });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({ '2026-10-01': 1, '2026-10-02': 2 });
  });

  it('sem registro, divide as horas igualmente entre início e conclusão', () => {
    const t = makeTask({ hoursInvested: 4, startDate: '2026-10-01', endDate: '2026-10-04', status: 'Concluído' });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({
      '2026-10-01': 1, '2026-10-02': 1, '2026-10-03': 1, '2026-10-04': 1,
    });
  });

  it('a parte sem registro (ex.: digitada à mão) é dividida e somada aos dias registrados', () => {
    const t = makeTask({
      hoursInvested: 3, startDate: '2026-10-01', endDate: '2026-10-02', status: 'Concluído',
      dailyHours: { '2026-10-01': 1 },
    });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({ '2026-10-01': 2, '2026-10-02': 1 });
  });

  it('se as horas foram reduzidas à mão abaixo do registrado, os dias diminuem na mesma proporção', () => {
    const t = makeTask({ hoursInvested: 2, dailyHours: { '2026-10-01': 1, '2026-10-02': 3 } });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({ '2026-10-01': 0.5, '2026-10-02': 1.5 });
  });

  it('tarefa em andamento sem conclusão vai do início até hoje', () => {
    const t = makeTask({ hoursInvested: 2, startDate: '2026-10-06', status: 'Em Andamento' });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({ '2026-10-06': 1, '2026-10-07': 1 });
  });

  it('sem data de início, usa o dia de criação; concluída sem data de fim usa o dia da última atualização', () => {
    const t = makeTask({
      hoursInvested: 2, status: 'Concluído',
      createdAt: '2026-10-02T15:00:00.000Z', updatedAt: '2026-10-03T15:00:00.000Z',
    });
    expect(asObj(taskDayHours(t, TODAY))).toEqual({ '2026-10-02': 1, '2026-10-03': 1 });
  });

  it('sub-tarefas não contam (as horas delas já fazem parte da tarefa pai)', () => {
    const pai = makeTask({ hoursInvested: 2, startDate: TODAY });
    expect(taskDayHours(makeSubtask(pai, { hoursInvested: 1, startDate: TODAY }), TODAY).size).toBe(0);
  });

  it('tarefa sem horas não gera nada', () => {
    expect(taskDayHours(makeTask({ hoursInvested: null }), TODAY).size).toBe(0);
    expect(taskDayHours(makeTask({ hoursInvested: 0, dailyHours: { [TODAY]: 1 } }), TODAY).size).toBe(0);
  });

  it('dayRange lista os dias inclusive (atravessa meses)', () => {
    expect(dayRange('2026-09-29', '2026-10-02')).toEqual(['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']);
  });
});

describe('linhas por tarefa e dia', () => {
  it('cada linha leva setor, pessoa, tipo, categoria, status e prioridade da tarefa', () => {
    const users = Object.values(USERS);
    const t = makeTask({ hoursInvested: 1, dailyHours: { [TODAY]: 1 }, responsibleId: USERS.sales.id,
      requesterId: USERS.admin.id, activityTypeId: 'at-venda', categoryId: 'c-cliente', priority: 'Alta' });
    expect(buildEntries([t], users, TODAY)).toEqual([{
      day: TODAY, hours: 1, taskId: t.id, sector: 's3', user: USERS.sales.id, requester: USERS.admin.id,
      activityType: 'at-venda', category: 'c-cliente', status: 'Para Fazer', priority: 'Alta',
    }]);
  });

  it('o setor vem da própria tarefa quando ela tem (Backlog); sem responsável fica "sem valor"', () => {
    const t = makeTask({ hoursInvested: 1, dailyHours: { [TODAY]: 1 }, sectorId: 's2', responsibleId: null,
      createdById: 'u-desconhecido' });
    const [e] = buildEntries([t], Object.values(USERS), TODAY);
    expect(e.sector).toBe('s2');
    expect(e.user).toBe(NONE);
  });
});

describe('filtros e agrupamentos', () => {
  const users = Object.values(USERS);
  const entries = buildEntries([
    makeTask({ id: 'a', hoursInvested: 3, dailyHours: { '2026-10-05': 1, '2026-10-06': 2 } }),                       // T.I
    makeTask({ id: 'b', hoursInvested: 2, dailyHours: { '2026-10-06': 2 }, responsibleId: USERS.sales.id,
      activityTypeId: 'at-venda', categoryId: 'c-cliente' }),                                                       // Vendas
    makeTask({ id: 'c', hoursInvested: 4, dailyHours: { '2026-09-20': 4 } }),                                        // fora do período
  ], users, TODAY);

  it('filtra por período e por valores (lista vazia = todos)', () => {
    const inPeriod = filterEntries(entries, { from: '2026-10-01', to: TODAY });
    expect(inPeriod.map(e => e.taskId).sort()).toEqual(['a', 'a', 'b']);
    expect(filterEntries(entries, { from: '2026-10-01', to: TODAY, sectors: ['s3'] }).map(e => e.taskId)).toEqual(['b']);
    expect(filterEntries(entries, { from: '2026-10-01', to: TODAY, sectors: [] })).toHaveLength(3);
  });

  it('linha do tempo por dia, com uma série por setor', () => {
    const r = aggregate(filterEntries(entries, { from: '2026-10-05', to: '2026-10-07' }),
      { x: 'time', granularity: 'day', seriesDim: 'sector', from: '2026-10-05', to: '2026-10-07' });
    expect(r.xKeys).toEqual(['2026-10-05', '2026-10-06', '2026-10-07']);
    expect(r.series).toEqual([
      { key: 's1', data: [1, 2, 0] },
      { key: 's3', data: [0, 2, 0] },
    ]);
  });

  it('linha do tempo por semana (começa na segunda) e por mês', () => {
    const all = filterEntries(entries, { from: '2026-09-01', to: TODAY });
    const w = aggregate(all, { x: 'time', granularity: 'week', from: '2026-09-14', to: TODAY });
    expect(w.xKeys).toEqual(['2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05']);
    expect(w.series).toEqual([{ key: 'total', data: [4, 0, 0, 5] }]);

    const m = aggregate(all, { x: 'time', granularity: 'month', from: '2026-09-01', to: TODAY });
    expect(m.xKeys).toEqual(['2026-09', '2026-10']);
    expect(m.series[0].data).toEqual([4, 5]);
  });

  it('agrupado por uma dimensão, do maior para o menor; medida "tarefas" conta tarefas distintas', () => {
    const inPeriod = filterEntries(entries, { from: '2026-10-01', to: TODAY });
    expect(aggregate(inPeriod, { x: 'sector' })).toEqual({ xKeys: ['s1', 's3'], series: [{ key: 'total', data: [3, 2] }] });
    expect(aggregate(inPeriod, { x: 'sector', measure: 'tasks' }).series[0].data).toEqual([1, 1]);
  });

  it('acima do limite, o resto vira "Outros"', () => {
    const r = aggregate(filterEntries(entries, { from: '2026-09-01', to: TODAY }), { x: 'category', limit: 1 });
    expect(r.xKeys).toEqual(['c-bug', OTHER]);
    expect(r.series[0].data).toEqual([7, 2]);
  });

  it('indicadores: total, média por dia útil, pessoas e tarefas concluídas no período', () => {
    const tasks = [
      makeTask({ status: 'Concluído', endDate: '2026-10-06' }),
      makeTask({ status: 'Concluído', endDate: '2026-09-01' }),
      makeSubtask(makeTask(), { status: 'Concluído', endDate: '2026-10-06' }),
    ];
    // 05/10 (seg) a 07/10 (qua) = 3 dias úteis
    const k = kpis(filterEntries(entries, { from: '2026-10-05', to: TODAY }), tasks, { from: '2026-10-05', to: TODAY });
    expect(k).toEqual({ totalHours: 5, avgPerWorkday: 5 / 3, people: 2, completed: 1 });
  });
});
