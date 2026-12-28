// ── Minhas Tarefas view ───────────────────────────────────
//
// Duas visualizações dos mesmos dados: lista (cards em grade, com abas de
// status, busca e ordenação) e Kanban (uma coluna por status, sem busca nem
// ordenação — ver tasks-kanban.js). O interruptor troca sem buscar os dados de novo.

import { getTasks, getUsers, getCategories, getActivityTypes, getCurrentUser, updateTask } from '../store.js';
import { formatDate, responsibleOf, showToast, todayISO } from '../utils.js';
import { renderTaskCards } from '../components/task-card.js';
import { setPressed } from '../components/a11y.js';
import { onTasksSynced } from '../components/live-tasks.js';
import { timerHoursFor, commitTimerIfActive } from '../components/task-timer.js';
import { SORTS, sortTasks, nextSort, defaultDir, sortLabel, loadSort, saveSort } from '../task-sort.js';
import {
  renderKanban, focusCard, currentView, setSessionView, getKanbanDays, setKanbanDays, validDays,
} from './tasks-kanban.js';

export async function initTasks(container) {
  let activeStatus = 'Todas';
  let searchText   = '';
  let searchCol    = 'name';

  const [allTasks, users, categories, activityTypes, currentUser] = await Promise.all([
    getTasks(), getUsers(), getCategories(), getActivityTypes(), getCurrentUser(),
  ]);
  let sort = loadSort(currentUser.id);   // { by, dir } — lembrada por usuário
  let view = currentView(currentUser.id);   // 'list' | 'kanban'
  let kanbanDays = getKanbanDays(currentUser.id);   // Kanban: filtro "últimos X dias"

  // Tasks the current user is responsible for (fallback to createdById for legacy tasks)
  let mine = allTasks.filter(t => t.type === 'task' && responsibleOf(t) === currentUser.id);

  function counts() {
    return {
      Todas:          mine.length,
      'Para Fazer':   mine.filter(t => t.status === 'Para Fazer').length,
      'Em Andamento': mine.filter(t => t.status === 'Em Andamento').length,
      'Concluído':    mine.filter(t => t.status === 'Concluído').length,
    };
  }

  function updateCounts() {
    const currentCounts = counts();
    const countElements = {
      Todas: document.getElementById('cnt-all'),
      'Para Fazer': document.getElementById('cnt-todo'),
      'Em Andamento': document.getElementById('cnt-prog'),
      'Concluído': document.getElementById('cnt-done'),
    };

    Object.entries(countElements).forEach(([status, element]) => {
      if (element) element.textContent = currentCounts[status];
    });
  }

  function filtered() {
    if (view === 'kanban') return mine;   // Kanban: sem busca; a ordem é a do quadro
    const list = mine.filter(t => {
      if (activeStatus !== 'Todas' && t.status !== activeStatus) return false;
      if (!searchText.trim()) return true;
      const term = searchText.toLowerCase();
      if (searchCol === 'name')           return (t.name ?? '').toLowerCase().includes(term);
      if (searchCol === 'priority')       return (t.priority ?? '').toLowerCase().includes(term);
      if (searchCol === 'deadline')       return formatDate(t.deadline).includes(term);
      if (searchCol === 'categoryId') {
        const c = categories.find(x => x.id === t.categoryId);
        return (c?.name ?? '').toLowerCase().includes(term);
      }
      if (searchCol === 'activityTypeId') {
        const a = activityTypes.find(x => x.id === t.activityTypeId);
        return (a?.name ?? '').toLowerCase().includes(term);
      }
      return false;
    });

    return sortTasks(list, sort, { users });
  }

  // Botões de ordenação: o ativo mostra a direção (▲ crescente / ▼ decrescente)
  function renderSortButtons() {
    const current = sort;
    container.querySelectorAll('.sort-button').forEach(button => {
      const by = button.dataset.sort;
      const active = by === current.by;
      setPressed(button, active);
      button.innerHTML = `${SORTS[by].label}${active ? ` <span class="sort-dir" aria-hidden="true">${current.dir === 'desc' ? '▼' : '▲'}</span>` : ''}`;
      if (active) button.setAttribute('aria-label', sortLabel(current));
      else button.removeAttribute('aria-label');
      button.title = active ? `${sortLabel(current)} — clique para inverter` : `Ordenar por ${SORTS[by].label.toLowerCase()}`;
      button.classList.toggle('hidden', by === 'status' && activeStatus !== 'Todas');
    });
  }

  const cardCtx = { categories, activityTypes, users, person: 'requester' };

  async function reloadMine() {
    const ft = await getTasks();
    mine = ft.filter(x => x.type === 'task' && responsibleOf(x) === currentUser.id);
  }

  async function openDetail(id) {
    // Refresh tasks from store (may have been modified)
    const fresh = await getTasks();
    const t = fresh.find(x => x.id === id);
    if (!t) return;
    const { openTaskDetail } = await import('./modals.js');
    openTaskDetail(t, async () => {
      await reloadMine();
      render();
    });
  }

  function render() {
    if (view === 'kanban') renderBoard();
    else renderGrid();
  }

  function renderBoard() {
    const board = document.getElementById('tasks-board');
    if (!board) return;
    updateCounts();
    const { hidden } = renderKanban(board, filtered(), {
      ...cardCtx,
      days: kanbanDays,
      onOpen: openDetail,
      onMove: moveTask,
    });
    // Para ninguém achar que as tarefas sumiram
    document.getElementById('kb-hidden').textContent = !hidden ? ''
      : hidden === 1 ? '1 tarefa mais antiga não aparece.' : `${hidden} tarefas mais antigas não aparecem.`;
  }

  // Kanban: mudar o status de uma tarefa (arrastar, "Mover" ou Alt+←/→)
  async function moveTask(id, status, { focus = false } = {}) {
    const task = mine.find(t => t.id === id);
    if (!task || task.status === status) return;

    let fields = { status };
    if (status === 'Concluído') {
      // Concluir exige horas (como no detalhe): sem horas, abre o detalhe para registrar
      const hours = timerHoursFor(id)?.hours ?? task.hoursInvested;
      if (!(hours > 0)) {
        showToast(`Para concluir "${escHtml(task.name)}", registre as horas investidas nos detalhes da tarefa.`, 'info', { duration: 7000 });
        openDetail(id);
        return;
      }
      commitTimerIfActive(id);   // o tempo do timer é gravado antes de sair de "Em Andamento"
      const today = todayISO();
      fields = { status, startDate: task.startDate || today, endDate: task.endDate || today, completionPercent: 100 };
    } else if (task.status === 'Concluído') {
      fields.endDate = null;     // deixou de estar concluída
    }

    const before = { ...task };
    Object.assign(task, fields, { statusChangedAt: new Date().toISOString() });   // vai para o topo da coluna
    renderBoard();
    if (focus) focusCard(document.getElementById('tasks-board'), id);

    try {
      await updateTask(id, fields);
      showToast(`"${escHtml(task.name)}" agora está em ${escHtml(status)}.`, 'success');
    } catch (err) {
      [...Object.keys(fields), 'statusChangedAt'].forEach(k => { task[k] = before[k]; });
      renderBoard();
      if (focus) focusCard(document.getElementById('tasks-board'), id);
      showToast(`Não foi possível mover a tarefa: ${escHtml(err.message)}`, 'error');
    }
  }

  function renderGrid() {
    const grid = document.getElementById('tasks-grid');
    if (!grid) return;
    updateCounts();
    const list = filtered();

    renderTaskCards(grid, list, {
      categories,
      activityTypes,
      users,
      person: 'requester',
      emptyHtml: `
        <div class="empty-state" style="grid-column:1/-1">
          <div class="empty-icon">📋</div>
          <div class="empty-title">Nenhuma tarefa encontrada</div>
          <div class="empty-desc">Altere os filtros ou crie uma nova tarefa.</div>
        </div>`,
      onOpen: openDetail,
    });
  }

  // Lista ↔ Kanban (sem buscar os dados de novo)
  function applyView() {
    container.querySelectorAll('.tasks-view-btn').forEach(b => setPressed(b, b.dataset.view === view));
    document.getElementById('tasks-grid').hidden  = view !== 'list';
    document.getElementById('tasks-board').hidden = view !== 'kanban';
    // Kanban: sem abas (as colunas já separam por status), sem busca e sem ordenação
    ['.status-tabs', '.search-bar', '.tasks-sort-label', '.tasks-sort-buttons']
      .forEach(sel => { container.querySelector(sel).hidden = view === 'kanban'; });
    container.querySelector('.kb-filter').hidden = view !== 'kanban';   // o único filtro do Kanban
    container.querySelector('.kb-hidden').hidden = view !== 'kanban';
    renderSortButtons();
    render();
  }

  const cnt = counts();

  container.innerHTML = `
    <div class="tasks-toolbar">
      <div class="tasks-view-toggle" role="group" aria-label="Visualização">
        <button type="button" class="tasks-view-btn" data-view="list" aria-pressed="false" title="Ver em lista">
          <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true"><path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/></svg>
          Lista
        </button>
        <button type="button" class="tasks-view-btn" data-view="kanban" aria-pressed="false" title="Ver em Kanban (colunas por status)">
          <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true"><path d="M4 4h4v16H4zm6 0h4v10h-4zm6 0h4v13h-4z"/></svg>
          Kanban
        </button>
      </div>
      <div class="status-tabs">
        <button type="button" class="status-tab active" data-status="Todas" aria-pressed="true">
          Todas <span class="badge badge-count" id="cnt-all">${cnt.Todas}</span>
        </button>
        <button type="button" class="status-tab" data-status="Em Andamento" aria-pressed="false">
          Em Andamento <span class="badge badge-status-em-andamento" id="cnt-prog">${cnt['Em Andamento']}</span>
        </button>
        <button type="button" class="status-tab" data-status="Para Fazer" aria-pressed="false">
          Para Fazer <span class="badge badge-count" id="cnt-todo">${cnt['Para Fazer']}</span>
        </button>
        <button type="button" class="status-tab" data-status="Concluído" aria-pressed="false">
          Concluído <span class="badge badge-status-concluído" id="cnt-done">${cnt['Concluído']}</span>
        </button>
      </div>

      <div class="search-bar">
        <div class="search-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
          </svg>
          <input type="text" class="search-input" id="search-input" placeholder="Buscar tarefa..." aria-label="Buscar tarefa" />
        </div>
        <select class="filter-select" id="filter-col" aria-label="Buscar por" title="Buscar por">
          <option value="name">Nome</option>
          <option value="categoryId">Categoria</option>
          <option value="activityTypeId">Tipo Atividade</option>
          <option value="priority">Prioridade</option>
          <option value="deadline">Prazo</option>
        </select>
      </div>
    </div>

    <div class="tasks-sort-toolbar">
      <label class="kb-filter" hidden>
        Últimos
        <input type="number" class="form-input kb-days" id="kb-days" min="1" max="366" step="1" value="${kanbanDays}"
          aria-label="Mostrar tarefas que mudaram de status nos últimos dias" />
        dias
      </label>
      <span class="kb-hidden" id="kb-hidden" role="status" hidden></span>
      <span class="tasks-sort-label">Ordenar por:</span>
      <div class="tasks-sort-buttons">
        ${Object.keys(SORTS).map(by => `<button type="button" class="sort-button" data-sort="${by}" aria-pressed="false"></button>`).join('')}
      </div>
      <div class="sort-help-wrap">
        <button type="button" class="sort-help-button" aria-label="Explicação dos ícones do card" aria-expanded="false">?</button>
        <div class="sort-help-popover" role="tooltip">
          <div class="sort-help-title">Legenda do card</div>
          <ul class="sort-help-list">
            <li><span>📅</span> Prazo em dia</li>
            <li><span>⏰</span> Prazo vencido</li>
            <li><span>🚀</span> Data de início</li>
            <li><span>🏁</span> Data de conclusão</li>
            <li><span>📝</span> Rascunho não salvo</li>
            <li><span>👤</span> Pessoa envolvida</li>
          </ul>
        </div>
      </div>
    </div>

    <div class="tasks-grid" id="tasks-grid"></div>
    <div class="kb-board" id="tasks-board" hidden></div>
  `;

  applyView();

  // Kanban: "últimos X dias" — aplica ao digitar um número válido; inválido volta ao último ao sair do campo
  const daysInput = document.getElementById('kb-days');
  daysInput.addEventListener('input', () => {
    const n = Number(daysInput.value);
    if (!daysInput.value.trim() || !validDays(n) || n === kanbanDays) return;
    kanbanDays = n;
    setKanbanDays(currentUser.id, n);
    renderBoard();
  });
  daysInput.addEventListener('change', () => {
    if (!validDays(Number(daysInput.value))) daysInput.value = kanbanDays;
  });

  container.querySelectorAll('.tasks-view-btn').forEach(button => {
    button.addEventListener('click', () => {
      if (view === button.dataset.view) return;
      view = button.dataset.view;
      setSessionView(currentUser.id, view);   // vale enquanto o app estiver aberto
      applyView();
    });
  });

  // Tab switching
  container.querySelectorAll('.status-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      container.querySelectorAll('.status-tab').forEach(t => setPressed(t, t === tab));
      activeStatus = tab.dataset.status;
      // Numa aba de um status só, ordenar por status não faz sentido
      if (activeStatus !== 'Todas' && sort.by === 'status') sort = { by: 'priority', dir: defaultDir('priority') };
      renderSortButtons();
      render();
    });
  });

  container.querySelectorAll('.sort-button').forEach(sortButton => {
    sortButton.addEventListener('click', () => {
      if (sortButton.disabled) return;
      sort = nextSort(sort, sortButton.dataset.sort);   // de novo no ativo: inverte
      saveSort(currentUser.id, sort);
      renderSortButtons();
      render();
    });
  });

  const sortHelpWrap = container.querySelector('.sort-help-wrap');
  const sortHelpButton = container.querySelector('.sort-help-button');

  if (sortHelpButton && sortHelpWrap) {
    const closeHelp = () => {
      sortHelpWrap.classList.remove('open');
      sortHelpButton.setAttribute('aria-expanded', 'false');
    };

    sortHelpButton.addEventListener('click', e => {
      e.stopPropagation();
      const isOpen = sortHelpWrap.classList.contains('open');
      sortHelpWrap.classList.toggle('open', !isOpen);
      sortHelpButton.setAttribute('aria-expanded', String(!isOpen));
    });

    document.addEventListener('click', e => {
      if (!sortHelpWrap.contains(e.target)) {
        closeHelp();
      }
    });
  }

  onTasksSynced(container, t => t.type === 'task' && responsibleOf(t) === currentUser.id, async () => {
    await reloadMine();
    render();
  });

  // Search & filter
  document.getElementById('search-input').addEventListener('input', e => {
    searchText = e.target.value;
    render();
  });
  document.getElementById('filter-col').addEventListener('change', e => {
    searchCol = e.target.value;
    render();
  });
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
