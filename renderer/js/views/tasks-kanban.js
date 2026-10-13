// ── Minhas Tarefas em Kanban ──────────────────────────────
//
// Só a visualização: os dados vêm de tasks.js. Sem busca nem ordenação: em
// cada coluna, a tarefa que mudou de status mais recentemente fica no topo
// (`statusChangedAt`; tarefas antigas, sem esse registro, usam a última
// modificação). Arrastar um cartão (ou "Mover", pelo teclado, ou Alt+←/→)
// chama `onMove`. Único filtro: "Últimos X dias" (pela mesma data da mudança
// de status, em todas as colunas), lembrado por usuário.
//
// Visualização inicial: a escolhida nas Configurações (padrão: lista). O
// interruptor da página vale enquanto o app estiver aberto.

import { taskCard } from '../components/task-card.js';
import { openPopover, closePopover } from '../components/popover.js';
import { keepFocus } from '../components/a11y.js';
import { localDayISO } from '../utils.js';

export const STATUSES = ['Para Fazer', 'Em Andamento', 'Concluído'];
export const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;
const VIEW_PREFIX = 'artrock:tasks-view:';
const DAYS_PREFIX = 'artrock:kanban-days:';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const attr = s => String(s).replace(/["\\]/g, '\\$&');

// ── Visualização escolhida ────────────────────────────────

const sessionView = new Map();   // uid → 'list' | 'kanban' (interruptor da página)

export function getDefaultView(uid) {
  try {
    return localStorage.getItem(VIEW_PREFIX + uid) === 'kanban' ? 'kanban' : 'list';
  } catch {
    return 'list';
  }
}

// Configurações: passa a valer já (descarta a escolha feita na página)
export function setDefaultView(uid, view) {
  try {
    localStorage.setItem(VIEW_PREFIX + uid, view === 'kanban' ? 'kanban' : 'list');
  } catch { /* sem storage: vale só nesta sessão */ }
  sessionView.delete(uid);
}

export const currentView = uid => sessionView.get(uid) ?? getDefaultView(uid);
export const setSessionView = (uid, view) => sessionView.set(uid, view);

// ── Filtro "Últimos X dias" ───────────────────────────────

export const validDays = n => Number.isInteger(n) && n >= 1 && n <= MAX_DAYS;

export function getKanbanDays(uid) {
  try {
    const n = Number(localStorage.getItem(DAYS_PREFIX + uid));
    return validDays(n) ? n : DEFAULT_DAYS;
  } catch {
    return DEFAULT_DAYS;
  }
}

export function setKanbanDays(uid, days) {
  try {
    localStorage.setItem(DAYS_PREFIX + uid, String(days));
  } catch { /* sem storage: vale só enquanto a tela estiver aberta */ }
}

// ── Quadro ────────────────────────────────────────────────

let dragId = null;

// Mudança de status mais recente primeiro; empate pelo nome
const changedAt = t => t.statusChangedAt || t.updatedAt || t.createdAt || '';
export function kanbanOrder(list) {
  return [...list].sort((a, b) =>
    changedAt(b).localeCompare(changedAt(a)) || (a.name ?? '').localeCompare(b.name ?? '', 'pt-BR'));
}

// Mudou de status nos últimos `days` dias (hoje incluso, pelo relógio local)
function withinDays(t, days) {
  const at = changedAt(t);
  if (!at) return false;
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (days - 1));
  return localDayISO(new Date(at)) >= localDayISO(since);
}

/**
 * @param {HTMLElement} board
 * @param {Array} tasks  as tarefas do usuário (a ordem é a do quadro)
 * @param {object} ctx   contexto do card (categories, activityTypes, users) +
 *   onOpen(id), onMove(id, status), days (filtro "últimos X dias")
 * @returns {{ hidden: number }} quantas tarefas ficaram de fora do período
 */
export function renderKanban(board, tasks, ctx) {
  const { onOpen, onMove, days = DEFAULT_DAYS, ...cardCtx } = ctx;
  closePopover({ restoreFocus: false });

  let shown = 0;
  const columns = STATUSES.map((status, ci) => {
    const list = kanbanOrder(tasks.filter(t => t.status === status && withinDays(t, days)));
    shown += list.length;
    const others = STATUSES.filter(s => s !== status);

    return `
      <section class="kb-col" data-status="${esc(status)}" aria-labelledby="kb-h-${ci}">
        <header class="kb-col-head">
          <h2 class="kb-col-title" id="kb-h-${ci}">${esc(status)}</h2>
          <span class="badge badge-count kb-col-count">${list.length}</span>
        </header>
        <div class="kb-list" role="list" aria-labelledby="kb-h-${ci}">
          ${list.map(t => `
            <div class="kb-item" role="listitem" draggable="true" data-id="${esc(t.id)}">
              ${taskCard(t, cardCtx)}
              <div class="kb-actions">
                <button type="button" class="kb-move-btn" aria-expanded="false" aria-haspopup="true"
                  aria-label="Mover &quot;${esc(t.name)}&quot; para outra coluna" title="Mover para outra coluna (Alt+← / Alt+→)">Mover ▾</button>
                <div class="kb-move-pop td-pop" role="group" aria-label="Mover para" hidden>
                  ${others.map(s => `<button type="button" class="td-menu-item" data-move="${esc(s)}">${esc(s)}</button>`).join('')}
                </div>
              </div>
            </div>`).join('') || '<div class="kb-empty">Nenhuma tarefa.</div>'}
        </div>
      </section>`;
  }).join('');

  keepFocus(board, () => { board.innerHTML = columns; });
  bind(board, { onOpen, onMove });
  return { hidden: tasks.filter(t => STATUSES.includes(t.status)).length - shown };
}

// Foca o cartão (ex.: depois de mudar de coluna, que refaz o quadro)
export function focusCard(board, id) {
  board.querySelector(`.kb-item[data-id="${attr(id)}"] .task-card`)?.focus();
}

function bind(board, { onOpen, onMove }) {
  board.querySelectorAll('.kb-item').forEach(itemEl => {
    const id = itemEl.dataset.id;
    const status = itemEl.closest('.kb-col').dataset.status;
    const card = itemEl.querySelector('.task-card');

    card.addEventListener('click', () => onOpen(id));
    card.addEventListener('keydown', e => {
      if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const next = STATUSES[STATUSES.indexOf(status) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (next) onMove(id, next, { focus: true });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onOpen(id);
      }
    });

    const moveBtn = itemEl.querySelector('.kb-move-btn');
    const pop = itemEl.querySelector('.kb-move-pop');
    moveBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (!pop.hidden) closePopover();
      else openPopover(moveBtn, pop);
    });
    pop.addEventListener('click', e => {
      const opt = e.target.closest('[data-move]');
      if (!opt) return;
      closePopover({ restoreFocus: false });
      onMove(id, opt.dataset.move, { focus: true });
    });

    itemEl.addEventListener('dragstart', e => {
      dragId = id;
      itemEl.classList.add('is-dragging');
      try { e.dataTransfer?.setData('text/plain', id); e.dataTransfer && (e.dataTransfer.effectAllowed = 'move'); } catch { /* jsdom */ }
    });
    itemEl.addEventListener('dragend', () => {
      dragId = null;
      itemEl.classList.remove('is-dragging');
      board.querySelectorAll('.kb-col.is-over').forEach(c => c.classList.remove('is-over'));
    });
  });

  board.querySelectorAll('.kb-col').forEach(colEl => {
    colEl.addEventListener('dragover', e => {
      if (!dragId) return;
      e.preventDefault();   // aceita soltar aqui
      colEl.classList.add('is-over');
    });
    colEl.addEventListener('dragleave', e => {
      if (!colEl.contains(e.relatedTarget)) colEl.classList.remove('is-over');
    });
    colEl.addEventListener('drop', e => {
      e.preventDefault();
      colEl.classList.remove('is-over');
      const id = dragId;
      dragId = null;
      if (id) onMove(id, colEl.dataset.status);
    });
  });
}
