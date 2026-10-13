// @vitest-environment node
//
// Links externos no processo principal (links.js): quais endereços podem ser
// abertos, quais navegadores estão instalados e como o link é aberto.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import { createElectronFake, mockModule, loadFresh } from './electron-fake.js';

// Saída real do `reg query ... /s` num Windows em português (trecho)
const REG_HKLM = String.raw`
HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet
    (padrão)    REG_SZ    IEXPLORE.EXE

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Brave
    (padrão)    REG_SZ    Brave
    ApplicationIcon    REG_SZ    C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe,0

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Brave\DefaultIcon
    (padrão)    REG_SZ    C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe,0

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Brave\shell\open\command
    (padrão)    REG_SZ    "C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Google Chrome
    (padrão)    REG_SZ    Google Chrome

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Google Chrome\shell\open\command
    (padrão)    REG_SZ    "C:\Program Files\Google\Chrome\Application\chrome.exe"

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Firefox-308046B0AF4A39CB
    (Default)    REG_SZ    Firefox

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\Firefox-308046B0AF4A39CB\shell\open\command
    (Default)    REG_SZ    C:\Program Files\Mozilla Firefox\firefox.exe -osint -url "%1"
`;

const CHROME = String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`;
const BRAVE = String.raw`C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe`;
const FIREFOX = String.raw`C:\Program Files\Mozilla Firefox\firefox.exe`;

let electron, links;

beforeEach(() => {
  electron = createElectronFake();
  mockModule('electron', electron);
  links = loadFresh('links.js');
});

// `reg query` falso: devolve a saída de cada raiz do registro
function fakeReg(outputs) {
  return vi.spyOn(childProcess, 'execFile').mockImplementation((_cmd, args, _opts, cb) => {
    const out = outputs[args[1]];
    if (out === undefined) cb(Object.assign(new Error('não encontrado'), { code: 1 }), '', '');
    else cb(null, out, '');
  });
}

describe('Endereços que podem ser abertos fora do app', () => {
  it.each([
    ['https://artrock.com.br/x?y=1', true],
    ['http://exemplo.com', true],
    ['mailto:ana@artrock.com.br', true],
    ['file:///C:/Windows/system32', false],
    ['javascript:alert(1)', false],
    ['ftp://servidor', false],
    ['não é um endereço', false],
  ])('%s → %s', (url, ok) => {
    expect(links.isExternalUrl(url)).toBe(ok);
  });
});

describe('Navegadores instalados (registro do Windows)', () => {
  it('lê nome e executável de cada navegador, em português ou inglês, sem argumentos', () => {
    expect(links.parseBrowsers(REG_HKLM)).toEqual([
      { id: 'Brave', name: 'Brave', path: BRAVE },
      { id: 'Google Chrome', name: 'Google Chrome', path: CHROME },
      { id: 'Firefox-308046B0AF4A39CB', name: 'Firefox', path: FIREFOX },
    ]);
  });

  it('junta as raízes do registro, sem repetir, só os que existem no disco, em ordem alfabética', async () => {
    fakeReg({
      'HKCU\\SOFTWARE\\Clients\\StartMenuInternet': undefined,
      'HKLM\\SOFTWARE\\Clients\\StartMenuInternet': REG_HKLM,
      'HKLM\\SOFTWARE\\WOW6432Node\\Clients\\StartMenuInternet': REG_HKLM,
    });
    vi.spyOn(fs, 'existsSync').mockImplementation(p => p !== FIREFOX);
    expect((await links.listBrowsers()).map(b => b.name)).toEqual(['Brave', 'Google Chrome']);
  });

  it('o Internet Explorer (aposentado; o Windows abre o Edge no lugar) fica de fora', async () => {
    const IE = String.raw`
HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\IEXPLORE.EXE
    (padrão)    REG_SZ    Internet Explorer

HKEY_LOCAL_MACHINE\SOFTWARE\Clients\StartMenuInternet\IEXPLORE.EXE\shell\open\command
    (padrão)    REG_SZ    "C:\Program Files\Internet Explorer\iexplore.exe"
`;
    fakeReg({ 'HKLM\\SOFTWARE\\Clients\\StartMenuInternet': IE + REG_HKLM });
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    expect((await links.listBrowsers()).map(b => b.name)).toEqual(['Brave', 'Firefox', 'Google Chrome']);
  });

  it('se o registro não puder ser lido, a lista vem vazia (sem erro)', async () => {
    fakeReg({});
    expect(await links.listBrowsers()).toEqual([]);
  });
});

describe('Abrir um link', () => {
  beforeEach(() => {
    fakeReg({ 'HKLM\\SOFTWARE\\Clients\\StartMenuInternet': REG_HKLM });
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  });

  it('sem navegador escolhido: usa o navegador padrão do Windows', async () => {
    const spawn = vi.spyOn(childProcess, 'spawn');
    expect(await links.openLink('https://artrock.com.br', '')).toEqual({ ok: true, fallback: false });
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://artrock.com.br');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('com navegador escolhido: abre o executável dele com o endereço', async () => {
    const unref = vi.fn();
    const spawn = vi.spyOn(childProcess, 'spawn').mockReturnValue({ unref, on: vi.fn() });
    expect(await links.openLink('https://artrock.com.br', 'Google Chrome')).toEqual({ ok: true, fallback: false });
    expect(spawn).toHaveBeenCalledWith(CHROME, ['https://artrock.com.br'], { detached: true, stdio: 'ignore' });
    expect(unref).toHaveBeenCalled();
    expect(electron.shell.openExternal).not.toHaveBeenCalled();
  });

  it('navegador escolhido não existe mais: abre no padrão e avisa (fallback)', async () => {
    expect(await links.openLink('https://artrock.com.br', 'Opera')).toEqual({ ok: true, fallback: true });
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://artrock.com.br');
  });

  it('email (mailto) sempre vai para o aplicativo de email padrão', async () => {
    const spawn = vi.spyOn(childProcess, 'spawn');
    await links.openLink('mailto:ana@artrock.com.br', 'Google Chrome');
    expect(electron.shell.openExternal).toHaveBeenCalledWith('mailto:ana@artrock.com.br');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('recusa endereços perigosos (file:, javascript:…)', async () => {
    expect(await links.openLink('file:///C:/Windows/system32/cmd.exe', '')).toEqual({ ok: false, fallback: false });
    expect(electron.shell.openExternal).not.toHaveBeenCalled();
  });
});
