// Funcionalidade: Duplicar tarefa — no detalhe, "Duplicar" (acima de "Excluir")
// abre o modal de Nova Tarefa já preenchido; a tarefa só é criada ao salvar.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { __all, __doc } from 'firebase/firestore';
import { openTaskDetail } from '../../renderer/js/views/modals.js';
import { seedWorld, signInAs, makeTask, makeSubtask, USERS } from '../helpers/world.js';
import { mountAppShell, $, $$, click, typeInto, choose, waitFor, text, modal, lastToast, accessibleName } from '../helpers/dom.js';

const me = USERS.dev;

const ORIGINAL = () => makeTask({
  id: 'orig',
  name: 'Relatório mensal',
  description: 'Juntar os **números** do mês',
  status: 'Concluído',
  activityTypeId: 'at-dev',
  categoryId: 'c-feature',
  requesterId: USERS.admin.id,
  responsibleId: USERS.dev2.id,
  createdById: me.id,
  deadline: '2026-10-20',
  priority: 'Alta',
  startDate: '2026-10-01',
  endDate: '2026-10-05',
  completionPercent: 100,
  hoursInvested: 6,
  dailyHours: { '2026-10-01': 6 },
  checklist: [{ id: 'c1', text: 'Planilha', done: true }, { id: 'c2', text: 'Gráficos', done: false }],
  comments: [{ id: 'm1', userId: me.id, text: 'ok', createdAt: '2026-10-05T10:00:00.000Z' }],
});

async function openDetail(task, { as = me, others = [] } = {}) {
  seedWorld({ tasks: [task, ...others] });
  signInAs(as);
  mountAppShell();
  await openTaskDetail(task, vi.fn());
}

async function duplicate() {
  click($('#dd-duplicate'));
  await waitFor(() => expect($('#fc-name')).not.toBeNull());
}

const created = () => __all('tasks').filter(t => t.id !== 'orig' && t.id !== 'pai');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-10-13T12:00:00Z'), toFake: ['Date'] });
});

describe('Duplicar tarefa', () => {
  it('"Duplicar" fica na seção Ações, acima de "Excluir"', async () => {
    await openDetail(ORIGINAL());
    const buttons = $$('#dd-actions button', modal()).filter(b => b.offsetParent !== undefined).map(b => b.id);
    expect(buttons.indexOf('dd-duplicate')).toBeGreaterThanOrEqual(0);
    expect(buttons.indexOf('dd-duplicate')).toBeLessThan(buttons.indexOf('dd-delete'));
    expect(accessibleName($('#dd-duplicate'))).toBe('Duplicar tarefa');
  });

  it('abre "Nova tarefa" com os mesmos campos — menos início, conclusão, horas e % — e ainda não cria nada', async () => {
    await openDetail(ORIGINAL());
    await duplicate();

    expect(accessibleName(modal())).toBe('Nova tarefa');
    expect(text($('.tc-dup-note'))).toContain('Cópia de "Relatório mensal"');
    expect($('#fc-name').value).toBe('Relatório mensal');
    expect($('#fc-desc').value).toBe('Juntar os **números** do mês');
    expect($('#fc-at').value).toBe('at-dev');
    expect($('#fc-cat').value).toBe('c-feature');
    expect($('#fc-requester').value).toBe(USERS.admin.id);
    expect(text($('#mc-pick-resp'))).toContain('Bruno TI');
    expect($('#fc-deadline').value).toBe('2026-10-20');
    expect($('#fc-priority').value).toBe('Alta');

    expect($('#fc-status').value).toBe('Para Fazer');
    expect($('#fc-start').value).toBe('');
    expect($('#fc-end').value).toBe('');
    expect($('#fc-hours').value).toBe('');
    expect($('#fc-pct').value).toBe('0');
    expect(text($('.tc-dup-note'))).toContain('2 itens');

    expect(created()).toEqual([]);
  });

  it('salvar cria uma tarefa nova; a original não muda', async () => {
    await openDetail(ORIGINAL());
    await duplicate();
    click($('#mc-save'));
    await waitFor(() => expect(created()).toHaveLength(1));

    const [copy] = created();
    expect(copy).toMatchObject({
      type: 'task', parentId: null, status: 'Para Fazer', name: 'Relatório mensal',
      description: 'Juntar os **números** do mês', activityTypeId: 'at-dev', categoryId: 'c-feature',
      requesterId: USERS.admin.id, responsibleId: USERS.dev2.id, createdById: me.id,
      deadline: '2026-10-20', priority: 'Alta',
      startDate: null, endDate: null, completionPercent: 0, hoursInvested: null, comments: [],
    });
    expect(copy.dailyHours).toBeUndefined();
    expect(copy.checklist.map(i => [i.text, i.done])).toEqual([['Planilha', false], ['Gráficos', false]]);
    expect(copy.checklist.map(i => i.id)).not.toContain('c1');      // itens novos, não os mesmos
    expect(__doc('tasks', 'orig')).toEqual(ORIGINAL());
  });

  it('Cancelar não cria nada', async () => {
    await openDetail(ORIGINAL());
    await duplicate();
    click($('#mc-cancel'));
    expect(modal()).toBeNull();
    expect(created()).toEqual([]);
  });

  it('duplicar uma sub-tarefa cria outra sub-tarefa do mesmo pai', async () => {
    const pai = makeTask({ id: 'pai', name: 'Projeto', hoursInvested: 10, createdById: me.id });
    const sub = makeSubtask(pai, { id: 'orig', name: 'Etapa 1', createdById: me.id, deadline: '2026-10-25' });
    await openDetail(sub, { others: [pai] });
    await duplicate();
    expect(accessibleName(modal())).toBe('Nova sub-tarefa');
    click($('#mc-save'));
    await waitFor(() => expect(created()).toHaveLength(1));
    expect(created()[0]).toMatchObject({ type: 'subtask', parentId: 'pai', name: 'Etapa 1', deadline: '2026-10-25' });
  });

  it('quem só pode visualizar a tarefa também pode duplicar (Excluir não aparece)', async () => {
    const alheia = makeTask({ id: 'orig', name: 'Tarefa da Carla', createdById: USERS.sales.id, responsibleId: USERS.sales.id,
      activityTypeId: 'at-reuniao', categoryId: 'c-alinhamento' });
    await openDetail(alheia);
    expect(modal().classList.contains('tc-readonly')).toBe(true);
    expect($('#dd-delete-action').closest('.tc-edit-only')).not.toBeNull();
    await duplicate();
    click($('#mc-save'));
    await waitFor(() => expect(created()).toHaveLength(1));
    expect(created()[0]).toMatchObject({ name: 'Tarefa da Carla', createdById: me.id });
  });

  it('com alterações não salvas no detalhe, pede para salvar antes de duplicar', async () => {
    await openDetail(ORIGINAL());
    choose($('#dd-priority'), 'Baixa');
    click($('#dd-duplicate'));
    expect(lastToast()).toContain('Salve as alterações');
    expect($('#fc-name')).toBeNull();
    expect($('#dd-name-view')).not.toBeNull();
  });

  it('tarefa do Backlog: a cópia abre no modo Backlog, com o mesmo setor e sem responsável', async () => {
    const backlog = makeTask({ id: 'orig', name: 'Item do backlog', sectorId: 's1', responsibleId: null, createdById: me.id });
    await openDetail(backlog);
    await duplicate();
    expect($('#fc-sector').value).toBe('s1');
    expect(text($('#mc-pick-resp'))).toContain('Sem responsável');
    click($('#mc-save'));
    await waitFor(() => expect(created()).toHaveLength(1));
    expect(created()[0]).toMatchObject({ sectorId: 's1', responsibleId: null });
  });
});
