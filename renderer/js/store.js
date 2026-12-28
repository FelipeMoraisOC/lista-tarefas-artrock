// ── Data store — Firestore + Firebase Auth ────────────────
//
// Todas as assinaturas de exportação são idênticas à versão JSON/IPC
// anterior, para que as views não precisem ser alteradas.

import { db, auth } from './firebase.js';
import {
  collection, doc, getDocs, getDoc, setDoc, updateDoc, deleteDoc,
  query, where, writeBatch, onSnapshot,
} from 'firebase/firestore';
import { responsibleOf } from './utils.js';

let _cache   = {};
let _loading = {};   // leituras em andamento — chamadas simultâneas reaproveitam a mesma
let _gen     = 0;    // invalidação: leitura iniciada antes de um bust() não entra no cache

// ── Low-level ─────────────────────────────────────────────

async function loadCollection(name) {
  if (_cache[name] !== undefined) return _cache[name];
  if (_loading[name]) return _loading[name];

  const gen = _gen;
  const p = getDocs(collection(db, name))
    .then(snap => {
      const data = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      if (gen === _gen) _cache[name] = data;
      return data;
    })
    .finally(() => { if (_loading[name] === p) delete _loading[name]; });

  _loading[name] = p;
  return p;
}

export function bust(key) {
  _gen++;
  if (key) { delete _cache[key]; delete _loading[key]; }
  else { _cache = {}; _loading = {}; }
}

// ── Reference data ────────────────────────────────────────

export const getSectors       = () => loadCollection('sectors');
export const getUsers         = () => loadCollection('users');
export const getActivityTypes = () => loadCollection('activityTypes');
export const getCategories    = () => loadCollection('categories');
export const getTasks         = () => loadCollection('tasks');

// ── Session / current user ────────────────────────────────

export async function getCurrentUser() {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) return null;

  if (_cache._currentUser) return _cache._currentUser;
  const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
  if (!snap.exists()) return null;
  const user = { ...snap.data(), id: snap.id };
  _cache._currentUser = user;
  return user;
}

// ── Filtered getters ──────────────────────────────────────

export async function getActivityTypesForUser(user) {
  const all = await getActivityTypes();
  return all.filter(at =>
    at.sectorIds.includes('ALL') ||
    at.sectorIds.some(s => user.sectorIds.includes(s))
  );
}

export async function getCatsForTypeAndUser(activityTypeId, user) {
  const all = await getCategories();
  return all.filter(c =>
    c.activityTypeId === activityTypeId && (
      c.sectorIds.includes('ALL') ||
      c.sectorIds.some(s => user.sectorIds.includes(s))
    )
  );
}

// ── Task CRUD ─────────────────────────────────────────────

function newId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Avisa quem acompanha as tarefas (ex.: timer do menu) que algo mudou.
function tasksChanged() {
  bust('tasks');
  window.dispatchEvent(new Event('tasks-changed'));
}

function newTask(data, now) {
  return {
    ...data,
    id: newId(data.type === 'subtask' ? 'sub' : 'task'),
    createdAt: now,                       // mesmo instante: tarefa nova não tem "última atualização"
    updatedAt: now,
    statusChangedAt: now,                 // quando entrou no status atual (ordem do Kanban)
  };
}

export async function createTask(data) {
  const task = newTask(data, new Date().toISOString());
  await setDoc(doc(db, 'tasks', task.id), task);
  tasksChanged();
  return task;
}

// Várias tarefas num lote só (tarefa delegada a várias pessoas): ou todas
// são criadas, ou nenhuma.
export async function createTasks(list) {
  const now = new Date().toISOString();
  const tasks = list.map(data => newTask(data, now));
  const batch = writeBatch(db);
  tasks.forEach(t => batch.set(doc(db, 'tasks', t.id), t));
  await batch.commit();
  tasksChanged();
  return tasks;
}

export async function updateTask(id, updates) {
  const docRef = doc(db, 'tasks', id);
  const snap = await getDoc(docRef);
  if (!snap.exists()) throw new Error(`Tarefa ${id} não encontrada.`);

  // `statusChangedAt` é do store: muda só quando o status muda de fato
  // (uma cópia antiga da tarefa, como a do detalhe, nunca o sobrescreve)
  const { statusChangedAt: _ignored, ...fields } = updates;
  const now = new Date().toISOString();
  const merged = { ...fields, updatedAt: now };
  if ('status' in fields && fields.status !== snap.data().status) merged.statusChangedAt = now;
  await updateDoc(docRef, merged);
  tasksChanged();
  return { ...snap.data(), ...merged, id };
}

// Escrita direta, sem leitura prévia — usada pelo timer. A gravação entra na
// fila offline do Firestore na hora, mesmo sem conexão ou com o app fechando.
export async function patchTask(id, fields) {
  await updateDoc(doc(db, 'tasks', id), { ...fields, updatedAt: new Date().toISOString() });
  tasksChanged();
}

export async function deleteTask(id) {
  // Deletar a tarefa e todas as subtarefas (parentId === id)
  const batch = writeBatch(db);
  batch.delete(doc(db, 'tasks', id));

  const subsQuery = query(collection(db, 'tasks'), where('parentId', '==', id));
  const subs = await getDocs(subsQuery);
  subs.forEach(s => batch.delete(s.ref));

  await batch.commit();
  tasksChanged();
}

// ── Tarefas ao vivo ───────────────────────────────────────
//
// Mudanças feitas fora deste computador (por colegas ou pela IA) entram direto
// no cache, sem reler a coleção: cada mudança custa uma leitura por pessoa.
// Avisa o timer (`tasks-changed`) e a tela aberta (`tasks-synced`, com
// `detail.changed`: [{ before, after }]).

const LIVE_MARGIN_MS = 10 * 60_000;   // relógios dos computadores podem diferir

export function watchTasks() {
  const since = new Date(Date.now() - LIVE_MARGIN_MS).toISOString();
  let first = true;

  return onSnapshot(
    query(collection(db, 'tasks'), where('updatedAt', '>', since)),
    snap => {
      const initial = first;
      first = false;
      // As escritas deste computador já atualizam a tela por conta própria
      const changes = snap.docChanges().filter(c => !c.doc.metadata.hasPendingWrites);
      if (changes.length) applyRemote(changes, initial);
    },
    err => console.error('[store] Atualização ao vivo interrompida', err),
  );
}

function applyRemote(changes, initial) {
  const cached = _cache.tasks;
  if (!cached) {
    if (initial) return;               // a primeira leitura já traz estas tarefas
    bust('tasks');                     // leitura em andamento pode ter vindo sem a mudança
  }

  const tasks   = [...(cached ?? [])];
  const changed = [];
  changes.forEach(({ type, doc: d }) => {
    const i      = tasks.findIndex(t => t.id === d.id);
    const before = i < 0 ? null : tasks[i];
    const after  = type === 'removed' ? null : { ...d.data(), id: d.id };
    if (cached && !before && !after) return;
    if (before && after && before.updatedAt === after.updatedAt) return;   // já conhecida
    if (!after) { if (before) tasks.splice(i, 1); }
    else if (before) tasks[i] = after;
    else tasks.push(after);
    changed.push({ before, after });
  });
  if (!changed.length) return;

  if (cached) _cache.tasks = tasks;
  window.dispatchEvent(new Event('tasks-changed'));
  window.dispatchEvent(new CustomEvent('tasks-synced', { detail: { changed } }));
}

// ── User management (admin) ──────────────────────────────

export async function createUser({ uid, email, name, initials, role, sectorIds }) {
  if (!uid?.trim()) throw new Error('UID é obrigatório.');
  if (!email?.trim()) throw new Error('Email é obrigatório.');
  if (!initials?.trim()) throw new Error('Iniciais são obrigatórias.');

  const existing = await getDoc(doc(db, 'users', uid));
  if (existing.exists()) throw new Error(`Já existe um usuário com UID "${uid}".`);

  const user = {
    id: uid,
    email: email.trim(),
    name: (name || '').trim() || email.trim(),
    initials: initials.trim().toUpperCase(),
    role: (role || '').trim() || 'Colaborador',
    sectorIds: sectorIds?.length ? sectorIds : ['ALL'],
  };
  await setDoc(doc(db, 'users', uid), user);
  bust('users');
  return user;
}

export async function updateUser(uid, updates) {
  const docRef = doc(db, 'users', uid);
  const snap = await getDoc(docRef);
  if (!snap.exists()) throw new Error(`Usuário ${uid} não encontrado.`);

  const merged = { ...updates };
  await updateDoc(docRef, merged);
  bust('users');
  bust('_currentUser');
  return { ...snap.data(), ...merged, id: uid };
}

// ── Solicitantes externos ─────────────────────────────────
// Pessoas sem acesso ao sistema (sem email, UID, cargo nem setor) que podem
// ser solicitantes de tarefas. Ficam em `users` com `external: true` e id
// próprio ("ext-…"). Nunca são responsáveis (não conseguem entrar no app).

export const isExternalUser = u => !!u?.external;
export const systemUsers    = users => users.filter(u => !isExternalUser(u));

function externalFields({ name, initials }) {
  const nm = String(name ?? '').trim();
  const ini = String(initials ?? '').trim().toUpperCase();
  if (!nm) throw new Error('Informe o nome.');
  if (!ini) throw new Error('Iniciais são obrigatórias.');
  return { name: nm, initials: ini };
}

export async function createExternalUser(data) {
  const fields = externalFields(data);
  const id = newId('ext');
  const user = { id, ...fields, external: true };
  await setDoc(doc(db, 'users', id), user);
  bust('users');
  return user;
}

export async function updateExternalUser(id, data) {
  const fields = externalFields(data);
  await updateDoc(doc(db, 'users', id), fields);
  bust('users');
}

// Vira usuário do sistema: o documento passa a ter o UID do Firebase como id
// (é assim que o login encontra o perfil). Num lote só: cria o usuário, troca
// o id antigo nas tarefas e apaga o cadastro externo — se falhar, nada muda.
const BATCH_LIMIT = 450;   // o Firestore aceita até 500 operações por lote

export async function promoteExternalUser(extId, { uid, email, name, initials, role, sectorIds }) {
  if (!uid?.trim()) throw new Error('UID é obrigatório.');
  if (!email?.trim()) throw new Error('Email é obrigatório.');
  if (!initials?.trim()) throw new Error('Iniciais são obrigatórias.');

  const ext = await getDoc(doc(db, 'users', extId));
  if (!ext.exists() || !ext.data().external) throw new Error(`O cadastro ${extId} não é um solicitante externo.`);
  const id = uid.trim();
  if ((await getDoc(doc(db, 'users', id))).exists()) throw new Error(`Já existe um usuário com UID "${id}".`);

  const user = {
    id,
    email: email.trim(),
    name: (name || '').trim() || ext.data().name,
    initials: initials.trim().toUpperCase(),
    role: (role || '').trim() || 'Colaborador',
    sectorIds: sectorIds?.length ? sectorIds : ['ALL'],
  };

  // Tarefas que apontam para o cadastro externo
  const updates = new Map();   // taskId → { ref, fields }
  for (const field of ['requesterId', 'responsibleId', 'createdById']) {
    const snap = await getDocs(query(collection(db, 'tasks'), where(field, '==', extId)));
    snap.forEach(d => {
      const cur = updates.get(d.id) ?? { ref: d.ref, fields: {} };
      cur.fields[field] = id;
      updates.set(d.id, cur);
    });
  }

  // Muitas tarefas: as primeiras vão em lotes à parte; o último lote cria o
  // usuário e apaga o externo (repetir depois de uma falha continua de onde parou).
  const items = [...updates.values()];
  while (items.length > BATCH_LIMIT) {
    const batch = writeBatch(db);
    items.splice(0, BATCH_LIMIT).forEach(({ ref, fields }) => batch.update(ref, fields));
    await batch.commit();
  }
  const batch = writeBatch(db);
  items.forEach(({ ref, fields }) => batch.update(ref, fields));
  batch.set(doc(db, 'users', id), user);
  batch.delete(doc(db, 'users', extId));
  await batch.commit();

  bust('users');
  tasksChanged();
  return { user, movedTasks: updates.size };
}

// ── Dashboard Equipe — preferências na conta ──────────────
// Ficam no próprio usuário (users/{uid}.teamDashboard): acompanham o admin em
// qualquer computador. As regras do Firestore já deixam o Admin editar `users`.

const TEAM_DASH_DEFAULTS = { defaultDays: 14, customCharts: [], presets: [] };

export async function getTeamDashboardPrefs() {
  const user = await getCurrentUser();
  return { ...TEAM_DASH_DEFAULTS, ...(user?.teamDashboard ?? {}) };
}

// patch: { defaultDays?, customCharts?, presets? } — grava só esses campos.
export async function saveTeamDashboardPrefs(patch) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sem sessão: entre novamente para salvar.');
  const fields = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`teamDashboard.${k}`, v]));
  await updateDoc(doc(db, 'users', uid), fields);
  bust('users');
  bust('_currentUser');
}

// ── Controle de acesso por setor ──────────────────────────
// IDs fixos, iguais aos usados em firestore.rules — manter os dois em sincronia.

const ADMIN_SECTOR_ID    = 's4';
const MANAGER_SECTOR_IDS = [ADMIN_SECTOR_ID, 's5'];   // Admin e Gestão

export async function isAdmin(user) {
  return !!user?.sectorIds?.includes(ADMIN_SECTOR_ID);
}

// Setores cujas tarefas ficam ocultas no Backlog para quem não é Admin/Gestão.
export async function getRestrictedSectorIds() {
  return MANAGER_SECTOR_IDS;
}

// Admin ou Gestão: acesso total às tarefas.
export async function isManager(user) {
  return !!user?.sectorIds?.some(s => MANAGER_SECTOR_IDS.includes(s));
}

// ── Tarefa delegada: tipos e categorias pelos setores de quem recebe ──
// Nunca oferece os de Admin e Gestão; os marcados "TODOS" sempre aparecem.

const isManagerSector = s => MANAGER_SECTOR_IDS.includes(s);

// Setores das pessoas escolhidas (ou todos, com `showAll`), na ordem de `sectors`.
export function delegationSectorIds(people, sectors, showAll = false) {
  const own = new Set(people.flatMap(p => p?.sectorIds ?? []));
  return sectors
    .map(s => s.id)
    .filter(id => id !== 'ALL' && !isManagerSector(id) && (showAll || own.has(id)));
}

const inSectors = (item, sectorIds) =>
  item.sectorIds.includes('ALL') || item.sectorIds.some(s => !isManagerSector(s) && sectorIds.includes(s));

export const typesForSectors = (types, sectorIds) => types.filter(t => inSectors(t, sectorIds));

export function catsForTypeAndSectors(categories, activityTypeId, sectorIds) {
  if (!activityTypeId) return [];
  return categories.filter(c => c.activityTypeId === activityTypeId && inSectors(c, sectorIds));
}

// Nome dos setores de um tipo/categoria (sem Admin e Gestão), para mostrar ao lado.
export function sectorLabel(item, sectors) {
  if (item.sectorIds.includes('ALL')) return 'Todos os setores';
  return sectors
    .filter(s => item.sectorIds.includes(s.id) && !isManagerSector(s.id))
    .map(s => s.name)
    .join(', ');
}

// Setor da tarefa. Tarefas criadas fora do Backlog não têm `sectorId`:
// usa o primeiro setor do responsável (ou do criador).
export function taskSectorId(task, users) {
  if (task.sectorId) return task.sectorId;
  for (const uid of [responsibleOf(task), task.createdById]) {
    const sid = users.find(u => u.id === uid)?.sectorIds?.find(s => s !== 'ALL');
    if (sid) return sid;
  }
  return null;
}

// Pode editar/excluir: responsável, criador ou Admin/Gestão.
// Sub-tarefas também podem ser editadas por quem gerencia a tarefa pai.
export function canEditTask(task, user, manager, parent = null) {
  if (manager) return true;
  if (!user) return false;   // sem sessão (ex.: caiu enquanto o detalhe abria) → só visualização
  const owns = t => !!t && (t.createdById === user.id || responsibleOf(t) === user.id);
  return owns(task) || owns(parent);
}

// ── Reference data CRUD (admin only) ──────────────────────

const norm = s => String(s ?? '').trim().toLowerCase();

function cleanName(name, label) {
  const v = String(name ?? '').trim();
  if (!v) throw new Error(`Informe o nome d${label}.`);
  return v;
}

function cleanSectorIds(sectorIds) {
  const ids = [...new Set((sectorIds ?? []).filter(Boolean))];
  if (!ids.length) throw new Error('Selecione ao menos um setor.');
  return ids.includes('ALL') ? ['ALL'] : ids;
}

export async function getUsageCounts() {
  const tasks = await getTasks();
  const byActivityType = {};
  const byCategory     = {};
  for (const t of tasks) {
    if (t.activityTypeId) byActivityType[t.activityTypeId] = (byActivityType[t.activityTypeId] ?? 0) + 1;
    if (t.categoryId)     byCategory[t.categoryId]         = (byCategory[t.categoryId]     ?? 0) + 1;
  }
  return { byActivityType, byCategory };
}

// ── Activity types ──

export async function createActivityType({ name, sectorIds }) {
  const all  = await getActivityTypes();
  const nm   = cleanName(name, 'o tipo de atividade');
  const secs = cleanSectorIds(sectorIds);
  if (all.some(a => norm(a.name) === norm(nm)))
    throw new Error(`Já existe um tipo de atividade chamado "${nm}".`);

  const id = newId('at');
  const at = { id, name: nm, sectorIds: secs };
  await setDoc(doc(db, 'activityTypes', id), at);
  bust('activityTypes');
  return at;
}

export async function updateActivityType(id, { name, sectorIds }) {
  const all = await getActivityTypes();
  const i   = all.findIndex(a => a.id === id);
  if (i < 0) throw new Error(`Tipo de atividade ${id} não encontrado.`);

  const nm   = cleanName(name, 'o tipo de atividade');
  const secs = cleanSectorIds(sectorIds);
  if (all.some(a => a.id !== id && norm(a.name) === norm(nm)))
    throw new Error(`Já existe um tipo de atividade chamado "${nm}".`);

  const updated = { ...all[i], name: nm, sectorIds: secs };
  await setDoc(doc(db, 'activityTypes', id), updated);
  bust('activityTypes');
  return updated;
}

export async function deleteActivityType(id) {
  const [all, cats, usage] = await Promise.all([getActivityTypes(), getCategories(), getUsageCounts()]);
  if (!all.some(a => a.id === id)) throw new Error(`Tipo de atividade ${id} não encontrado.`);

  const used = usage.byActivityType[id] ?? 0;
  if (used) throw new Error(`Não é possível excluir: ${used} tarefa(s) usam este tipo de atividade.`);

  const linked = cats.filter(c => c.activityTypeId === id).length;
  if (linked) throw new Error(`Não é possível excluir: ${linked} categoria(s) vinculada(s). Exclua ou mova as categorias primeiro.`);

  await deleteDoc(doc(db, 'activityTypes', id));
  bust('activityTypes');
}

// ── Categories ──

async function assertActivityTypeExists(activityTypeId) {
  if (!activityTypeId) throw new Error('Selecione o tipo de atividade da categoria.');
  const types = await getActivityTypes();
  if (!types.some(a => a.id === activityTypeId))
    throw new Error(`Tipo de atividade ${activityTypeId} não encontrado.`);
}

// Um tipo atende os setores de uma categoria quando cobre todos eles.
// Categoria "TODOS" só pode usar tipos marcados como "TODOS".
export function typeCoversSectors(type, sectorIds) {
  const ts = type?.sectorIds ?? [];
  if (!sectorIds?.length) return false;
  if (sectorIds.includes('ALL')) return ts.includes('ALL');
  return ts.includes('ALL') || sectorIds.every(s => ts.includes(s));
}

async function assertTypeCoversSectors(activityTypeId, sectorIds) {
  const type = (await getActivityTypes()).find(a => a.id === activityTypeId);
  if (!typeCoversSectors(type, sectorIds))
    throw new Error('O tipo de atividade escolhido não atende todos os setores da categoria.');
}

export async function createCategory({ name, activityTypeId, sectorIds }) {
  await assertActivityTypeExists(activityTypeId);
  const all  = await getCategories();
  const nm   = cleanName(name, 'a categoria');
  const secs = cleanSectorIds(sectorIds);
  await assertTypeCoversSectors(activityTypeId, secs);
  if (all.some(c => c.activityTypeId === activityTypeId && norm(c.name) === norm(nm)))
    throw new Error(`Já existe uma categoria "${nm}" neste tipo de atividade.`);

  const id = newId('c');
  const cat = { id, name: nm, activityTypeId, sectorIds: secs };
  await setDoc(doc(db, 'categories', id), cat);
  bust('categories');
  return cat;
}

export async function updateCategory(id, { name, activityTypeId, sectorIds }) {
  const all = await getCategories();
  const i   = all.findIndex(c => c.id === id);
  if (i < 0) throw new Error(`Categoria ${id} não encontrada.`);

  await assertActivityTypeExists(activityTypeId);
  const nm   = cleanName(name, 'a categoria');
  const secs = cleanSectorIds(sectorIds);
  await assertTypeCoversSectors(activityTypeId, secs);
  if (all.some(c => c.id !== id &&c.activityTypeId === activityTypeId && norm(c.name) === norm(nm)))
    throw new Error(`Já existe uma categoria "${nm}" neste tipo de atividade.`);

  const updated = { ...all[i], name: nm, activityTypeId, sectorIds: secs };
  await setDoc(doc(db, 'categories', id), updated);
  bust('categories');
  return updated;
}

export async function deleteCategory(id) {
  const [all, usage] = await Promise.all([getCategories(), getUsageCounts()]);
  if (!all.some(c => c.id === id)) throw new Error(`Categoria ${id} não encontrada.`);

  const used = usage.byCategory[id] ?? 0;
  if (used) throw new Error(`Não é possível excluir: ${used} tarefa(s) usam esta categoria.`);

  await deleteDoc(doc(db, 'categories', id));
  bust('categories');
}
