// Funcionalidade: Minhas Tarefas em Kanban — uma coluna por status; arrastar
// (ou "Mover", pelo teclado) muda o status. Mesma busca e ordenação da lista.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { __doc, __failNext, stats } from 'firebase/firestore';
import { initTasks } from '../../renderer/js/views/tasks.js';
import { setDefaultView } from '../../renderer/js/views/tasks-kanban.js';
import { initTaskTimer } from '../../renderer/js/components/task-timer.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import {
  mountAppShell, $, $$, click, typeInto, text, modal, waitFor, lastToast, pressKey, accessibleName, unnamedControls,
} from '../helpers/dom.js';

const me = USERS.dev;
let main;

const TASKS = () => [
  makeTask({ id: 'todo1', name: 'Planejar sprint', status: 'Para Fazer', priority: 'Baixa', deadline: '2026-10-20', statusChangedAt: '2026-10-05T10:00:00.000Z' }),
  makeTask({ id: 'todo2', name: 'Corrigir login', status: 'Para Fazer', priority: 'Alta', deadline: '2026-10-09', statusChangedAt: '2026-09-20T10:00:00.000Z' }),
  makeTask({ id: 'prog1', name: 'Deploy', status: 'Em Andamento', hoursInvested: 2, startDate: '2026-10-01', statusChangedAt: '2026-10-01T10:00:00.000Z' }),
  makeTask({ id: 'done1', name: 'Ata da reunião', status: 'Concluído', hoursInvested: 1, startDate: '2026-10-02', endDate: '2026-10-02', completionPercent: 100, statusChangedAt: '2026-10-02T17:00:00.000Z' }),
  makeTask({ id: 'old1', name: 'Relatório antigo', status: 'Concluído', hoursInvested: 3, startDate: '2026-07-01', endDate: '2026-07-01', completionPercent: 100, statusChangedAt: '2026-07-01T17:00:00.000Z' }),
  makeTask({ id: 'other', name: 'De outra pessoa', status: 'Para Fazer', responsibleId: USERS.sales.id, statusChangedAt: '2026-10-05T10:00:00.000Z' }),
];

async function open(tasks = TASKS(), { kanban = true } = {}) {
  seedWorld({ tasks });
  signInAs(me);
  main = mountAppShell();
  if (kanban) setDefaultView(me.id, 'kanban');
  await initTasks(main);
}

const col = status => $(`.kb-col[data-status="${status}"]`, main);
const cardsIn = status => $$('.kb-item .task-card-name', col(status)).map(text);
const item = id => $(`.kb-item[data-id="${id}"]`, main);
const viewBtn = v => $(`.tasks-view-btn[data-view="${v}"]`, main);

function drag(id, status) {
  item(id).dispatchEvent(new Event('dragstart', { bubbles: true }));
  const target = col(status);
  const over = new Event('dragover', { bubbles: true, cancelable: true });
  target.dispatchEvent(over);
  target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
  item(id)?.dispatchEvent(new Event('dragend', { bubbles: true }));
  return over;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-10-07T12:00:00Z'), toFake: ['Date'] });
});

describe('Kanban — visualização', () => {
  it('três colunas, uma por status, com a contagem; só as minhas tarefas', async () => {
    await open();
    expect($$('.kb-col', main).map(c => c.dataset.status)).toEqual(['Para Fazer', 'Em Andamento', 'Concluído']);
    expect(cardsIn('Para Fazer').sort()).toEqual(['Corrigir login', 'Planejar sprint']);
    expect(cardsIn('Em Andamento')).toEqual(['Deploy']);
    expect(text($('.kb-col-count', col('Para Fazer')))).toBe('2');
    expect(accessibleName(col('Em Andamento'))).toBe('Em Andamento');
  });

  it('o interruptor alterna Lista ↔ Kanban sem buscar os dados de novo', async () => {
    await open(TASKS(), { kanban: false });
    expect($('#tasks-grid', main).hidden).toBe(false);
    expect($('#tasks-board', main).hidden).toBe(true);
    const reads = stats.getDocs.length;

    click(viewBtn('kanban'));
    expect($('#tasks-board', main).hidden).toBe(false);
    expect($('#tasks-grid', main).hidden).toBe(true);
    expect(viewBtn('kanban').getAttribute('aria-pressed')).toBe('true');
    expect($('.status-tabs', main).hidden).toBe(true);           // as colunas já separam por status
    expect(cardsIn('Em Andamento')).toEqual(['Deploy']);

    click(viewBtn('list'));
    expect($('#tasks-grid', main).hidden).toBe(false);
    expect(stats.getDocs.length).toBe(reads);
  });

  it('a escolha na própria página vale enquanto o app estiver aberto', async () => {
    await open(TASKS(), { kanban: false });
    click(viewBtn('kanban'));
    main = mountAppShell();
    await initTasks(main);
    expect($('#tasks-board', main).hidden).toBe(false);
  });

  it('no Kanban o único filtro é "Últimos X dias" (sem busca nem ordenação); na lista, voltam os da lista', async () => {
    await open();
    expect($('.search-bar', main).hidden).toBe(true);
    expect($('.tasks-sort-buttons', main).hidden).toBe(true);
    expect($('.tasks-sort-label', main).hidden).toBe(true);
    expect($('.kb-filter', main).hidden).toBe(false);
    expect(accessibleName($('#kb-days', main))).toBe('Mostrar tarefas que mudaram de status nos últimos dias');
    expect($('.sort-help-wrap', main).hidden).toBe(false);

    click(viewBtn('list'));
    expect($('.search-bar', main).hidden).toBe(false);
    expect($('.tasks-sort-buttons', main).hidden).toBe(false);
    expect($('.kb-filter', main).hidden).toBe(true);
  });

  it('uma busca digitada na lista não esconde tarefas no Kanban', async () => {
    await open(TASKS(), { kanban: false });
    typeInto($('#search-input', main), 'deploy');
    click(viewBtn('kanban'));
    expect(cardsIn('Para Fazer').sort()).toEqual(['Corrigir login', 'Planejar sprint']);
  });

  it('em cada coluna, a mudança de status mais recente fica no topo; sem esse registro, vale a última modificação', async () => {
    await open([
      makeTask({ name: 'Antiga',   status: 'Para Fazer', statusChangedAt: '2026-10-01T09:00:00.000Z', updatedAt: '2026-10-06T09:00:00.000Z' }),
      makeTask({ name: 'Recente',  status: 'Para Fazer', statusChangedAt: '2026-10-06T18:30:00.000Z' }),
      makeTask({ name: 'Meio',     status: 'Para Fazer', statusChangedAt: '2026-10-06T08:00:00.000Z' }),
      makeTask({ name: 'Sem registro', status: 'Para Fazer', updatedAt: '2026-10-03T10:00:00.000Z' }),
    ]);
    expect(cardsIn('Para Fazer')).toEqual(['Recente', 'Meio', 'Sem registro', 'Antiga']);
  });

  it('o cartão movido vai para o topo da nova coluna', async () => {
    await open([
      makeTask({ id: 'a', name: 'Já em andamento', status: 'Em Andamento', statusChangedAt: '2026-10-07T11:00:00.000Z' }),
      makeTask({ id: 'b', name: 'Vai mudar', status: 'Para Fazer', statusChangedAt: '2026-09-30T10:00:00.000Z' }),
    ]);
    drag('b', 'Em Andamento');
    expect(cardsIn('Em Andamento')).toEqual(['Vai mudar', 'Já em andamento']);
    await waitFor(() => expect(__doc('tasks', 'b').statusChangedAt).toMatch(/^2026-10-07T12:00:00/));   // hora da mudança
  });

  it('"Últimos X dias": começa em 30 e vale para todas as colunas, pela data da mudança de status', async () => {
    await open();
    expect($('#kb-days', main).value).toBe('30');
    expect(cardsIn('Concluído')).toEqual(['Ata da reunião']);           // a de julho fica de fora
    expect(cardsIn('Para Fazer')).toEqual(['Planejar sprint', 'Corrigir login']);

    typeInto($('#kb-days', main), '7');                                  // 01/10 a 07/10
    expect(cardsIn('Para Fazer')).toEqual(['Planejar sprint']);         // a de 20/09 sai
    expect(cardsIn('Em Andamento')).toEqual(['Deploy']);
    expect(text($('.kb-col-count', col('Para Fazer')))).toBe('1');

    typeInto($('#kb-days', main), '120');
    expect(cardsIn('Concluído')).toEqual(['Ata da reunião', 'Relatório antigo']);
  });

  it('avisa quantas tarefas ficaram de fora do período (para ninguém achar que sumiram)', async () => {
    await open();
    expect(text($('#kb-hidden', main))).toBe('1 tarefa mais antiga não aparece.');
    typeInto($('#kb-days', main), '7');
    expect(text($('#kb-hidden', main))).toBe('2 tarefas mais antigas não aparecem.');   // a de 20/09 e a de julho
    typeInto($('#kb-days', main), '120');
    expect(text($('#kb-hidden', main))).toBe('');
  });

  it('o número de dias fica guardado ao voltar para a tela', async () => {
    await open();
    typeInto($('#kb-days', main), '7');
    main = mountAppShell();
    await initTasks(main);
    expect($('#kb-days', main).value).toBe('7');
    expect(cardsIn('Para Fazer')).toEqual(['Planejar sprint']);
  });

  it('número inválido não muda o quadro; ao sair do campo, volta ao último válido', async () => {
    await open();
    const days = $('#kb-days', main);
    typeInto(days, '0');
    expect(cardsIn('Para Fazer')).toEqual(['Planejar sprint', 'Corrigir login']);
    typeInto(days, '');
    days.dispatchEvent(new Event('change', { bubbles: true }));
    expect(days.value).toBe('30');
  });

  it('clicar num cartão abre o detalhe da tarefa', async () => {
    await open();
    click($('.task-card', item('prog1')));
    await waitFor(() => expect(text($('#dd-name-view'))).toBe('Deploy'));
  });

  it('campos e colunas têm nome acessível', async () => {
    await open();
    expect(unnamedControls(main)).toEqual([]);
    expect(accessibleName($('.kb-move-btn', item('todo1')))).toBe('Mover "Planejar sprint" para outra coluna');
  });
});

describe('Kanban — mudar o status', () => {
  it('arrastar de "Para Fazer" para "Em Andamento" grava o status, e a tarefa entra no timer', async () => {
    await open();
    await initTaskTimer(me, {});
    const over = drag('todo1', 'Em Andamento');
    expect(over.defaultPrevented).toBe(true);                    // a coluna aceita a soltura
    expect(cardsIn('Em Andamento').sort()).toEqual(['Deploy', 'Planejar sprint']);
    await waitFor(() => expect(__doc('tasks', 'todo1').status).toBe('Em Andamento'));
    await waitFor(() => expect($('#task-timer .tt-item[data-id="todo1"]')).not.toBeNull());
  });

  it('soltar na mesma coluna não grava nada', async () => {
    await open();
    const before = __doc('tasks', 'todo1').updatedAt;
    drag('todo1', 'Para Fazer');
    await vi.waitFor(() => expect(cardsIn('Para Fazer')).toHaveLength(2));
    expect(__doc('tasks', 'todo1').updatedAt).toBe(before);
  });

  it('para "Concluído" com horas: conclui com 100% e início/fim preenchidos com hoje', async () => {
    await open([makeTask({ id: 'x', name: 'Com horas', status: 'Em Andamento', hoursInvested: 1.5, statusChangedAt: '2026-10-06T10:00:00.000Z' })]);
    drag('x', 'Concluído');
    await waitFor(() => expect(__doc('tasks', 'x')).toMatchObject({
      status: 'Concluído', completionPercent: 100, startDate: '2026-10-07', endDate: '2026-10-07',
    }));
    expect(cardsIn('Concluído')).toEqual(['Com horas']);
  });

  it('para "Concluído" sem horas: não conclui, avisa e abre o detalhe para registrar as horas', async () => {
    await open();
    drag('todo1', 'Concluído');
    expect(lastToast()).toContain('registre as horas investidas');
    expect(cardsIn('Para Fazer')).toContain('Planejar sprint');
    await waitFor(() => expect(text($('#dd-name-view'))).toBe('Planejar sprint'));
    expect(__doc('tasks', 'todo1').status).toBe('Para Fazer');
  });

  it('tirar de "Concluído" apaga a data de conclusão', async () => {
    await open();
    drag('done1', 'Em Andamento');
    await waitFor(() => expect(__doc('tasks', 'done1')).toMatchObject({ status: 'Em Andamento', endDate: null }));
  });

  it('falha ao gravar: o cartão volta para a coluna de antes e o app avisa', async () => {
    await open();
    __failNext('updateDoc', 'unavailable', 'Sem conexão');
    drag('todo1', 'Em Andamento');
    await waitFor(() => expect(lastToast()).toContain('Não foi possível mover'));
    expect(cardsIn('Para Fazer')).toContain('Planejar sprint');
    expect(__doc('tasks', 'todo1').status).toBe('Para Fazer');
  });

  it('teclado: "Mover" mostra as outras colunas; escolher move e o foco segue o cartão', async () => {
    await open();
    click($('.kb-move-btn', item('todo1')));
    const options = $$('.kb-move-pop:not([hidden]) [data-move]', main);
    expect(options.map(text)).toEqual(['Em Andamento', 'Concluído']);
    click(options[0]);
    expect(cardsIn('Em Andamento')).toContain('Planejar sprint');
    expect(document.activeElement).toBe($('.task-card', item('todo1')));
    await waitFor(() => expect(__doc('tasks', 'todo1').status).toBe('Em Andamento'));
  });

  it('teclado: Alt+→ e Alt+← levam o cartão para a coluna vizinha', async () => {
    await open();
    pressKey($('.task-card', item('prog1')), 'ArrowRight', { altKey: true });
    await waitFor(() => expect(__doc('tasks', 'prog1').status).toBe('Concluído'));
    pressKey($('.task-card', item('prog1')), 'ArrowLeft', { altKey: true });
    await waitFor(() => expect(__doc('tasks', 'prog1').status).toBe('Em Andamento'));
    expect(document.activeElement).toBe($('.task-card', item('prog1')));
  });
});
