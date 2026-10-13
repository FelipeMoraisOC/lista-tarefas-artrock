// ── Links externos: confirmar antes de abrir no navegador ─
//
// Nenhum link abre dentro do app. Um clique em link externo (http, https,
// mailto) — na descrição da tarefa ou em qualquer lugar — abre a pergunta
// "Abrir este endereço no <navegador>?" (evita abrir por clique sem querer).
// Confirmado, o processo principal abre no navegador escolhido nas
// Configurações ou no padrão do Windows (ver links.js e preload.js).
//
// A pergunta fica por cima de tudo, inclusive do detalhe da tarefa, sem
// fechá-lo: trata Esc/Tab e não deixa essas teclas chegarem ao modal de baixo.

import { getCurrentUser } from '../store.js';
import { showToast } from '../utils.js';
import { trapTab } from './a11y.js';

const PREF_PREFIX = 'artrock:link-browser:';
const EXTERNAL = new Set(['http:', 'https:', 'mailto:']);

let active   = false;
let pending  = null;    // pergunta aberta (ou sendo montada): a ficha do pedido atual
let browsers = null;    // Promise da lista de navegadores (cache)

const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ── Preferência (por usuário, neste computador) ───────────

export function getLinkBrowser(uid) {
  try {
    return localStorage.getItem(PREF_PREFIX + uid) ?? '';
  } catch {
    return '';
  }
}

export function setLinkBrowser(uid, browserId) {
  try {
    if (browserId) localStorage.setItem(PREF_PREFIX + uid, browserId);
    else localStorage.removeItem(PREF_PREFIX + uid);
  } catch { /* sem storage: vale só nesta sessão */ }
}

// Navegadores instalados: [{ id, name, path }] (vazio fora do Electron)
export function listBrowsers({ refresh = false } = {}) {
  if (!window.appLinks?.listBrowsers) return Promise.resolve([]);
  if (!browsers || refresh) browsers = window.appLinks.listBrowsers().catch(() => []);
  return browsers;
}

// ── Cliques em links ──────────────────────────────────────

function onClick(e) {
  if (e.defaultPrevented || (e.type === 'auxclick' && e.button !== 1)) return;
  const a = e.target?.closest?.('a[href]');
  if (!a) return;
  const raw = a.getAttribute('href') ?? '';
  if (!raw || raw.startsWith('#')) return;   // navegação do próprio app (#tasks, #settings…)

  let url;
  try { url = new URL(a.href); } catch { return; }
  e.preventDefault();
  e.stopPropagation();

  if (EXTERNAL.has(url.protocol)) confirmOpenLink(url.href, a);
  else showToast('Este tipo de link não pode ser aberto pelo aplicativo.', 'error');
}

export function initExternalLinks() {
  if (active) return;
  active = true;
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);
  // Nova janela, Ctrl+clique etc.: o processo principal bloqueia e pede a mesma confirmação
  window.appLinks?.onOpenRequest?.(url => { if (active) confirmOpenLink(url); });
}

export function teardownExternalLinks() {
  active = false;
  pending = null;
  browsers = null;
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('auxclick', onClick, true);
  document.querySelectorAll('.lk-modal').forEach(el => el.remove());
}

// ── Pergunta ──────────────────────────────────────────────

export async function confirmOpenLink(url, returnTo = document.activeElement) {
  if (pending) return;   // já há uma pergunta: dois cliques seguidos não abrem duas
  const token = {};
  pending = token;

  try {
    const user   = await getCurrentUser().catch(() => null);
    const pref   = user ? getLinkBrowser(user.id) : '';
    const chosen = (await listBrowsers()).find(b => b.id === pref);
    const email  = url.startsWith('mailto:');
    const where  = email ? 'no <strong>aplicativo de email padrão</strong>'
      : chosen ? `no <strong>${esc(chosen.name)}</strong>`
      : 'no <strong>navegador padrão do Windows</strong>';

    if (pending !== token) return;   // cancelado (ex.: saiu da conta) enquanto montava
    const ok = await askToOpen(url, where, returnTo, token);
    if (!ok) return;

    if (!window.appLinks?.open) {   // fora do Electron (ex.: navegador comum no desenvolvimento)
      window.open(url, '_blank', 'noopener');
      return;
    }
    const result = await window.appLinks.open(url, pref);
    if (!result?.ok) showToast('Não foi possível abrir o link.', 'error');
    else if (result.fallback) showToast('O navegador escolhido nas Configurações não foi encontrado. O link abriu no navegador padrão do Windows.', 'info', { duration: 7000 });
  } catch (err) {
    console.error('[links] Falha ao abrir', err);
    showToast('Não foi possível abrir o link.', 'error');
  } finally {
    if (pending === token) pending = null;
  }
}

function askToOpen(url, where, returnTo, token) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'tc-resp-modal lk-modal';
    overlay.innerHTML = `
      <div class="tc-resp-backdrop"></div>
      <div class="tc tc-resp-card lk-card" role="dialog" aria-modal="true" aria-labelledby="lk-title" aria-describedby="lk-desc">
        <div class="tc-resp-header">
          <span class="tc-resp-title" id="lk-title">Abrir link</span>
          <button type="button" class="tc-icon-btn" id="lk-close" title="Fechar" aria-label="Fechar">✕</button>
        </div>
        <div class="lk-body" id="lk-desc">
          <p class="lk-question">Abrir este endereço ${where}?</p>
          <p class="lk-url">${esc(url)}</p>
        </div>
        <div class="tc-resp-footer">
          <button type="button" class="tc-btn" id="lk-cancel">Cancelar</button>
          <button type="button" class="tc-btn tc-btn-primary" id="lk-open">Abrir</button>
        </div>
      </div>`;

    const card = overlay.querySelector('.lk-card');
    const done = value => {
      if (pending === token) pending = null;   // já pode perguntar de novo (ex.: outro link logo depois)
      overlay.remove();
      if (returnTo?.isConnected) returnTo.focus();
      resolve(value);
    };

    overlay.querySelector('.tc-resp-backdrop').onclick = () => done(false);
    overlay.querySelector('#lk-close').onclick  = () => done(false);
    overlay.querySelector('#lk-cancel').onclick = () => done(false);
    overlay.querySelector('#lk-open').onclick   = () => done(true);

    // Teclas tratadas aqui não chegam ao modal de baixo (ex.: Esc não fecha a tarefa)
    overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Tab') { e.stopPropagation(); trapTab(e, card); }
    });

    document.body.appendChild(overlay);
    overlay.querySelector('#lk-open').focus();
  });
}
