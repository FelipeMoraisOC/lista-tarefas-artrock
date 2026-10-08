// ── Configurações — perfil, timer, Dashboard Equipe e sessão ─
//
// Aberta pelo usuário no topo do menu lateral.

import {
  getCurrentUser, getSectors, isAdmin, getTeamDashboardPrefs, saveTeamDashboardPrefs,
} from '../store.js';
import { PRESET_DAYS } from '../team-dashboard-state.js';
import { logout } from '../auth.js';
import {
  isTimerEnabled, setTimerEnabled, stopTaskTimer, flushTaskTimer,
} from '../components/task-timer.js';
import { esc } from './modals.js';
import { showToast } from '../utils.js';

// `reload` pode ser trocado nos testes (o padrão recarrega a janela).
export async function initSettings(container, { reload = () => location.reload() } = {}) {
  const [user, sectors] = await Promise.all([getCurrentUser(), getSectors()]);
  const admin = await isAdmin(user);
  let teamDays = admin ? (await getTeamDashboardPrefs()).defaultDays : null;
  const sectorNames = (user.sectorIds ?? [])
    .map(id => sectors.find(s => s.id === id)?.name ?? id)
    .join(', ');

  container.innerHTML = `
    <div class="set-wrap">
      <section class="set-card set-profile">
        <span class="user-avatar set-avatar">${esc(user.initials)}</span>
        <div class="set-profile-info">
          <div class="set-name">${esc(user.name)}</div>
          <div class="set-meta">${esc(user.role ?? '')}${user.email ? ` · ${esc(user.email)}` : ''}</div>
          <div class="set-meta">Setores: ${esc(sectorNames || '—')}</div>
        </div>
      </section>

      <section class="set-card">
        <div class="set-card-title">Timer</div>
        <label class="set-row" for="set-timer">
          <div class="set-row-text">
            <div class="set-row-title">Timer das tarefas em andamento</div>
            <div class="set-row-desc">Mostra no menu lateral o timer que registra as Horas Investidas. Ao desativar, o tempo em andamento é salvo e o timer é pausado.</div>
          </div>
          <input type="checkbox" class="set-switch" id="set-timer" ${isTimerEnabled(user.id) ? 'checked' : ''} />
        </label>
      </section>

      ${admin ? `
      <section class="set-card">
        <div class="set-card-title">Dashboard Equipe</div>
        <fieldset class="set-row set-fieldset">
          <legend class="set-row-text">
            <span class="set-row-title">PRESET Dashboard Equipe</span>
            <span class="set-row-desc">Período que a Dashboard Equipe mostra ao abrir e ao clicar em "Resetar filtros".</span>
          </legend>
          <div class="set-choices">
            ${PRESET_DAYS.map(d => `
              <label class="set-choice"><input type="radio" name="set-team-days" value="${d}" ${d === teamDays ? 'checked' : ''} /> Últimos ${d} dias</label>`).join('')}
          </div>
        </fieldset>
      </section>` : ''}

      <section class="set-card">
        <div class="set-card-title">Aplicação</div>
        <div class="set-row">
          <div class="set-row-text">
            <div class="set-row-title">Recarregar aplicação</div>
            <div class="set-row-desc">Busca todos os dados novamente. O timer continua de onde parou.</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="set-reload">Recarregar</button>
        </div>
        <div class="set-row">
          <div class="set-row-text">
            <div class="set-row-title">Sair da conta</div>
            <div class="set-row-desc">O tempo do timer é salvo antes de sair.</div>
          </div>
          <button type="button" class="btn btn-danger btn-sm" id="set-logout">Sair</button>
        </div>
      </section>
    </div>`;

  const timerSwitch = document.getElementById('set-timer');
  timerSwitch.addEventListener('change', async () => {
    const enabled = timerSwitch.checked;
    timerSwitch.disabled = true;
    try {
      await setTimerEnabled(user, enabled);
      showToast(enabled ? 'Timer ativado.' : 'Timer desativado. O tempo em andamento foi salvo.', 'success');
    } catch (err) {
      showToast(`Erro ao ${enabled ? 'ativar' : 'desativar'} o timer: ${esc(err.message)}`, 'error');
      timerSwitch.checked = !enabled;
    } finally {
      timerSwitch.disabled = false;
    }
  });

  container.querySelectorAll('input[name="set-team-days"]').forEach(radio => {
    radio.addEventListener('change', async () => {
      const days = Number(radio.value);
      const radios = [...container.querySelectorAll('input[name="set-team-days"]')];
      radios.forEach(r => { r.disabled = true; });
      try {
        await saveTeamDashboardPrefs({ defaultDays: days });
        teamDays = days;
        showToast(`Dashboard Equipe: o padrão agora é "Últimos ${days} dias".`, 'success');
      } catch (err) {
        showToast(`Não foi possível salvar o PRESET: ${esc(err.message)}`, 'error');
        radios.forEach(r => { r.checked = Number(r.value) === teamDays; });
      } finally {
        radios.forEach(r => { r.disabled = false; });
      }
    });
  });

  document.getElementById('set-reload').addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    await flushTaskTimer();   // grava o tempo atual antes de recarregar
    reload();
  });

  document.getElementById('set-logout').addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    await stopTaskTimer();    // pausa e grava o tempo antes de perder a sessão
    history.replaceState(null, '', '#dashboard');   // próximo login abre no Dashboard
    await logout();           // onAuthChange cuida de mostrar a tela de login
  });
}
