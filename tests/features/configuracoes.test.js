// Funcionalidade: Configurações (perfil, timer, recarregar, sair).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { __doc, __failNext } from 'firebase/firestore';
import { authCalls } from 'firebase/auth';
import { initSettings } from '../../renderer/js/views/settings.js';
import { initTaskTimer, getAutoStop } from '../../renderer/js/components/task-timer.js';
import { getDefaultView } from '../../renderer/js/views/tasks-kanban.js';
import { getFirebaseUser } from '../../renderer/js/auth.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import { mountAppShell, $, click, check, choose, text, lastToast, optionLabels, accessibleName } from '../helpers/dom.js';

const me = USERS.dev;
let main, reload;

async function open({ timerRunningFor = 0, as = me } = {}) {
  seedWorld({ tasks: [makeTask({ id: 'A', status: 'Em Andamento', hoursInvested: 1 })] });
  signInAs(as);
  main = mountAppShell();
  await initTaskTimer(me, {});
  if (timerRunningFor) {
    click($('#tt-toggle'));
    await vi.advanceTimersByTimeAsync(timerRunningFor);
  }
  reload = vi.fn();
  await initSettings(main, { reload });
}

const secondsOf = id => Math.round(__doc('tasks', id).hoursInvested * 3600);
const flush = () => vi.advanceTimersByTimeAsync(300);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-26T12:00:00Z') });
});

describe('Configurações', () => {
  it('mostra meu perfil: nome, cargo, email e setores', async () => {
    await open();
    expect(text($('.set-name', main))).toBe('Ana Dev');
    expect(text(main)).toContain('Desenvolvedora · ana@artrock.test');
    expect(text(main)).toContain('Setores: T.I');
  });

  it('desligar o timer salva o tempo, pausa e esconde o painel; religar mostra de novo', async () => {
    await open({ timerRunningFor: 20_000 });
    const sw = $('#set-timer', main);
    expect(sw.checked).toBe(true);

    check(sw, false);
    await flush();
    expect(secondsOf('A')).toBe(3600 + 20);
    expect($('#task-timer').classList.contains('hidden')).toBe(true);
    expect(lastToast()).toContain('Timer desativado. O tempo em andamento foi salvo.');

    check(sw, true);
    await flush();
    expect($('#task-timer').classList.contains('hidden')).toBe(false);
    expect(lastToast()).toContain('Timer ativado.');
  });

  it('a preferência do timer é lembrada ao voltar na tela', async () => {
    await open();
    check($('#set-timer', main), false);
    await flush();
    await initSettings(main, { reload });
    expect($('#set-timer', main).checked).toBe(false);
  });

  it('"Recarregar" salva o tempo do timer antes de recarregar', async () => {
    await open({ timerRunningFor: 30_000 });
    click($('#set-reload', main));
    await flush();
    expect(secondsOf('A')).toBe(3600 + 30);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('"Sair" salva o timer, encerra a sessão e o próximo login abre no Dashboard', async () => {
    await open({ timerRunningFor: 10_000 });
    history.replaceState(null, '', '#settings');
    click($('#set-logout', main));
    await flush();
    expect(secondsOf('A')).toBe(3600 + 10);
    expect(authCalls.signOut).toBe(1);
    expect(getFirebaseUser()).toBeNull();
    expect(location.hash).toBe('#dashboard');
  });
});

describe('Configurações — visualização de Minhas Tarefas', () => {
  it('escolhe se Minhas Tarefas abre em Lista (padrão) ou Kanban', async () => {
    await open();
    const select = $('#set-tasks-view', main);
    expect(accessibleName(select)).toBe('Abrir Minhas Tarefas em');
    expect(optionLabels(select)).toEqual(['Lista', 'Kanban']);
    expect(select.value).toBe('list');

    choose(select, 'kanban');
    expect(getDefaultView(me.id)).toBe('kanban');
    expect(lastToast()).toContain('Minhas Tarefas vai abrir em Kanban');

    await initSettings(main, { reload });
    expect($('#set-tasks-view', main).value).toBe('kanban');
  });
});

describe('Configurações — parada automática do timer', () => {
  it('vem desligada, às 17:30; ligar e trocar o horário fica salvo', async () => {
    await open();
    const box = $('#set-autostop', main);
    const time = $('#set-autostop-time', main);
    expect(accessibleName(box)).toBe('Parar o timer automaticamente');
    expect(accessibleName(time)).toBe('Horário da parada automática');
    expect(box.checked).toBe(false);
    expect(time.value).toBe('17:30');
    expect(time.disabled).toBe(true);

    check(box);
    expect(time.disabled).toBe(false);
    expect(getAutoStop(me.id)).toEqual({ enabled: true, time: '17:30' });
    expect(lastToast()).toContain('O timer vai parar sozinho às 17:30');

    time.value = '18:00';
    time.dispatchEvent(new Event('change', { bubbles: true }));
    expect(getAutoStop(me.id)).toEqual({ enabled: true, time: '18:00' });
    expect(lastToast()).toContain('às 18:00');

    await initSettings(main, { reload });
    expect($('#set-autostop', main).checked).toBe(true);
    expect($('#set-autostop-time', main).value).toBe('18:00');

    check($('#set-autostop', main), false);
    expect(getAutoStop(me.id).enabled).toBe(false);
    expect(lastToast()).toContain('desligada');
  });

  it('horário apagado: volta ao último horário válido', async () => {
    await open();
    check($('#set-autostop', main));
    const time = $('#set-autostop-time', main);
    time.value = '';
    time.dispatchEvent(new Event('change', { bubbles: true }));
    expect(time.value).toBe('17:30');
    expect(getAutoStop(me.id).time).toBe('17:30');
  });
});

describe('Configurações — PRESET Dashboard Equipe', () => {
  const choice = days => $(`input[name="set-team-days"][value="${days}"]`, main);

  it('só aparece para o setor Admin', async () => {
    await open();
    expect(choice(14)).toBeNull();
    expect(text(main)).not.toContain('PRESET Dashboard Equipe');
  });

  it('Admin escolhe o período padrão (7, 14 ou 30 dias); começa em 14', async () => {
    await open({ as: USERS.admin });
    expect(text(main)).toContain('PRESET Dashboard Equipe');
    expect(choice(14).checked).toBe(true);

    check(choice(30));
    await flush();
    expect(__doc('users', USERS.admin.id).teamDashboard.defaultDays).toBe(30);
    expect(lastToast()).toContain('Últimos 30 dias');

    await initSettings(main, { reload });
    expect(choice(30).checked).toBe(true);
  });

  it('falha ao salvar: avisa e volta a escolha anterior', async () => {
    await open({ as: USERS.admin });
    __failNext('updateDoc', 'unavailable', 'Sem conexão');
    check(choice(7));
    await flush();
    expect(lastToast()).toContain('Não foi possível salvar');
    expect(choice(14).checked).toBe(true);
  });
});

describe('Configurações — navegador para abrir links', () => {
  const BROWSERS = [
    { id: 'Brave', name: 'Brave', path: 'C:\brave.exe' },
    { id: 'Google Chrome', name: 'Google Chrome', path: 'C:\chrome.exe' },
  ];

  beforeEach(() => {
    window.appLinks = { listBrowsers: vi.fn(async () => BROWSERS), open: vi.fn(), onOpenRequest: vi.fn() };
  });
  afterEach(() => { delete window.appLinks; });

  it('lista o navegador padrão do Windows e os instalados; a escolha fica salva', async () => {
    await open();
    const select = $('#set-browser', main);
    expect(accessibleName(select)).toBe('Navegador para abrir links');
    expect(optionLabels(select)).toEqual(['Navegador padrão do Windows', 'Brave', 'Google Chrome']);
    expect(select.value).toBe('');

    choose(select, 'Google Chrome');
    expect(localStorage.getItem(`artrock:link-browser:${me.id}`)).toBe('Google Chrome');
    expect(lastToast()).toContain('Links vão abrir no Google Chrome');

    await initSettings(main, { reload });
    expect($('#set-browser', main).value).toBe('Google Chrome');

    choose($('#set-browser', main), '');
    expect(localStorage.getItem(`artrock:link-browser:${me.id}`)).toBeNull();
  });

  it('navegador escolhido que não está mais instalado aparece como "não encontrado"', async () => {
    localStorage.setItem(`artrock:link-browser:${me.id}`, 'Opera');
    await open();
    expect($('#set-browser', main).value).toBe('Opera');
    expect(text($('#set-browser', main).selectedOptions[0])).toBe('Opera (não encontrado — abre no padrão)');
  });

  it('sem nenhum navegador detectado: só o padrão do Windows', async () => {
    window.appLinks.listBrowsers.mockResolvedValue([]);
    await open();
    expect(optionLabels($('#set-browser', main))).toEqual(['Navegador padrão do Windows']);
  });
});

