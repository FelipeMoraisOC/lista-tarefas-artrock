// Store: tarefa delegada — tipos e categorias pelos setores das pessoas
// escolhidas (nunca Admin e Gestão) e criação de várias tarefas de uma vez.

import { describe, it, expect } from 'vitest';
import { __all, __writes, __failNext, stats } from 'firebase/firestore';
import {
  delegationSectorIds, typesForSectors, catsForTypeAndSectors, sectorLabel, createTasks,
} from '../../renderer/js/store.js';
import { seedWorld, signInAs, SECTORS, TYPES, CATEGORIES, USERS } from '../helpers/world.js';

const ids = list => list.map(x => x.id);

describe('delegationSectorIds — setores que oferecem tipos e categorias', () => {
  it('junta os setores das pessoas escolhidas, na ordem dos setores', () => {
    expect(delegationSectorIds([USERS.sales, USERS.dev], SECTORS)).toEqual(['s1', 's3']);
  });

  it('nunca inclui Admin nem Gestão', () => {
    const both = { ...USERS.dev, sectorIds: ['s1', 's4', 's5'] };
    expect(delegationSectorIds([both, USERS.admin, USERS.manager], SECTORS)).toEqual(['s1']);
    expect(delegationSectorIds([USERS.admin, USERS.manager], SECTORS)).toEqual([]);
  });

  it('pessoa sem setor (ou só "TODOS") não traz setor nenhum', () => {
    expect(delegationSectorIds([{ id: 'x', sectorIds: [] }, { id: 'y' }, { id: 'z', sectorIds: ['ALL'] }], SECTORS)).toEqual([]);
  });

  it('"Mostrar todos os setores": todos, menos TODOS, Admin e Gestão', () => {
    expect(delegationSectorIds([USERS.dev], SECTORS, true)).toEqual(['s1', 's2', 's3']);
    expect(delegationSectorIds([], SECTORS, true)).toEqual(['s1', 's2', 's3']);
  });
});

describe('typesForSectors / catsForTypeAndSectors', () => {
  it('tipos dos setores pedidos e os de TODOS; nunca os só de Admin/Gestão', () => {
    expect(ids(typesForSectors(TYPES, ['s1', 's3']))).toEqual(['at-dev', 'at-reuniao', 'at-venda']);
    expect(ids(typesForSectors(TYPES, []))).toEqual(['at-reuniao']);
    expect(ids(typesForSectors(TYPES, ['s1', 's2', 's3']))).not.toContain('at-gestao');
  });

  it('tipo de um setor comum e de Gestão aparece pelo setor comum', () => {
    const mixed = { id: 'at-mix', name: 'Misto', sectorIds: ['s1', 's5'] };
    expect(ids(typesForSectors([mixed], ['s1']))).toEqual(['at-mix']);
    expect(ids(typesForSectors([mixed], ['s3']))).toEqual([]);
  });

  it('categorias do tipo que atendem algum dos setores (ou TODOS)', () => {
    expect(ids(catsForTypeAndSectors(CATEGORIES, 'at-dev', ['s1']))).toEqual(['c-bug', 'c-feature']);
    expect(ids(catsForTypeAndSectors(CATEGORIES, 'at-dev', ['s3']))).toEqual([]);
    expect(ids(catsForTypeAndSectors(CATEGORIES, 'at-reuniao', []))).toEqual(['c-alinhamento']);
    expect(catsForTypeAndSectors(CATEGORIES, '', ['s1'])).toEqual([]);
  });

  it('sectorLabel: nome dos setores do tipo, sem Admin/Gestão; TODOS vira "Todos os setores"', () => {
    expect(sectorLabel(TYPES[0], SECTORS)).toBe('T.I');
    expect(sectorLabel(TYPES[1], SECTORS)).toBe('Todos os setores');
    expect(sectorLabel({ sectorIds: ['s3', 's1', 's5'] }, SECTORS)).toBe('T.I, Vendas');
  });
});

describe('createTasks — várias tarefas de uma vez', () => {
  const base = { type: 'task', status: 'Para Fazer', name: 'Relatório', createdById: USERS.dev.id };

  it('cria uma tarefa por item, num único lote, com ids, datas e status próprios', async () => {
    seedWorld();
    signInAs(USERS.dev);
    let changed = 0;
    const onChange = () => changed++;
    window.addEventListener('tasks-changed', onChange);

    const tasks = await createTasks([
      { ...base, responsibleId: USERS.dev2.id },
      { ...base, responsibleId: USERS.sales.id },
    ]);
    window.removeEventListener('tasks-changed', onChange);

    expect(new Set(ids(tasks)).size).toBe(2);
    expect(__all('tasks').map(t => t.responsibleId).sort()).toEqual([USERS.dev2.id, USERS.sales.id]);
    expect(__writes('tasks', 'setDoc')).toHaveLength(0);
    const batches = stats.writes.filter(w => w.op === 'batch');
    expect(batches).toHaveLength(1);
    expect(batches[0].items.map(i => `${i.op}:${i.collection}`)).toEqual(['set:tasks', 'set:tasks']);
    for (const t of __all('tasks')) {
      expect(t.createdAt).toBeTruthy();
      expect(t.updatedAt).toBe(t.createdAt);
      expect(t.statusChangedAt).toBe(t.createdAt);
    }
    expect(changed).toBe(1);
  });

  it('se a gravação falha, nenhuma tarefa é criada', async () => {
    seedWorld();
    signInAs(USERS.dev);
    __failNext('batch', 'unavailable');
    await expect(createTasks([{ ...base }, { ...base }])).rejects.toThrow();
    expect(__all('tasks')).toEqual([]);
  });
});
