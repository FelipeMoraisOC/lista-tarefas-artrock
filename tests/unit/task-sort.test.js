// Ordenação das tarefas (renderer/js/task-sort.js) — usada em Minhas Tarefas
// e, depois, no Kanban.

import { describe, it, expect } from 'vitest';
import {
  sortTasks, defaultDir, nextSort, sortLabel, loadSort, saveSort, DEFAULT_SORT,
} from '../../renderer/js/task-sort.js';
import { makeTask, USERS } from '../helpers/world.js';

const users = Object.values(USERS);
const names = list => list.map(t => t.name);

const T = () => [
  makeTask({ name: 'B', status: 'Concluído',    priority: 'Baixa', deadline: '2026-10-05', requesterId: USERS.sales.id, updatedAt: '2026-10-01T10:00:00Z' }),
  makeTask({ name: 'A', status: 'Para Fazer',   priority: 'Alta',  deadline: null,         requesterId: null,           updatedAt: '2026-10-03T10:00:00Z' }),
  makeTask({ name: 'C', status: 'Em Andamento', priority: 'Média', deadline: '2026-10-01', requesterId: USERS.admin.id, updatedAt: '2026-10-02T10:00:00Z' }),
];

describe('ordenar tarefas', () => {
  it.each([
    ['status',      'asc',  ['A', 'C', 'B']],
    ['status',      'desc', ['B', 'C', 'A']],
    ['priority',    'asc',  ['A', 'C', 'B']],
    ['priority',    'desc', ['B', 'C', 'A']],
    ['deadline',    'asc',  ['C', 'B', 'A']],   // sem prazo fica por último…
    ['deadline',    'desc', ['B', 'C', 'A']],   // …nas duas direções
    ['requesterId', 'asc',  ['B', 'C', 'A']],   // Carla, Diego; sem solicitante por último
    ['requesterId', 'desc', ['C', 'B', 'A']],
    ['updatedAt',   'desc', ['A', 'C', 'B']],
    ['updatedAt',   'asc',  ['B', 'C', 'A']],
  ])('%s %s', (by, dir, expected) => {
    expect(names(sortTasks(T(), { by, dir }, { users }))).toEqual(expected);
  });

  it('empate: nome de A a Z, mesmo na ordem decrescente', () => {
    const list = [makeTask({ name: 'Zeta', priority: 'Alta' }), makeTask({ name: 'Alfa', priority: 'Alta' })];
    expect(names(sortTasks(list, { by: 'priority', dir: 'desc' }, { users }))).toEqual(['Alfa', 'Zeta']);
  });

  it('não altera a lista recebida', () => {
    const list = T();
    sortTasks(list, { by: 'deadline', dir: 'asc' }, { users });
    expect(names(list)).toEqual(['B', 'A', 'C']);
  });
});

describe('trocar a ordenação', () => {
  it('clicar no critério ativo inverte; outro critério começa na direção padrão dele', () => {
    expect(nextSort({ by: 'deadline', dir: 'asc' }, 'deadline')).toEqual({ by: 'deadline', dir: 'desc' });
    expect(nextSort({ by: 'deadline', dir: 'desc' }, 'deadline')).toEqual({ by: 'deadline', dir: 'asc' });
    expect(nextSort({ by: 'deadline', dir: 'desc' }, 'priority')).toEqual({ by: 'priority', dir: 'asc' });
    expect(nextSort({ by: 'deadline', dir: 'asc' }, 'updatedAt')).toEqual({ by: 'updatedAt', dir: 'desc' });
    expect(defaultDir('updatedAt')).toBe('desc');
  });

  it('nome para leitores de tela: critério e direção', () => {
    expect(sortLabel({ by: 'deadline', dir: 'asc' })).toBe('Prazo, crescente');
    expect(sortLabel({ by: 'updatedAt', dir: 'desc' })).toBe('Última modificação, decrescente');
  });
});

describe('lembrar a ordenação (por usuário, neste computador)', () => {
  it('salva e lê; outro usuário tem a sua', () => {
    saveSort('u1', { by: 'updatedAt', dir: 'asc' });
    expect(loadSort('u1')).toEqual({ by: 'updatedAt', dir: 'asc' });
    expect(loadSort('u2')).toEqual(DEFAULT_SORT);
  });

  it('valor corrompido ou desconhecido: volta ao padrão (Status, crescente)', () => {
    localStorage.setItem('artrock:tasks-sort:u1', '{quebrado');
    expect(loadSort('u1')).toEqual({ by: 'status', dir: 'asc' });
    localStorage.setItem('artrock:tasks-sort:u1', JSON.stringify({ by: 'cor', dir: 'asc' }));
    expect(loadSort('u1')).toEqual(DEFAULT_SORT);
    localStorage.setItem('artrock:tasks-sort:u1', JSON.stringify({ by: 'deadline', dir: 'lado' }));
    expect(loadSort('u1')).toEqual({ by: 'deadline', dir: 'asc' });
  });
});
