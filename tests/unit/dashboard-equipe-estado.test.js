// Estado da Dashboard Equipe: filtro macro × filtros de cada gráfico
// (renderer/js/team-dashboard-state.js)

import { describe, it, expect } from 'vitest';
import {
  defaultState, applyMacro, resetFilters, setChart, clearChart, removeChart, chartOf,
  chartPeriod, resolvePeriod, periodLabel, validatePeriod, activeFilterCount,
  loadState, saveState,
} from '../../renderer/js/team-dashboard-state.js';

const TODAY = '2026-10-07';
const last = days => ({ mode: 'last', days });
const range = (from, to) => ({ mode: 'range', from, to });

describe('período', () => {
  it('padrão: últimos N dias do PRESET (14 se não houver)', () => {
    expect(defaultState().macro).toEqual(last(14));
    expect(defaultState(7).macro).toEqual(last(7));
  });

  it('"últimos N dias" inclui hoje; "de–até" usa as datas', () => {
    expect(resolvePeriod(last(7), TODAY)).toEqual({ from: '2026-10-01', to: TODAY });
    expect(resolvePeriod(range('2026-09-01', '2026-09-30'), TODAY)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('rótulos', () => {
    expect(periodLabel(last(14))).toBe('Últimos 14 dias');
    expect(periodLabel(last(1))).toBe('Hoje');
    expect(periodLabel(range('2026-09-01', '2026-09-30'))).toBe('01/09/2026 – 30/09/2026');
  });

  it('validação: dias inteiros de 1 a 366; período com as duas datas e em ordem', () => {
    expect(validatePeriod(last(30))).toBeNull();
    expect(validatePeriod(last(0))).toMatch(/1 e 366/);
    expect(validatePeriod(last(2.5))).toMatch(/1 e 366/);
    expect(validatePeriod(range('2026-09-01', ''))).toMatch(/datas/);
    expect(validatePeriod(range('2026-09-30', '2026-09-01'))).toMatch(/depois/);
  });
});

describe('filtro macro × filtro de cada gráfico', () => {
  it('o filtro de um gráfico não mexe nos outros', () => {
    let s = defaultState(14);
    s = setChart(s, 'por-setor', { period: last(30), filters: { sectors: ['s3'] } });
    expect(chartPeriod(s, 'por-setor', TODAY)).toEqual({ from: '2026-09-08', to: TODAY });
    expect(chartOf(s, 'por-setor').filters.sectors).toEqual(['s3']);
    expect(chartPeriod(s, 'por-pessoa', TODAY)).toEqual({ from: '2026-09-24', to: TODAY });
    expect(chartOf(s, 'por-pessoa').filters.sectors).toEqual([]);
  });

  it('aplicar o macro troca só o período de TODOS os gráficos; os demais filtros continuam', () => {
    let s = setChart(defaultState(14), 'por-setor', { period: last(30), filters: { sectors: ['s3'] }, options: { granularity: 'week' } });
    s = applyMacro(s, range('2026-09-01', '2026-09-15'));
    expect(s.macro).toEqual(range('2026-09-01', '2026-09-15'));
    expect(chartOf(s, 'por-setor').period).toBeNull();
    expect(chartPeriod(s, 'por-setor', TODAY)).toEqual({ from: '2026-09-01', to: '2026-09-15' });
    expect(chartOf(s, 'por-setor').filters.sectors).toEqual(['s3']);
    expect(chartOf(s, 'por-setor').options.granularity).toBe('week');
  });

  it('resetar volta o macro ao PRESET (mesma regra: só o período)', () => {
    let s = applyMacro(defaultState(14), last(60));
    s = setChart(s, 'por-setor', { period: last(3), filters: { users: ['u1'] } });
    s = resetFilters(s, 7);
    expect(s.macro).toEqual(last(7));
    expect(chartOf(s, 'por-setor').period).toBeNull();
    expect(chartOf(s, 'por-setor').filters.users).toEqual(['u1']);
  });

  it('"limpar" um gráfico zera período e filtros dele, mas mantém as opções (ex.: setor escolhido)', () => {
    let s = setChart(defaultState(), 'cat-dia', { period: last(3), filters: { users: ['u1'] }, options: { sectorId: 's1' } });
    s = clearChart(s, 'cat-dia');
    expect(chartOf(s, 'cat-dia')).toEqual({
      period: null, filters: { sectors: [], users: [], types: [], categories: [], statuses: [] }, options: { sectorId: 's1' },
    });
  });

  it('contador de filtros ativos (período próprio conta como um)', () => {
    let s = setChart(defaultState(), 'x', { period: last(3), filters: { users: ['u1', 'u2'], sectors: ['s1'] } });
    expect(activeFilterCount(chartOf(s, 'x'))).toBe(3);
    expect(activeFilterCount(chartOf(s, 'y'))).toBe(0);
  });

  it('remover o estado de um gráfico (ex.: gráfico personalizado excluído)', () => {
    const s = removeChart(setChart(defaultState(), 'c1', { period: last(3) }), 'c1');
    expect(s.charts.c1).toBeUndefined();
  });

  it('as funções não alteram o estado recebido', () => {
    const s = defaultState();
    const frozen = JSON.stringify(s);
    applyMacro(setChart(s, 'x', { period: last(3) }), last(9));
    expect(JSON.stringify(s)).toBe(frozen);
  });
});

describe('guardar no aparelho (volta como estava ao reabrir)', () => {
  it('salva e lê por usuário', () => {
    const s = setChart(applyMacro(defaultState(), last(30)), 'x', { filters: { sectors: ['s1'] } });
    saveState('u1', s);
    expect(loadState('u1', 14)).toEqual(s);
    expect(loadState('u2', 7)).toEqual(defaultState(7));
  });

  it('estado corrompido ou inválido: começa do padrão', () => {
    localStorage.setItem('artrock:team-dash:u1', '{quebrado');
    expect(loadState('u1', 14)).toEqual(defaultState(14));
    localStorage.setItem('artrock:team-dash:u1', JSON.stringify({ macro: { mode: 'last', days: -3 } }));
    expect(loadState('u1', 14)).toEqual(defaultState(14));
  });
});
