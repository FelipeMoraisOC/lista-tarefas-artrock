// Funcionalidade: tarefas criadas ou alteradas fora deste computador (por
// colegas ou pela IA) aparecem sozinhas na tela aberta.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { __doc, __remoteWrite, __watcherCount, stats } from 'firebase/firestore';
import { watchTasks, getTasks, updateTask } from '../../renderer/js/store.js';
import { initTasks } from '../../renderer/js/views/tasks.js';
import { initDashboard } from '../../renderer/js/views/dashboard.js';
import { initDelegated } from '../../renderer/js/views/delegated.js';
import { initBacklog } from '../../renderer/js/views/backlog.js';
import { setDefaultView } from '../../renderer/js/views/tasks-kanban.js';
import { initTaskTimer } from '../../renderer/js/components/task-timer.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import { mountAppShell, $, $$, click, typeInto, text, waitFor, settle } from '../helpers/dom.js';

const me = USERS.dev;
let main, stop;

const agora = () => new Date().toISOString();
const remota = (id, extra = {}) => __remoteWrite('tasks', id, makeTask({ id, updatedAt: agora(), ...extra }));
const cards = () => $$('.task-card-name', main).map(text);
const leiturasCompletas = () => stats.getDocs.filter(n => n === 'tasks').length;

async function abrir(init, tasks = [makeTask({ id: 'A', name: 'Primeira' })]) {
  seedWorld({ tasks });
  signInAs(me);
  main = mountAppShell();
  stop = watchTasks();
  await init(main);
  await settle();
}

beforeEach(() => { stop = null; });
afterEach(() => stop?.());

describe('Tarefas ao vivo', () => {
  it('Minhas Tarefas: a tarefa criada pela IA aparece, sem reler a coleção', async () => {
    await abrir(initTasks);
    const antes = leiturasCompletas();
    remota('B', { name: 'Criada pela IA' });
    await waitFor(() => expect(cards()).toContain('Criada pela IA'));
    expect(text($('#cnt-all'))).toBe('2');
    expect(leiturasCompletas()).toBe(antes);
  });

  it('a busca digitada continua valendo', async () => {
    await abrir(initTasks);
    typeInto($('#search-input'), 'prim');
    remota('B', { name: 'Outra' });
    await waitFor(() => expect(text($('#cnt-all'))).toBe('2'));
    expect(cards()).toEqual(['Primeira']);
    expect($('#search-input').value).toBe('prim');
  });

  it('Kanban: não refaz o quadro no meio de um arraste', async () => {
    setDefaultView(me.id, 'kanban');
    await abrir(initTasks, [makeTask({ id: 'A', statusChangedAt: agora() })]);
    const item = $('.kb-item[data-id="A"]', main);
    item.dispatchEvent(new Event('dragstart', { bubbles: true }));
    remota('B', { name: 'Chegou', statusChangedAt: agora() });
    await settle();
    expect(item.isConnected).toBe(true);
    item.dispatchEvent(new Event('dragend', { bubbles: true }));
    await waitFor(() => expect($('.kb-item[data-id="B"]', main)).not.toBeNull());
  });

  it('tarefa excluída por outra pessoa some', async () => {
    await abrir(initTasks, [makeTask({ id: 'A', name: 'Primeira', updatedAt: agora() })]);
    __remoteWrite('tasks', 'A', null);
    await waitFor(() => expect(cards()).toEqual([]));
  });

  it('Dashboard: atualiza só quando a mudança é minha', async () => {
    await abrir(initDashboard);
    const tela = main.firstElementChild;
    remota('X', { responsibleId: USERS.sales.id });
    await settle();
    expect(main.firstElementChild).toBe(tela);
    remota('B');
    await waitFor(() => expect(text($('.stat-value', main))).toBe('2'));
  });

  it('Delegadas e Backlog também', async () => {
    await abrir(initDelegated);
    remota('B', { responsibleId: USERS.dev2.id });
    await waitFor(() => expect(text($('#deleg-count'))).toBe('1'));

    await initBacklog(main);
    click($('#bl-types [data-type="__all"]'));
    expect(text($('#bl-count'))).toBe('2');
    remota('C');
    await waitFor(() => expect(text($('#bl-count'))).toBe('3'));
  });

  it('as escritas deste computador não disparam o aviso', async () => {
    await abrir(initTasks);
    let avisos = 0;
    const ouvir = () => avisos++;
    window.addEventListener('tasks-synced', ouvir);
    await updateTask('A', { priority: 'Alta' });
    await settle();
    window.removeEventListener('tasks-synced', ouvir);
    expect(avisos).toBe(0);
  });

  it('mudança durante uma leitura: a próxima leitura já vem certa', async () => {
    seedWorld({ tasks: [makeTask({ id: 'A' })] });
    signInAs(me);
    stop = watchTasks();
    await settle();
    remota('B');
    expect((await getTasks()).map(t => t.id)).toEqual(['A', 'B']);
  });

  it('depois de parar, não escuta mais', () => {
    const parar = watchTasks();
    expect(__watcherCount()).toBe(1);
    parar();
    expect(__watcherCount()).toBe(0);
  });
});

describe('Timer: tarefa ativa concluída pela IA', () => {
  const ativa = () => makeTask({ id: 'A', status: 'Em Andamento', hoursInvested: 0.5 });
  const rodando = () => $('#task-timer .tt-item.is-running');

  it('com horas informadas, valem as horas informadas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await abrir(() => initTaskTimer(me, {}), [ativa()]);
    click($('#tt-toggle'));
    vi.setSystemTime(Date.now() + 60_000);        // 1 minuto ainda não gravado
    remota('A', { status: 'Concluído', hoursInvested: 3 });
    await waitFor(() => expect(rodando()).toBeNull());
    await settle();
    expect(__doc('tasks', 'A').hoursInvested).toBe(3);
  });

  it('sem horas novas, o tempo em aberto do timer não se perde', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await abrir(() => initTaskTimer(me, {}), [ativa()]);
    click($('#tt-toggle'));
    vi.setSystemTime(Date.now() + 360_000);       // 6 minutos = 0,1h
    remota('A', { status: 'Concluído', hoursInvested: 0.5 });
    await waitFor(() => expect(rodando()).toBeNull());
    expect(__doc('tasks', 'A')).toMatchObject({ status: 'Concluído' });
    expect(__doc('tasks', 'A').hoursInvested).toBeCloseTo(0.6, 3);
  });
});
