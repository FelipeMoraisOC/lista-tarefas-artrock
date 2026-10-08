// Preferências da Dashboard Equipe guardadas na conta (store.js → users/{uid}.teamDashboard)

import { describe, it, expect, beforeEach } from 'vitest';
import { __doc, __writes } from 'firebase/firestore';
import { getTeamDashboardPrefs, saveTeamDashboardPrefs, getCurrentUser } from '../../renderer/js/store.js';
import { seedWorld, signInAs, USERS } from '../helpers/world.js';

beforeEach(() => {
  seedWorld();
  signInAs(USERS.admin);
});

describe('Preferências da Dashboard Equipe (na conta)', () => {
  it('sem nada salvo: 14 dias, sem gráficos personalizados nem presets', async () => {
    expect(await getTeamDashboardPrefs()).toEqual({ defaultDays: 14, customCharts: [], presets: [] });
  });

  it('salva só os campos pedidos, sem mexer no resto do usuário', async () => {
    await saveTeamDashboardPrefs({ defaultDays: 30 });
    await saveTeamDashboardPrefs({ customCharts: [{ id: 'cc-1', title: 'Teste' }] });

    expect(__doc('users', USERS.admin.id)).toEqual({
      ...USERS.admin,
      teamDashboard: { defaultDays: 30, customCharts: [{ id: 'cc-1', title: 'Teste' }] },
    });
    expect(__writes('users', 'updateDoc').at(-1).data).toEqual({ 'teamDashboard.customCharts': [{ id: 'cc-1', title: 'Teste' }] });
  });

  it('a leitura seguinte já vem atualizada (cache do usuário renovado)', async () => {
    await getCurrentUser();
    await saveTeamDashboardPrefs({ defaultDays: 7 });
    expect((await getTeamDashboardPrefs()).defaultDays).toBe(7);
  });

  it('sem sessão, não grava nada', async () => {
    signInAs(null);
    await expect(saveTeamDashboardPrefs({ defaultDays: 7 })).rejects.toThrow(/sessão/);
    expect(__writes('users')).toHaveLength(0);
  });
});
