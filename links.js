// links.js — links externos (processo principal)
//
// Nenhum link abre dentro do app: a janela bloqueia a navegação e pede à tela
// uma confirmação ("Abrir no navegador X?"). Confirmado, o link abre no
// navegador escolhido nas Configurações ou no padrão do Windows.
//
// Os navegadores instalados vêm do registro do Windows
// (…\Clients\StartMenuInternet\<navegador>\shell\open\command).

const { shell } = require('electron');
const childProcess = require('child_process');
const fs = require('fs');

const ALLOWED = new Set(['http:', 'https:', 'mailto:']);
// Internet Explorer foi aposentado: o Windows abre o Edge no lugar dele
const RETIRED = new Set(['IEXPLORE.EXE']);

const REG_ROOTS = [
  'HKCU\\SOFTWARE\\Clients\\StartMenuInternet',
  'HKLM\\SOFTWARE\\Clients\\StartMenuInternet',
  'HKLM\\SOFTWARE\\WOW6432Node\\Clients\\StartMenuInternet',
];

function isExternalUrl(url) {
  try {
    return ALLOWED.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

// Executável de um comando do registro: com aspas ou até o ".exe" (sem argumentos)
function exePath(command) {
  const cmd = command.trim();
  if (cmd.startsWith('"')) return cmd.slice(1, cmd.indexOf('"', 1));
  return cmd.match(/^(.+?\.exe)\b/i)?.[1] ?? cmd.split(' ')[0];
}

// Saída de `reg query <raiz> /s` → [{ id, name, path }].
// O valor padrão aparece como "(Default)" ou "(padrão)", conforme o idioma do Windows.
function parseBrowsers(output) {
  const found = new Map();
  let browserId = null, isCommand = false;
  for (const line of output.split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) {
      const m = line.trim().match(/\\StartMenuInternet\\([^\\]+)(\\shell\\open\\command)?$/i);
      browserId = m ? m[1] : null;
      isCommand = !!m?.[2];
      continue;
    }
    const value = browserId && line.match(/^\s+\([^)]*\)\s+REG_(?:EXPAND_)?SZ\s+(.*)$/);
    if (!value) continue;
    const b = found.get(browserId) ?? { id: browserId, name: browserId, path: null };
    if (isCommand) b.path = exePath(value[1]);
    else b.name = value[1].trim() || browserId;
    found.set(browserId, b);
  }
  return [...found.values()].filter(b => b.path);
}

function regQuery(root) {
  return new Promise(resolve => {
    childProcess.execFile('reg', ['query', root, '/s'], { windowsHide: true }, (err, stdout) => {
      resolve(err ? '' : String(stdout));
    });
  });
}

async function listBrowsers() {
  const byId = new Map();
  for (const root of REG_ROOTS) {
    for (const b of parseBrowsers(await regQuery(root))) {
      if (!byId.has(b.id) && !RETIRED.has(b.id.toUpperCase()) && fs.existsSync(b.path)) byId.set(b.id, b);
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

// Abre o link. → { ok, fallback } (fallback: o navegador escolhido não existe mais)
async function openLink(url, browserId) {
  if (!isExternalUrl(url)) return { ok: false, fallback: false };
  if (!browserId || new URL(url).protocol === 'mailto:') {
    await shell.openExternal(url);
    return { ok: true, fallback: false };
  }
  const browser = (await listBrowsers()).find(b => b.id === browserId);
  if (!browser) {
    await shell.openExternal(url);
    return { ok: true, fallback: true };
  }
  const child = childProcess.spawn(browser.path, [url], { detached: true, stdio: 'ignore' });
  child.on?.('error', err => console.error('[links] Falha ao abrir o navegador', err));
  child.unref();
  return { ok: true, fallback: false };
}

// Janela: bloqueia novas janelas e navegação para fora da tela do app.
function guardWindow(win) {
  const request = url => {
    if (isExternalUrl(url)) win.webContents.send('link:open-request', url);
  };

  win.webContents.setWindowOpenHandler(({ url }) => {
    request(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const page = u => String(u).split('#')[0];
    if (page(url) === page(win.webContents.getURL())) return;   // a própria tela (recarregar)
    event.preventDefault();
    request(url);
  });
}

function registerLinkHandlers(ipcMain) {
  ipcMain.handle('links:list-browsers', () => listBrowsers());
  ipcMain.handle('links:open', (_event, { url, browserId } = {}) => openLink(url, browserId));
}

module.exports = { isExternalUrl, parseBrowsers, listBrowsers, openLink, guardWindow, registerLinkHandlers };
