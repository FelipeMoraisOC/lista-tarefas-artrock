// Solicitantes externos (store.js): pessoas sem acesso ao sistema que podem
// ser solicitantes de tarefas, e que depois podem virar usuários do sistema.

import { describe, it, expect, beforeEach } from 'vitest';
import { __doc, __all, __failNext } from 'firebase/firestore';
import {
  createExternalUser, updateExternalUser, promoteExternalUser, isExternalUser, systemUsers, getUsers, getTasks,
} from '../../renderer/js/store.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';

const JOANA = { id: 'ext-joana', name: 'Joana Cliente', initials: 'JC', external: true };

beforeEach(() => {
  seedWorld({
    users: [...Object.values(USERS), JOANA],
    tasks: [
      makeTask({ id: 't1', requesterId: JOANA.id }),
      makeTask({ id: 't2', requesterId: JOANA.id, responsibleId: USERS.sales.id }),
      makeTask({ id: 't3', requesterId: USERS.admin.id }),
    ],
  });
  signInAs(USERS.admin);
});

describe('Solicitante externo — cadastro', () => {
  it('cria só com nome e iniciais (sem email, UID, cargo nem setor)', async () => {
    const u = await createExternalUser({ name: '  Pedro Fornecedor ', initials: 'pf' });
    expect(u.id).toMatch(/^ext-/);
    expect(__doc('users', u.id)).toEqual({ id: u.id, name: 'Pedro Fornecedor', initials: 'PF', external: true });
  });

  it.each([
    [{ name: '', initials: 'PF' }, 'Informe o nome.'],
    [{ name: 'Pedro', initials: '  ' }, 'Iniciais são obrigatórias.'],
  ])('recusa dados incompletos: %o', async (payload, message) => {
    await expect(createExternalUser(payload)).rejects.toThrow(message);
  });

  it('edita nome e iniciais', async () => {
    await updateExternalUser(JOANA.id, { name: 'Joana Souza', initials: 'js' });
    expect(__doc('users', JOANA.id)).toEqual({ ...JOANA, name: 'Joana Souza', initials: 'JS' });
  });

  it('separa usuários do sistema dos externos', async () => {
    const users = await getUsers();
    expect(isExternalUser(users.find(u => u.id === JOANA.id))).toBe(true);
    expect(isExternalUser(USERS.dev)).toBe(false);
    expect(systemUsers(users).map(u => u.id)).not.toContain(JOANA.id);
    expect(systemUsers(users)).toHaveLength(5);
  });
});

describe('Solicitante externo → usuário do sistema', () => {
  const promote = (extra = {}) => promoteExternalUser(JOANA.id, {
    uid: 'uid-joana', email: 'joana@cliente.test', name: 'Joana Cliente', initials: 'jc',
    role: 'Analista', sectorIds: ['s2'], ...extra,
  });

  it('vira usuário com o UID do Firebase e as tarefas passam para ele', async () => {
    const { user, movedTasks } = await promote();

    expect(user).toEqual({
      id: 'uid-joana', email: 'joana@cliente.test', name: 'Joana Cliente', initials: 'JC',
      role: 'Analista', sectorIds: ['s2'],
    });
    expect(__doc('users', 'uid-joana')).toEqual(user);
    expect(__doc('users', JOANA.id)).toBeUndefined();
    expect(movedTasks).toBe(2);
    expect(__doc('tasks', 't1').requesterId).toBe('uid-joana');
    expect(__doc('tasks', 't2').requesterId).toBe('uid-joana');
    expect(__doc('tasks', 't2').responsibleId).toBe(USERS.sales.id);   // o resto da tarefa não muda
    expect(__doc('tasks', 't3').requesterId).toBe(USERS.admin.id);
  });

  it('a próxima leitura já vem atualizada (caches renovados)', async () => {
    await getUsers(); await getTasks();
    await promote();
    expect((await getUsers()).some(u => u.id === JOANA.id)).toBe(false);
    expect((await getTasks()).find(t => t.id === 't1').requesterId).toBe('uid-joana');
  });

  it.each([
    [{ uid: ' ' }, 'UID é obrigatório.'],
    [{ email: '' }, 'Email é obrigatório.'],
    [{ uid: USERS.dev.id }, `Já existe um usuário com UID "${USERS.dev.id}".`],
  ])('recusa dados inválidos sem mexer em nada: %o', async (extra, message) => {
    await expect(promote(extra)).rejects.toThrow(message);
    expect(__doc('users', JOANA.id)).toEqual(JOANA);
    expect(__doc('tasks', 't1').requesterId).toBe(JOANA.id);
  });

  it('só converte quem é externo', async () => {
    await expect(promoteExternalUser(USERS.dev.id, { uid: 'x', email: 'x@y.z', initials: 'XX' }))
      .rejects.toThrow('não é um solicitante externo');
  });

  it('falha ao mover as tarefas: o cadastro externo continua (dá para tentar de novo)', async () => {
    __failNext('batch', 'unavailable', 'Sem conexão');
    await expect(promote()).rejects.toThrow('Sem conexão');
    expect(__doc('users', JOANA.id)).toEqual(JOANA);
    expect(__all('tasks').filter(t => t.requesterId === JOANA.id)).toHaveLength(2);
  });
});
