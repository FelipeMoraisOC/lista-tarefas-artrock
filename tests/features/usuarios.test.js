// Funcionalidade: Gerenciar Usuários (Admin).

import { describe, it, expect } from 'vitest';
import { __doc, __all } from 'firebase/firestore';
import { initUsers } from '../../renderer/js/views/users.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import { mountAppShell, $, $$, click, typeInto, check, settle, text, modal, lastToast, accessibleName, unnamedControls } from '../helpers/dom.js';

let main;

async function openAs(user, world = {}) {
  seedWorld(world);
  signInAs(user);
  main = mountAppShell();
  await initUsers(main);
}

const names = () => $$('#users-body .adm-name', main).map(text);

describe('Gerenciar Usuários', () => {
  it('quem não é Admin vê "Acesso restrito"', async () => {
    await openAs(USERS.dev);
    expect(text($('.empty-title', main))).toBe('Acesso restrito');
  });

  it('lista os usuários e busca por nome ou email', async () => {
    await openAs(USERS.admin);
    expect(text($('#cnt-users', main))).toBe('5');
    expect(names()).toHaveLength(5);

    typeInto($('#users-search', main), 'carla');
    expect(names()).toEqual(['Carla Vendas']);

    typeInto($('#users-search', main), 'bruno@artrock');
    expect(names()).toEqual(['Bruno TI']);
  });

  it('cria usuário pelo formulário (iniciais em maiúsculas)', async () => {
    await openAs(USERS.admin);
    click($('#users-new', main));
    typeInto($('#uf-uid'), 'uid-felipe');
    typeInto($('#uf-email'), 'felipe@artrock.test');
    typeInto($('#uf-name'), 'Felipe');
    typeInto($('#uf-initials'), 'fm');
    check($('#uf-sectors input[value="s1"]'));
    click($('#uf-save'));
    await settle();

    expect(__doc('users', 'uid-felipe')).toMatchObject({ name: 'Felipe', initials: 'FM', role: 'Colaborador' });
    expect(lastToast()).toContain('Usuário criado!');
    expect(text($('#cnt-users', main))).toBe('6');
  });

  it('cadastro sem UID mostra o erro e não fecha o formulário', async () => {
    await openAs(USERS.admin);
    click($('#users-new', main));
    typeInto($('#uf-email'), 'x@artrock.test');
    typeInto($('#uf-initials'), 'XX');
    click($('#uf-save'));
    await settle();
    expect(lastToast()).toContain('UID é obrigatório.');
    expect(modal()).not.toBeNull();
  });

  it('editar: o UID fica travado e as mudanças são gravadas', async () => {
    await openAs(USERS.admin);
    click($(`#users-body [data-act="edit"][data-id="${USERS.sales.id}"]`, main));
    expect($('#uf-uid').disabled).toBe(true);
    typeInto($('#uf-role'), 'Gerente de Contas');
    click($('#uf-save'));
    await settle();
    expect(__doc('users', USERS.sales.id).role).toBe('Gerente de Contas');
    expect(lastToast()).toContain('Usuário atualizado!');
  });

  it('marcar TODOS desmarca e trava os outros setores', async () => {
    await openAs(USERS.admin);
    click($(`#users-body [data-act="edit"][data-id="${USERS.dev.id}"]`, main));
    const s1 = $('#uf-sectors input[value="s1"]');
    expect(s1.checked).toBe(true);
    check($('#uf-sectors input[value="ALL"]'));
    expect(s1.checked).toBe(false);
    expect(s1.disabled).toBe(true);
  });
});

describe('Usuários — leitores de tela', () => {
  it('formulário de usuário: diálogo com nome e campos com rótulo', async () => {
    await openAs(USERS.admin);
    click($('#users-new', main));
    await settle();
    expect(accessibleName(modal())).toBe('Novo Usuário');
    expect(unnamedControls(modal())).toEqual([]);
    expect(accessibleName($('#uf-uid'))).toBe('UID (Firebase Auth)');
    expect(accessibleName($('#uf-close'))).toBe('Fechar');
  });
});

describe('Usuários — solicitante externo (sem acesso ao sistema)', () => {
  const JOANA = { id: 'ext-joana', name: 'Joana Cliente', initials: 'JC', external: true };
  const withJoana = () => ({
    users: [...Object.values(USERS), JOANA],
    tasks: [makeTask({ id: 't1', requesterId: JOANA.id }), makeTask({ id: 't2', requesterId: JOANA.id })],
  });
  const shown = el => !el.closest('[hidden]');
  const row = id => $(`#users-body tr[data-id="${id}"]`, main);

  it('cadastra só com nome e iniciais: UID, email, cargo e setores somem do formulário', async () => {
    await openAs(USERS.admin);
    click($('#users-new', main));
    check($('#uf-kind-external'));
    expect(shown($('#uf-uid'))).toBe(false);
    expect(shown($('#uf-email'))).toBe(false);
    expect(shown($('#uf-role'))).toBe(false);
    expect(shown($('#uf-sectors'))).toBe(false);

    typeInto($('#uf-name'), 'Pedro Fornecedor');
    typeInto($('#uf-initials'), 'pf');
    click($('#uf-save'));
    await settle();

    const [pedro] = __all('users').filter(u => u.external);
    expect(pedro).toMatchObject({ name: 'Pedro Fornecedor', initials: 'PF', external: true });
    expect(pedro.email).toBeUndefined();
    expect(lastToast()).toContain('Solicitante externo criado!');
    expect(text($('.badge-external', row(pedro.id)))).toBe('Solicitante externo');
  });

  it('externo sem nome: avisa e não fecha', async () => {
    await openAs(USERS.admin);
    click($('#users-new', main));
    check($('#uf-kind-external'));
    typeInto($('#uf-initials'), 'XX');
    click($('#uf-save'));
    await settle();
    expect(lastToast()).toContain('Informe o nome.');
    expect(modal()).not.toBeNull();
  });

  it('editar um externo muda nome e iniciais', async () => {
    await openAs(USERS.admin, withJoana());
    click($(`[data-act="edit"][data-id="${JOANA.id}"]`, main));
    expect($('#uf-kind-external').checked).toBe(true);
    typeInto($('#uf-name'), 'Joana Souza');
    click($('#uf-save'));
    await settle();
    expect(__doc('users', JOANA.id)).toMatchObject({ name: 'Joana Souza', external: true });
    expect(lastToast()).toContain('Solicitante externo atualizado!');
  });

  it('depois vira usuário do sistema: ganha UID, email e setores, e leva as tarefas junto', async () => {
    await openAs(USERS.admin, withJoana());
    click($(`[data-act="edit"][data-id="${JOANA.id}"]`, main));
    check($('#uf-kind-system'));
    expect(shown($('#uf-uid'))).toBe(true);
    expect($('#uf-uid').disabled).toBe(false);
    expect(text($('#uf-promote-hint'))).toContain('2 tarefas');

    typeInto($('#uf-uid'), 'uid-joana');
    typeInto($('#uf-email'), 'joana@cliente.test');
    check($('#uf-sectors input[value="s2"]'));
    click($('#uf-save'));
    await settle();

    expect(__doc('users', JOANA.id)).toBeUndefined();
    expect(__doc('users', 'uid-joana')).toMatchObject({ name: 'Joana Cliente', email: 'joana@cliente.test', sectorIds: ['s2'] });
    expect(__doc('tasks', 't1').requesterId).toBe('uid-joana');
    expect(lastToast()).toContain('Joana Cliente agora é usuário do sistema');
    expect(row('uid-joana')).not.toBeNull();
  });

  it('usuário do sistema não tem a opção de virar externo', async () => {
    await openAs(USERS.admin);
    click($(`[data-act="edit"][data-id="${USERS.sales.id}"]`, main));
    expect($('#uf-kind-external')).toBeNull();
  });
});

