// Funcionalidade: Tarefas Delegadas

import { describe, it, expect } from 'vitest';
import { initDelegated } from '../../renderer/js/views/delegated.js';
import { __all, __failNext } from 'firebase/firestore';
import { seedWorld, signInAs, makeTask, makeSubtask, USERS, TYPES, CATEGORIES } from '../helpers/world.js';
import {
  mountAppShell, $, $$, click, choose, check, typeInto, settle, waitFor, text, unnamedControls,
  modal, lastToast, optionValues, optionLabels, accessibleName,
} from '../helpers/dom.js';

const me = USERS.dev;
let main;

async function open(tasks) {
  seedWorld({ tasks });
  signInAs(me);
  main = mountAppShell();
  await initDelegated(main);
  await settle(1);   // o painel de filtros liga os botões num setTimeout
}

const names = () => $$('#deleg-grid .task-card-name', main).map(text);

describe('Tarefas Delegadas', () => {
  it('lista o que criei e atribuí a outra pessoa — e nada mais', async () => {
    const delegada = makeTask({ name: 'Delegada', createdById: me.id, responsibleId: USERS.sales.id });
    await open([
      delegada,
      makeTask({ name: 'Minha', createdById: me.id, responsibleId: me.id }),
      makeTask({ name: 'Sem responsável', createdById: me.id, responsibleId: null }),
      makeTask({ name: 'De outra pessoa', createdById: USERS.sales.id, responsibleId: USERS.dev2.id }),
      makeSubtask(delegada, { name: 'Sub', createdById: me.id, responsibleId: USERS.sales.id }),
    ]);
    expect(names()).toEqual(['Delegada']);
    expect(text($('#deleg-count', main))).toBe('1');
  });

  it('o card mostra o responsável (para quem delegei)', async () => {
    await open([makeTask({ createdById: me.id, responsibleId: USERS.sales.id })]);
    expect(text($('.task-card-foot', main))).toBe('👤 Carla Vendas');
  });

  it('ordena por prazo e inverte a direção', async () => {
    await open([
      makeTask({ name: 'Outubro', createdById: me.id, responsibleId: USERS.sales.id, deadline: '2026-10-10' }),
      makeTask({ name: 'Setembro', createdById: me.id, responsibleId: USERS.sales.id, deadline: '2026-09-30' }),
    ]);
    expect(names()).toEqual(['Setembro', 'Outubro']);
    click($('#deleg-dir', main));
    expect(names()).toEqual(['Outubro', 'Setembro']);
    expect(text($('#deleg-dir-label', main))).toBe('Decrescente');
  });

  it('o painel de filtros reduz a lista', async () => {
    await open([
      makeTask({ name: 'Andando', status: 'Em Andamento', createdById: me.id, responsibleId: USERS.sales.id }),
      makeTask({ name: 'Parada', status: 'Para Fazer', createdById: me.id, responsibleId: USERS.sales.id }),
    ]);
    choose($('#tf-status', main), 'Em Andamento');
    click($('#tf-apply', main));
    expect(names()).toEqual(['Andando']);
    expect(text($('#deleg-count', main))).toBe('1');
  });

  it('sem tarefas delegadas mostra o aviso', async () => {
    await open([]);
    expect(text($('.empty-title', main))).toBe('Nenhuma tarefa encontrada');
  });

  it('ordena pela data de conclusão e de início (sem data vai para o fim)', async () => {
    await open([
      makeTask({ name: 'Sem datas', createdById: me.id, responsibleId: USERS.sales.id }),
      makeTask({ name: 'Concluiu dia 20', createdById: me.id, responsibleId: USERS.sales.id, startDate: '2026-09-15', endDate: '2026-09-20' }),
      makeTask({ name: 'Concluiu dia 10', createdById: me.id, responsibleId: USERS.sales.id, startDate: '2026-09-18', endDate: '2026-09-10' }),
    ]);
    click($('.deleg-sort [data-sort="end"]', main));
    expect(names()).toEqual(['Concluiu dia 10', 'Concluiu dia 20', 'Sem datas']);
    click($('.deleg-sort [data-sort="start"]', main));
    expect(names()).toEqual(['Concluiu dia 20', 'Concluiu dia 10', 'Sem datas']);
  });

  it('abrir e salvar uma tarefa atualiza a lista (ex.: trouxe a tarefa de volta para mim)', async () => {
    await open([makeTask({ name: 'Voltar pra mim', createdById: me.id, responsibleId: USERS.sales.id })]);
    click($('#deleg-grid .task-card', main));
    await waitFor(() => expect($('#dd-resp-container .ss-trigger')).not.toBeNull());
    click($('#dd-resp-container .ss-trigger'));
    click($(`#dd-resp-container .ss-option[data-value="${me.id}"]`));
    click($('#dd-save'));
    await waitFor(() => expect(names()).toEqual([]));
  });

  it('a legenda dos ícones abre no "?" e fecha ao clicar fora', async () => {
    await open([]);
    const wrap = $('.sort-help-wrap', main);
    click($('.sort-help-button', main));
    expect(wrap.classList.contains('open')).toBe(true);
    expect($('.sort-help-button', main).getAttribute('aria-expanded')).toBe('true');
    click(document.body);
    expect(wrap.classList.contains('open')).toBe(false);
  });
});

describe('Tarefas Delegadas — teclado e leitores de tela', () => {
  it('filtros têm rótulos e a ordenação anuncia a ativa', async () => {
    await open([makeTask({ name: 'Delegada', createdById: me.id, responsibleId: USERS.sales.id })]);
    expect(unnamedControls(main)).toEqual([]);

    const sort = key => $(`.deleg-sort [data-sort="${key}"]`, main);
    expect(sort('deadline').getAttribute('aria-pressed')).toBe('true');
    click(sort('end'));
    expect(sort('end').getAttribute('aria-pressed')).toBe('true');
    expect(sort('deadline').getAttribute('aria-pressed')).toBe('false');
  });
});

// ── Nova tarefa delegada ──────────────────────────────────

describe('Nova tarefa delegada', () => {
  const EXTRA_TYPES = [
    ...TYPES,
    { id: 'at-bo',    name: 'Campanha',  sectorIds: ['s2'] },
    { id: 'at-admin', name: 'Auditoria', sectorIds: ['s4'] },
  ];
  const EXTRA_CATS = [
    ...CATEGORIES,
    { id: 'c-email', name: 'E-mail marketing', activityTypeId: 'at-bo',    sectorIds: ['s2'] },
    { id: 'c-aud',   name: 'Contas',           activityTypeId: 'at-admin', sectorIds: ['s4'] },
  ];
  const external = { id: 'ext-1', name: 'Cliente Externo', initials: 'CE', external: true };

  async function openNew(tasks = []) {
    seedWorld({ tasks, types: EXTRA_TYPES, categories: EXTRA_CATS, users: [...Object.values(USERS), external] });
    signInAs(me);
    main = mountAppShell();
    await initDelegated(main);
    await settle(1);
    click($('#deleg-new', main));
    await waitFor(() => expect($('#dl-step-people')).not.toBeNull());
  }

  const person = id => $(`#dl-step-people input[type="checkbox"][value="${id}"]`);
  const peopleIds = () => $$('#dl-step-people input[type="checkbox"]').filter(c => !c.closest('[hidden]')).map(c => c.value);

  async function pick(...userIds) {
    userIds.forEach(id => check(person(id)));
    click($('#dl-next'));
    await settle(1);
  }

  function fillForm({ name = 'Relatório mensal', type = 'at-dev', cat = 'c-bug', deadline = '2026-10-20' } = {}) {
    typeInto($('#fc-name'), name);
    choose($('#fc-at'), type);
    choose($('#fc-cat'), cat);
    $('#fc-deadline').value = deadline;
  }

  it('a tela tem o botão "Nova tarefa delegada", que abre o modal de delegar', async () => {
    await openNew();
    expect(text($('#deleg-new', main))).toBe('Nova tarefa delegada');
    expect(modal().getAttribute('aria-label')).toBe('Nova tarefa delegada');
  });

  it('primeiro passo: para quem é a tarefa — só usuários do sistema, sem eu mesma, por nome', async () => {
    await openNew();
    expect(text($('#dl-title'))).toBe('Para quem é a tarefa?');
    // Bruno TI, Carla Vendas, Diego Admin, Eva Gestão
    expect(peopleIds()).toEqual([USERS.dev2.id, USERS.sales.id, USERS.admin.id, USERS.manager.id]);
    expect($('#dl-step-form').hidden).toBe(true);
  });

  it('sem nenhuma pessoa escolhida não dá para avançar', async () => {
    await openNew();
    expect($('#dl-next').disabled).toBe(true);
    check(person(USERS.sales.id));
    expect($('#dl-next').disabled).toBe(false);
    expect(text($('#dl-count'))).toBe('1 pessoa escolhida');
    check(person(USERS.dev2.id));
    expect(text($('#dl-count'))).toBe('2 pessoas escolhidas');
    check(person(USERS.sales.id), false);
    check(person(USERS.dev2.id), false);
    expect($('#dl-next').disabled).toBe(true);
  });

  it('o filtro por nome esconde as outras pessoas, sem desmarcar ninguém', async () => {
    await openNew();
    check(person(USERS.sales.id));
    typeInto($('#dl-search'), 'bru');
    expect(peopleIds()).toEqual([USERS.dev2.id]);
    typeInto($('#dl-search'), '');
    expect(person(USERS.sales.id).checked).toBe(true);
  });

  it('tipos = os dos setores das pessoas escolhidas, com o nome do setor ao lado; nunca Admin/Gestão', async () => {
    await openNew();
    await pick(USERS.dev2.id, USERS.sales.id);   // T.I e Vendas
    expect($('#dl-step-people').hidden).toBe(true);
    expect($('#dl-step-form').hidden).toBe(false);
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-dev', 'at-reuniao', 'at-venda']);
    expect(optionLabels($('#fc-at')).slice(1)).toEqual([
      'Desenvolvimento — T.I', 'Reunião — Todos os setores', 'Prospecção — Vendas',
    ]);
    choose($('#fc-at'), 'at-venda');
    expect(optionValues($('#fc-cat'))).toEqual(['', 'c-cliente']);
  });

  it('"Mostrar todos os setores" mostra os outros setores, mas nunca Admin e Gestão', async () => {
    await openNew();
    await pick(USERS.sales.id);
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-reuniao', 'at-venda']);

    check($('#fc-all-sectors'));
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-dev', 'at-reuniao', 'at-venda', 'at-bo']);
    expect(optionLabels($('#fc-at'))).toContain('Campanha — Backoffice Digital');
    choose($('#fc-at'), 'at-bo');
    expect(optionValues($('#fc-cat'))).toEqual(['', 'c-email']);

    // desmarcar: o tipo escolhido deixa de valer e a categoria volta ao início
    check($('#fc-all-sectors'), false);
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-reuniao', 'at-venda']);
    expect($('#fc-at').value).toBe('');
    expect(optionValues($('#fc-cat'))).toEqual(['']);
  });

  it('pessoa só de Gestão: nenhum tipo do setor dela, com aviso; "Mostrar todos" libera os outros', async () => {
    await openNew();
    await pick(USERS.manager.id);
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-reuniao']);
    expect($('#dl-hint').hidden).toBe(false);
    expect(text($('#dl-hint'))).toContain('Mostrar todos os setores');
    check($('#fc-all-sectors'));
    expect(optionValues($('#fc-at'))).toEqual(['', 'at-dev', 'at-reuniao', 'at-venda', 'at-bo']);
    expect($('#dl-hint').hidden).toBe(true);
  });

  it('salvar com 2 pessoas cria 2 tarefas iguais, uma para cada, e as duas aparecem na lista', async () => {
    await openNew();
    await pick(USERS.dev2.id, USERS.sales.id);
    expect(text($('#mc-save'))).toBe('Criar 2 tarefas');
    fillForm();
    click($('#mc-save'));
    await waitFor(() => expect(names()).toHaveLength(2));

    const created = __all('tasks');
    expect(created.map(t => t.responsibleId).sort()).toEqual([USERS.dev2.id, USERS.sales.id].sort());
    for (const t of created) {
      expect(t).toMatchObject({
        type: 'task', name: 'Relatório mensal', activityTypeId: 'at-dev', categoryId: 'c-bug',
        deadline: '2026-10-20', createdById: me.id, status: 'Para Fazer',
      });
    }
    expect(names()).toEqual(['Relatório mensal', 'Relatório mensal']);
    expect(lastToast()).toContain('2 tarefas criadas!');
    expect(modal()).toBeNull();
  });

  it('uma pessoa só: "Criar Tarefa" e uma tarefa criada', async () => {
    await openNew();
    await pick(USERS.sales.id);
    expect(text($('#mc-save'))).toBe('Criar Tarefa');
    fillForm({ type: 'at-venda', cat: 'c-cliente' });
    click($('#mc-save'));
    await waitFor(() => expect(names()).toEqual(['Relatório mensal']));
    expect(__all('tasks')[0].responsibleId).toBe(USERS.sales.id);
    expect(lastToast()).toContain('Tarefa criada!');
  });

  it('campos obrigatórios continuam valendo', async () => {
    await openNew();
    await pick(USERS.sales.id);
    click($('#mc-save'));
    await settle();
    expect(lastToast()).toContain('Preencha os campos obrigatórios.');
    expect(__all('tasks')).toEqual([]);
  });

  it('"Para: …" volta ao primeiro passo sem perder o que já foi preenchido', async () => {
    await openNew();
    await pick(USERS.sales.id);
    expect(text($('#dl-back'))).toContain('Carla Vendas');
    typeInto($('#fc-name'), 'Guardado');
    choose($('#fc-at'), 'at-venda');

    click($('#dl-back'));
    expect($('#dl-step-people').hidden).toBe(false);
    expect(person(USERS.sales.id).checked).toBe(true);
    await pick(USERS.dev2.id);   // agora Bruno e Carla

    expect($('#fc-name').value).toBe('Guardado');
    expect($('#fc-at').value).toBe('at-venda');            // continua disponível
    expect(optionValues($('#fc-at'))).toContain('at-dev');  // T.I entrou
    expect(text($('#dl-back'))).toContain('Bruno TI');
    expect(text($('#mc-save'))).toBe('Criar 2 tarefas');
  });

  it('se a gravação falha, nada é criado e o modal continua aberto', async () => {
    await openNew();
    await pick(USERS.dev2.id, USERS.sales.id);
    fillForm();
    __failNext('batch', 'unavailable', 'Sem conexão');
    click($('#mc-save'));
    await settle();
    expect(__all('tasks')).toEqual([]);
    expect(lastToast()).toContain('Sem conexão');
    expect(modal()).not.toBeNull();
    expect($('#mc-save').disabled).toBe(false);
  });

  it('teclado e leitores de tela: campos com nome e foco no lugar certo', async () => {
    await openNew();
    expect(document.activeElement).toBe($('#dl-search'));
    expect(unnamedControls(modal())).toEqual([]);
    await pick(USERS.sales.id);
    expect(document.activeElement).toBe($('#fc-name'));
    expect(accessibleName($('#fc-all-sectors'))).toBe('Mostrar todos os setores');
  });
});
