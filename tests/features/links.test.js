// Funcionalidade: links externos — nunca abrem dentro do app; antes de abrir
// no navegador, o app pergunta (evita abrir um link por clique sem querer).
// A ponte do Electron (window.appLinks, ver preload.js) é falsa aqui.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { openTaskDetail } from '../../renderer/js/views/modals.js';
import { initExternalLinks, teardownExternalLinks } from '../../renderer/js/components/external-links.js';
import { seedWorld, signInAs, makeTask, USERS } from '../helpers/world.js';
import { mountAppShell, $, click, text, modal, waitFor, lastToast, pressKey, accessibleName } from '../helpers/dom.js';

const me = USERS.dev;
const BROWSERS = [
  { id: 'Brave', name: 'Brave', path: 'C:\\brave.exe' },
  { id: 'Google Chrome', name: 'Google Chrome', path: 'C:\\chrome.exe' },
];

let fromMain;   // pedido de confirmação vindo do processo principal

beforeEach(async () => {
  window.appLinks = {
    listBrowsers: vi.fn(async () => BROWSERS),
    open: vi.fn(async () => ({ ok: true, fallback: false })),
    onOpenRequest: vi.fn(cb => { fromMain = cb; }),
  };
  window.marked = { parse: s => s.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>') };   // markdown mínimo
  seedWorld({ tasks: [makeTask({ id: 'A', name: 'Tarefa A', description: 'Ver [o site](https://artrock.com.br/pedido?id=7)' })] });
  signInAs(me);
  mountAppShell();
  initExternalLinks();
});

afterEach(() => {
  teardownExternalLinks();
  delete window.appLinks;
  delete window.marked;
});

const confirmDialog = () => $('.lk-modal [role="dialog"]');

async function clickLinkInTask() {
  await openTaskDetail(makeTask({ id: 'A', name: 'Tarefa A', description: 'Ver [o site](https://artrock.com.br/pedido?id=7)' }), vi.fn());
  const link = $('#dd-desc-view a');
  click(link);
  await waitFor(() => expect(confirmDialog()).not.toBeNull());
  return link;
}

describe('Links externos — confirmação antes de abrir', () => {
  it('clicar num link da descrição não abre nada: pergunta, mostrando o endereço e o navegador', async () => {
    localStorage.setItem(`artrock:link-browser:${me.id}`, 'Google Chrome');
    await clickLinkInTask();
    expect(accessibleName(confirmDialog())).toBe('Abrir link');
    expect(text(confirmDialog())).toContain('https://artrock.com.br/pedido?id=7');
    expect(text(confirmDialog())).toContain('Google Chrome');
    expect(window.appLinks.open).not.toHaveBeenCalled();
  });

  it('"Abrir" abre no navegador escolhido; a tarefa continua aberta', async () => {
    localStorage.setItem(`artrock:link-browser:${me.id}`, 'Google Chrome');
    await clickLinkInTask();
    click($('#lk-open'));
    await waitFor(() => expect(window.appLinks.open).toHaveBeenCalledWith('https://artrock.com.br/pedido?id=7', 'Google Chrome'));
    expect(confirmDialog()).toBeNull();
    expect(modal()).not.toBeNull();
  });

  it('"Cancelar" e Esc não abrem nada, fecham só a pergunta e devolvem o foco ao link', async () => {
    const link = await clickLinkInTask();
    click($('#lk-cancel'));
    expect(confirmDialog()).toBeNull();
    expect(document.activeElement).toBe(link);

    click(link);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    pressKey(document.activeElement, 'Escape');
    expect(confirmDialog()).toBeNull();
    expect(modal()).not.toBeNull();                     // o detalhe da tarefa não fecha junto
    expect(window.appLinks.open).not.toHaveBeenCalled();
  });

  it('sem navegador escolhido: usa o padrão do Windows', async () => {
    await clickLinkInTask();
    expect(text(confirmDialog())).toContain('navegador padrão do Windows');
    click($('#lk-open'));
    await waitFor(() => expect(window.appLinks.open).toHaveBeenCalledWith('https://artrock.com.br/pedido?id=7', ''));
  });

  it('navegador escolhido não existe mais: abre no padrão e avisa', async () => {
    localStorage.setItem(`artrock:link-browser:${me.id}`, 'Opera');
    window.appLinks.open.mockResolvedValue({ ok: true, fallback: true });
    await clickLinkInTask();
    expect(text(confirmDialog())).toContain('navegador padrão do Windows');
    click($('#lk-open'));
    await waitFor(() => expect(lastToast()).toContain('não foi encontrado'));
  });

  it('link de email pergunta pelo aplicativo de email', async () => {
    const a = Object.assign(document.createElement('a'), { href: 'mailto:ana@artrock.com.br', textContent: 'email' });
    document.body.appendChild(a);
    click(a);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(text(confirmDialog())).toContain('aplicativo de email padrão');
  });

  it('pedido vindo do processo principal (nova janela, Ctrl+clique) usa a mesma pergunta', async () => {
    fromMain('https://exemplo.com');
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(text(confirmDialog())).toContain('https://exemplo.com');
  });

  it('dois cliques seguidos não abrem duas perguntas', async () => {
    const link = await clickLinkInTask();
    click(link);
    expect(document.querySelectorAll('.lk-modal')).toHaveLength(1);
  });
});

describe('Links externos — o que não é link externo', () => {
  it('os itens do menu (#tasks, #settings…) continuam navegando normalmente', () => {
    const link = $('.nav-item[data-page="tasks"]');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(confirmDialog()).toBeNull();
  });

  it('endereço perigoso (arquivo do computador) é bloqueado com aviso', () => {
    const a = Object.assign(document.createElement('a'), { href: 'file:///C:/Windows/system32/cmd.exe', textContent: 'x' });
    document.body.appendChild(a);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    a.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(confirmDialog()).toBeNull();
    expect(lastToast()).toContain('não pode ser aberto');
  });
});
