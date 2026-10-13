// ── Gerenciar Usuários (Admin) ────────────────────────────

import {
  getUsers, getSectors, getCurrentUser, getTasks, isAdmin,
  createUser, updateUser, createExternalUser, updateExternalUser, promoteExternalUser, isExternalUser,
} from '../store.js';
import { renderAccessDenied } from './admin.js';
import { openShell, closeModal, esc, icon } from './modals.js';
import { showToast } from '../utils.js';

function sectorName(id, sectors) {
  return sectors.find(s => s.id === id)?.name ?? id;
}

function sectorBadges(sectorIds, sectors) {
  if (!sectorIds?.length) return '<span class="text-muted text-small">—</span>';
  return sectorIds
    .map(id => `<span class="badge ${id === 'ALL' ? 'badge-cat' : 'badge-subtask'}">${esc(sectorName(id, sectors))}</span>`)
    .join(' ');
}

function sectorPicker(sectors, selected) {
  const sel = new Set(selected ?? []);
  const isAll = sel.has('ALL');

  return `
    <div class="adm-sector-grid" id="uf-sectors">
      ${sectors.map(s => `
        <label class="adm-sector-item${s.id === 'ALL' ? ' adm-sector-all' : ''}">
          <input type="checkbox" value="${s.id}"
            ${sel.has(s.id) ? 'checked' : ''}
            ${s.id !== 'ALL' && isAll ? 'disabled' : ''} />
          <span>${esc(s.name)}${s.id === 'ALL' ? ' <em>(todos os setores)</em>' : ''}</span>
        </label>`).join('')}
    </div>`;
}

function bindSectorPicker() {
  const wrap = document.getElementById('uf-sectors');
  if (!wrap) return;
  const all = wrap.querySelector('input[value="ALL"]');
  if (!all) return;

  all.addEventListener('change', () => {
    wrap.querySelectorAll('input:not([value="ALL"])').forEach(cb => {
      cb.disabled = all.checked;
      if (all.checked) cb.checked = false;
    });
  });
}

function readSectors() {
  return [...document.querySelectorAll('#uf-sectors input:checked')].map(cb => cb.value);
}

// ── Formulário: Novo Usuário / Solicitante externo ───────
//
// Dois tipos de cadastro:
// - usuário do sistema: entra no app (UID do Firebase, email, cargo, setores);
// - solicitante externo: só nome e iniciais; pode ser solicitante de tarefas.
// Um externo pode virar usuário do sistema ao ser editado (promoteExternalUser).

function openUserForm({ model, sectors, linkedTasks = 0, onDone }) {
  const isEdit   = !!model;
  const external = isExternalUser(model);
  const canPickKind = !isEdit || external;   // usuário do sistema não volta a ser externo
  const startKind = external ? 'external' : 'system';
  const title = !isEdit ? 'Novo Usuário' : external ? 'Editar Solicitante Externo' : 'Editar Usuário';
  const tasksText = linkedTasks === 0 ? 'Nenhuma tarefa precisa ser atualizada.'
    : linkedTasks === 1 ? 'A 1 tarefa ligada a ele é atualizada.'
    : `As ${linkedTasks} tarefas ligadas a ele são atualizadas.`;

  openShell(`
    <div class="tc-topbar">
      <div class="tc-topbar-left">
        <span class="tc-section-icon">${icon('plus', 20)}</span>
        <span class="tc-section-title" id="uf-title">${title}</span>
      </div>
      <div class="tc-topbar-right">
        <button class="tc-icon-btn" id="uf-close" title="Fechar" aria-label="Fechar">✕</button>
      </div>
    </div>

    <div class="tc-body tc-body-single">
      <div class="tc-main">
        ${canPickKind ? `
        <fieldset class="adm-form-field uf-kind">
          <legend class="tc-meta-label">Tipo de cadastro</legend>
          <label class="uf-kind-option">
            <input type="radio" name="uf-kind" id="uf-kind-system" value="system" ${startKind === 'system' ? 'checked' : ''} />
            <span><strong>Usuário do sistema</strong><span class="tc-hint">Entra no aplicativo com email e senha.</span></span>
          </label>
          <label class="uf-kind-option">
            <input type="radio" name="uf-kind" id="uf-kind-external" value="external" ${startKind === 'external' ? 'checked' : ''} />
            <span><strong>Solicitante externo</strong><span class="tc-hint">Sem acesso ao sistema; pode ser solicitante de tarefas.</span></span>
          </label>
          ${external ? `<div class="tc-hint uf-promote-hint" id="uf-promote-hint">Ao salvar como usuário do sistema, este cadastro passa a usar o UID do Firebase. ${tasksText} Crie antes o acesso no Firebase Authentication.</div>` : ''}
        </fieldset>` : ''}

        <div class="tc-details-grid" style="margin-bottom:18px">
          <div class="tc-field adm-form-field">
            <label class="tc-meta-label" id="uf-name-label" for="uf-name">Nome</label>
            <input type="text" class="tc-input" id="uf-name" autocomplete="off"
              placeholder="Ex: João Silva" value="${esc(model?.name ?? '')}" />
          </div>
          <div class="tc-field adm-form-field">
            <label class="tc-meta-label req" for="uf-initials">Iniciais</label>
            <input type="text" class="tc-input" id="uf-initials" autocomplete="off" aria-required="true"
              maxlength="3" placeholder="Ex: JS" value="${esc(model?.initials ?? '')}"
              style="text-transform:uppercase" />
          </div>
        </div>

        <div id="uf-system-fields">
          <div class="tc-field adm-form-field">
            <label class="tc-meta-label req" for="uf-uid">UID (Firebase Auth)</label>
            <input type="text" class="tc-input" id="uf-uid" autocomplete="off" aria-required="true" aria-describedby="uf-uid-hint"
              placeholder="Ex: abc123XYZ..." value="${isEdit && !external ? esc(model.id) : ''}"
              ${isEdit && !external ? 'disabled style="opacity:.6;cursor:not-allowed"' : ''} />
            <div class="tc-hint" id="uf-uid-hint">O UID do usuário no Firebase Authentication.</div>
          </div>

          <div class="tc-field adm-form-field">
            <label class="tc-meta-label req" for="uf-email">Email</label>
            <input type="email" class="tc-input" id="uf-email" autocomplete="off" aria-required="true"
              placeholder="usuario@empresa.com" value="${esc(model?.email ?? '')}" />
          </div>

          <div class="tc-field adm-form-field">
            <label class="tc-meta-label" for="uf-role">Cargo / Função</label>
            <input type="text" class="tc-input" id="uf-role" autocomplete="off"
              placeholder="Ex: Desenvolvedor" value="${esc(model?.role ?? '')}" />
          </div>

          <div class="adm-form-field">
            <div class="tc-meta-label req" id="af-sectors-label">Setores</div>
            ${sectorPicker(sectors, external ? [] : (model?.sectorIds ?? ['ALL']))}
            <div class="tc-hint">Define quais setores o usuário pertence.</div>
          </div>
        </div>
      </div>
    </div>

    <div class="tc-footer">
      <button class="tc-btn" id="uf-cancel">Cancelar</button>
      <button class="tc-btn tc-btn-primary" id="uf-save">${icon('save', 15)} ${isEdit ? 'Salvar' : 'Criar'}</button>
    </div>
  `, 'tc-create', { labelledBy: 'uf-title' });

  bindSectorPicker();

  const $ = id => document.getElementById(id);
  const kind = () => (canPickKind ? document.querySelector('input[name="uf-kind"]:checked').value : 'system');

  // Externo: só nome (obrigatório) e iniciais
  function applyKind() {
    const ext = kind() === 'external';
    $('uf-system-fields').hidden = ext;
    $('uf-name-label').classList.toggle('req', ext);
    $('uf-name').setAttribute('aria-required', String(ext));
    if ($('uf-promote-hint')) $('uf-promote-hint').hidden = ext;
  }
  document.querySelectorAll('input[name="uf-kind"]').forEach(r => r.addEventListener('change', applyKind));
  applyKind();

  (canPickKind && !isEdit ? $('uf-kind-system') : $('uf-name')).focus();

  $('uf-close').onclick = closeModal;
  $('uf-cancel').onclick = closeModal;

  $('uf-save').onclick = async () => {
    const btn = $('uf-save');
    const uid = $('uf-uid').value.trim();
    const email = $('uf-email').value.trim();
    const name = $('uf-name').value.trim();
    const initials = $('uf-initials').value.trim();
    const role = $('uf-role').value.trim();
    const sectorIds = readSectors();

    btn.disabled = true;
    try {
      let message;
      if (kind() === 'external') {
        if (isEdit) await updateExternalUser(model.id, { name, initials });
        else await createExternalUser({ name, initials });
        message = isEdit ? 'Solicitante externo atualizado!' : 'Solicitante externo criado!';
      } else if (external) {
        const { user, movedTasks } = await promoteExternalUser(model.id, { uid, email, name, initials, role, sectorIds });
        message = `${esc(user.name)} agora é usuário do sistema.` +
          (movedTasks ? ` ${movedTasks} tarefa${movedTasks === 1 ? '' : 's'} atualizada${movedTasks === 1 ? '' : 's'}.` : '');
      } else if (isEdit) {
        await updateUser(model.id, { email, name: name || email, initials: initials.toUpperCase(), role: role || 'Colaborador', sectorIds });
        message = 'Usuário atualizado!';
      } else {
        await createUser({ uid, email, name, initials, role, sectorIds });
        message = 'Usuário criado!';
      }
      closeModal();
      showToast(message, 'success');
      await onDone();
    } catch (err) {
      showToast(esc(err.message), 'error');
      btn.disabled = false;
    }
  };
}

// ── View ─────────────────────────────────────────────────

export async function initUsers(container) {
  const currentUser = await getCurrentUser();
  if (!await isAdmin(currentUser)) { renderAccessDenied(container); return; }

  let search = '';
  let users = [];
  let sectors = [];
  let tasks = [];

  async function reload() {
    [users, sectors, tasks] = await Promise.all([getUsers(), getSectors(), getTasks()]);
  }

  function renderTable() {
    const term = search.toLowerCase().trim();
    const filtered = term
      ? users.filter(u => u.name?.toLowerCase().includes(term) || u.email?.toLowerCase().includes(term))
      : users;

    const body = document.getElementById('users-body');
    body.innerHTML = `
      <table class="adm-table">
        <thead>
          <tr>
            <th>Iniciais</th>
            <th>Nome</th>
            <th>Email</th>
            <th>Cargo</th>
            <th>Setores</th>
            <th class="adm-actions-col"></th>
          </tr>
        </thead>
        <tbody>
          ${filtered.length ? filtered.map(u => `
            <tr data-id="${esc(u.id)}">
              <td><span class="user-avatar-sm">${esc(u.initials ?? '?')}</span></td>
              <td><span class="adm-name">${esc(u.name)}</span></td>
              <td class="text-muted text-small">${esc(u.email ?? '—')}</td>
              <td class="text-small">${isExternalUser(u)
                ? '<span class="badge badge-external" title="Sem acesso ao sistema; pode ser solicitante de tarefas">Solicitante externo</span>'
                : esc(u.role ?? '—')}</td>
              <td>${sectorBadges(u.sectorIds, sectors)}</td>
              <td class="adm-actions-col">
                <div class="adm-row-actions">
                  <button class="btn btn-ghost btn-sm" data-act="edit" data-id="${esc(u.id)}" title="Editar" aria-label="Editar ${esc(u.name)}">
                    ${icon('edit', 14)} Editar
                  </button>
                </div>
              </td>
            </tr>`).join('')
          : `<tr><td colspan="6"><div class="adm-empty">Nenhum usuário encontrado.</div></td></tr>`}
        </tbody>
      </table>`;

    body.querySelectorAll('[data-act="edit"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const u = users.find(x => x.id === btn.dataset.id);
        if (!u) return;
        // Externo: quantas tarefas serão atualizadas se ele virar usuário do sistema
        const linkedTasks = isExternalUser(u)
          ? tasks.filter(t => [t.requesterId, t.responsibleId, t.createdById].includes(u.id)).length
          : 0;
        openUserForm({ model: u, sectors, linkedTasks, onDone: refresh });
      });
    });
  }

  async function refresh() {
    await reload();
    document.getElementById('cnt-users').textContent = users.length;
    renderTable();
  }

  await reload();

  container.innerHTML = `
    <div class="tasks-toolbar adm-toolbar">
      <div class="status-tabs">
        <button type="button" class="status-tab active" aria-pressed="true" disabled>
          Usuários <span class="badge badge-count" id="cnt-users">${users.length}</span>
        </button>
      </div>

      <div class="search-bar">
        <div class="search-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
          </svg>
          <input type="text" class="search-input" id="users-search" placeholder="Buscar por nome ou email..." aria-label="Buscar por nome ou email" />
        </div>
        <button class="btn btn-primary btn-sm" id="users-new">
          ${icon('plus', 15)} Novo Usuário
        </button>
      </div>
    </div>

    <div class="adm-hint">
      Usuário do sistema: primeiro crie o acesso no Firebase Authentication (email + senha) e registre-o aqui com o UID gerado.
      Solicitante externo: só nome e iniciais. Pode ser solicitante de tarefas e, depois, virar usuário do sistema pelo Editar.
    </div>

    <div id="users-body"></div>
  `;

  renderTable();

  document.getElementById('users-search').addEventListener('input', e => {
    search = e.target.value;
    renderTable();
  });

  document.getElementById('users-new').addEventListener('click', () => {
    openUserForm({ sectors, onDone: refresh });
  });
}
