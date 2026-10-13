// ── Configurações — perfil, timer, links, Dashboard Equipe e sessão ─
//
// Aberta pelo usuário no topo do menu lateral.

import {
  getCurrentUser, getSectors, isAdmin, getTeamDashboardPrefs, saveTeamDashboardPrefs,
} from '../store.js';
import { PRESET_DAYS } from '../team-dashboard-state.js';
import { listBrowsers, getLinkBrowser, setLinkBrowser } from '../components/external-links.js';
import { getDefaultView, setDefaultView } from './tasks-kanban.js';
import { logout } from '../auth.js';
import {
  isTimerEnabled, setTimerEnabled, stopTaskTimer, flushTaskTimer, getAutoStop, setAutoStop,
} from '../components/task-timer.js';
import { esc } from './modals.js';
import { showToast } from '../utils.js';

// `reload` pode ser trocado nos testes (o padrão recarrega a janela).
export async function initSettings(container, { reload = () => location.reload() } = {}) {
  const [user, sectors] = await Promise.all([getCurrentUser(), getSectors()]);
  const autoStop = getAutoStop(user.id);
  const admin = await isAdmin(user);
  let teamDays = admin ? (await getTeamDashboardPrefs()).defaultDays : null;
  const browsers = await listBrowsers({ refresh: true });   // pode ter instalado um navegador novo
  const browserPref = getLinkBrowser(user.id);
  const browserOptions = [
    { id: '', name: 'Navegador padrão do Windows' },
    ...browsers,
    ...(browserPref && !browsers.some(b => b.id === browserPref)
      ? [{ id: browserPref, name: `${browserPref} (não encontrado — abre no padrão)` }] : []),
  ];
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
        <div class="set-row">
          <div class="set-row-text">
            <label class="set-row-title" for="set-autostop">Parar o timer automaticamente</label>
            <div class="set-row-desc">Todos os dias, no horário escolhido, o timer pausa sozinho e registra o tempo até esse horário — mesmo que o computador esteja suspenso. Se você iniciar o timer depois do horário, ele não pausa naquele dia.</div>
          </div>
          <div class="set-autostop">
            <input type="time" class="form-input set-time" id="set-autostop-time" aria-label="Horário da parada automática"
              value="${autoStop.time}" ${autoStop.enabled ? '' : 'disabled'} />
            <input type="checkbox" class="set-switch" id="set-autostop" ${autoStop.enabled ? 'checked' : ''} />
          </div>
        </div>
      </section>

      <section class="set-card">
        <div class="set-card-title">Minhas Tarefas</div>
        <div class="set-row">
          <div class="set-row-text">
            <label class="set-row-title" for="set-tasks-view">Abrir Minhas Tarefas em</label>
            <div class="set-row-desc">Lista: cartões em grade, com abas por status. Kanban: uma coluna por status, e arrastar um cartão muda o status. Dá para trocar a qualquer momento pelo botão na própria página.</div>
          </div>
          <select class="form-select set-select" id="set-tasks-view">
            <option value="list" ${getDefaultView(user.id) === 'list' ? 'selected' : ''}>Lista</option>
            <option value="kanban" ${getDefaultView(user.id) === 'kanban' ? 'selected' : ''}>Kanban</option>
          </select>
        </div>
      </section>

      <section class="set-card">
        <div class="set-card-title">Links</div>
        <div class="set-row">
          <div class="set-row-text">
            <label class="set-row-title" for="set-browser">Navegador para abrir links</label>
            <div class="set-row-desc">Links das tarefas nunca abrem dentro do aplicativo. Ao clicar num link, o app pergunta antes de abrir neste navegador.</div>
          </div>
          <select class="form-select set-select" id="set-browser">
            ${browserOptions.map(b => `<option value="${esc(b.id)}" ${b.id === browserPref ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          </select>
        </div>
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

  // Parada automática do timer
  const autoBox  = document.getElementById('set-autostop');
  const autoTime = document.getElementById('set-autostop-time');
  const saveAutoStop = () => {
    const saved = setAutoStop(user.id, { enabled: autoBox.checked, time: autoTime.value });
    autoTime.value = saved.time;   // horário inválido ou apagado: volta ao último válido
    autoTime.disabled = !saved.enabled;
    showToast(saved.enabled ? `O timer vai parar sozinho às ${saved.time}.` : 'Parada automática do timer desligada.', 'success');
  };
  autoBox.addEventListener('change', saveAutoStop);
  autoTime.addEventListener('change', saveAutoStop);

  const viewSelect = document.getElementById('set-tasks-view');
  viewSelect.addEventListener('change', () => {
    setDefaultView(user.id, viewSelect.value);
    showToast(`Minhas Tarefas vai abrir em ${viewSelect.value === 'kanban' ? 'Kanban' : 'Lista'}.`, 'success');
  });

  const browserSelect = document.getElementById('set-browser');
  browserSelect.addEventListener('change', () => {
    setLinkBrowser(user.id, browserSelect.value);
    const label = browserSelect.selectedOptions[0]?.textContent.trim() ?? '';
    showToast(browserSelect.value ? `Links vão abrir no ${esc(label)}.` : 'Links vão abrir no navegador padrão do Windows.', 'success');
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
