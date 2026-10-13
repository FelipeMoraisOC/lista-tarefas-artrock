// ── Ordenação das tarefas — Minhas Tarefas (e Kanban) ─────
//
// Cada critério tem uma direção padrão: crescente, menos "Última
// modificação" (mais recentes primeiro). Clicar de novo no critério ativo
// inverte a direção. Valores vazios (sem prazo, sem solicitante) ficam
// sempre por último; empate é desfeito pelo nome, de A a Z.
// A escolha é lembrada por usuário neste computador.

const STORAGE_PREFIX = 'artrock:tasks-sort:';

const STATUS   = { 'Para Fazer': 0, 'Em Andamento': 1, 'Concluído': 2 };
const PRIORITY = { Alta: 0, Média: 1, Baixa: 2 };

const compareText = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });

// key(task, ctx) → valor comparável; null = vazio (vai para o fim)
export const SORTS = {
  status:      { label: 'Status',             key: t => STATUS[t.status] ?? null },
  priority:    { label: 'Prioridade',         key: t => PRIORITY[t.priority] ?? null },
  deadline:    { label: 'Prazo',              key: t => t.deadline || null },
  requesterId: { label: 'Solicitante',        key: (t, { users }) => users.find(u => u.id === t.requesterId)?.name || null },
  updatedAt:   { label: 'Última modificação', key: t => t.updatedAt || t.createdAt || null, dir: 'desc' },
};

export const DEFAULT_SORT = { by: 'status', dir: 'asc' };

export const defaultDir = by => SORTS[by]?.dir ?? 'asc';

export function nextSort(current, by) {
  if (current.by === by) return { by, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { by, dir: defaultDir(by) };
}

export const sortLabel = ({ by, dir }) =>
  `${SORTS[by].label}, ${dir === 'desc' ? 'decrescente' : 'crescente'}`;

const compareValues = (a, b) =>
  (typeof a === 'number' && typeof b === 'number' ? a - b : compareText(String(a), String(b)));

export function sortTasks(list, { by, dir }, ctx = { users: [] }) {
  const sort = SORTS[by] ?? SORTS[DEFAULT_SORT.by];
  const sign = dir === 'desc' ? -1 : 1;
  const keyed = list.map(t => ({ t, k: sort.key(t, ctx) }));
  return keyed.sort((a, b) => {
    if (a.k === null || b.k === null) {
      if (a.k !== b.k) return a.k === null ? 1 : -1;   // vazio sempre por último
    } else {
      const r = compareValues(a.k, b.k);
      if (r) return r * sign;
    }
    return compareText(a.t.name ?? '', b.t.name ?? '');
  }).map(x => x.t);
}

// ── Guardar no aparelho ───────────────────────────────────

export function loadSort(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_PREFIX + uid) ?? 'null');
    if (saved && SORTS[saved.by]) {
      return { by: saved.by, dir: saved.dir === 'asc' || saved.dir === 'desc' ? saved.dir : defaultDir(saved.by) };
    }
  } catch { /* corrompido: padrão */ }
  return { ...DEFAULT_SORT };
}

export function saveSort(uid, sort) {
  try {
    localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(sort));
  } catch { /* sem storage: vale só enquanto a tela estiver aberta */ }
}
