// ── Tela aberta acompanha mudanças feitas fora dela ───────
//
// Tarefas criadas ou alteradas por colegas ou pela IA chegam pelo evento
// `tasks-synced` (ver watchTasks em store.js).

import { getTasks } from '../store.js';

/**
 * Chama `refresh` quando uma tarefa que interessa à tela muda. Para sozinho
 * quando a tela sai do lugar (troca de página).
 *
 * @param {HTMLElement} container Área da página, já preenchida pela tela
 * @param {(task: object) => boolean} matters A tarefa aparece (ou aparecia) nesta tela?
 * @param {() => void} refresh
 */
export function onTasksSynced(container, matters, refresh) {
  const root = container.firstElementChild;

  async function handle(e) {
    if (!root?.isConnected) { window.removeEventListener('tasks-synced', handle); return; }
    if (!e.detail.changed.some(({ before, after }) => (before && matters(before)) || (after && matters(after)))) return;

    // Não refaz a lista no meio de um arraste: espera soltar
    if (container.querySelector('.is-dragging')) {
      document.addEventListener('dragend', () => handle(e), { once: true });
      return;
    }
    try {
      await getTasks();
      if (root.isConnected) await refresh();
    } catch (err) {
      console.error('[live-tasks] Falha ao atualizar a tela', err);
    }
  }

  window.addEventListener('tasks-synced', handle);
}
