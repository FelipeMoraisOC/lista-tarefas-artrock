// ── O que a IA pode fazer com as tarefas ──────────────────
//
// Regras do app, sem tela: consultar, preparar (prévia) e gravar.
// Toda escrita tem dois passos: `prepararCriacao`/`prepararAlteracao` validam e
// devolvem a prévia com um código; `gravar(codigo)` grava exatamente aquela
// prévia. Não há exclusão, nem escrita em usuários, tipos ou categorias.
//
// O acesso é o do usuário logado: as regras do Firestore valem aqui também.

import {
  collection, doc, getDoc, getDocs, query, where, updateDoc, writeBatch,
} from 'firebase/firestore/lite';
import { generateId, localDayISO, responsibleOf } from '../../renderer/js/utils.js';
import { acharPorNome, dataValida, norm, somarDias } from './texto.js';

export const STATUS      = ['Para Fazer', 'Em Andamento', 'Concluído'];
export const PRIORIDADES = ['Alta', 'Média', 'Baixa'];

// Admin e Gestão — os mesmos IDs de store.js e firestore.rules
const SETORES_GESTAO  = ['s4', 's5'];
const CADASTROS_TTL   = 5 * 60_000;    // pessoas, tipos e categorias mudam pouco
const PREVIA_TTL      = 30 * 60_000;
const MAX_POR_VEZ     = 30;

const ehGestao = u => !!u?.sectorIds?.some(s => SETORES_GESTAO.includes(s));

/** Erro com mensagem para a pessoa (os demais são falhas inesperadas). */
export class ErroDeUso extends Error {}

/**
 * @param {{ db: object, uid: string, espelho?: object | null }} sessao
 *   `espelho`: notas no Obsidian (obsidian.js), se a pessoa escolheu uma pasta
 */
export function criarServico({ db, uid, espelho = null }) {
  let cadastros = null;                // { em, ... }
  const previas = new Map();           // código → { em, tipo, ... }

  const ler = async ref => (await getDocs(ref)).docs.map(d => ({ ...d.data(), id: d.id }));

  async function carregarCadastros() {
    if (cadastros && Date.now() - cadastros.em < CADASTROS_TTL) return cadastros;
    const [pessoas, setores, tipos, categorias] = await Promise.all(
      ['users', 'sectors', 'activityTypes', 'categories'].map(n => ler(collection(db, n))));
    const eu = pessoas.find(p => p.id === uid);
    if (!eu) throw new ErroDeUso('Este login não tem cadastro no ArtRock Tarefas. Peça ao setor Admin para criar.');
    cadastros = { em: Date.now(), eu, pessoas, setores, tipos, categorias };
    return cadastros;
  }

  // ── Pessoas ──

  function acharPessoa(c, nome, { externos = false } = {}) {
    if (['eu', 'mim', 'para mim'].includes(norm(nome))) return c.eu;
    const lista = externos ? c.pessoas : c.pessoas.filter(p => !p.external);
    const { item, erro } = acharPorNome(lista, nome, externos ? 'pessoas e solicitantes' : 'pessoas do sistema');
    if (erro) throw new ErroDeUso(erro);
    return item;
  }

  // ── Leitura das tarefas ──

  const tarefasOnde = (campo, valor) => ler(query(collection(db, 'tasks'), where(campo, '==', valor)));

  // Só as da pessoa, sem ler a coleção toda. Tarefas antigas não têm
  // `responsibleId`: valem para quem criou.
  async function tarefasDe(pessoaId) {
    const [dela, criadas] = await Promise.all([
      tarefasOnde('responsibleId', pessoaId), tarefasOnde('createdById', pessoaId),
    ]);
    return [...dela, ...criadas.filter(t => !('responsibleId' in t))];
  }

  async function tarefaPorId(id) {
    const snap = await getDoc(doc(db, 'tasks', String(id)));
    if (!snap.exists()) throw new ErroDeUso('Esta tarefa não existe mais.');
    return { ...snap.data(), id: snap.id };
  }

  const tarefaPai = async t => (t.parentId ? tarefaPorId(t.parentId).catch(e => {
    if (e instanceof ErroDeUso) return null;
    throw e;
  }) : null);

  function setorDa(c, t) {
    if (t.sectorId) return t.sectorId;
    for (const id of [responsibleOf(t), t.createdById]) {
      const s = c.pessoas.find(p => p.id === id)?.sectorIds?.find(x => x !== 'ALL');
      if (s) return s;
    }
    return null;
  }

  // Como no Backlog: tarefas de Admin e Gestão só para esses setores ou para
  // quem participa delas.
  function podeVer(c, t) {
    return ehGestao(c.eu) || [t.createdById, responsibleOf(t), t.requesterId].includes(uid)
      || !SETORES_GESTAO.includes(setorDa(c, t));
  }

  const minha = t => !!t && (t.createdById === uid || responsibleOf(t) === uid);
  const podeEditar = (c, t, pai) => ehGestao(c.eu) || minha(t) || minha(pai);

  function resumo(c, t) {
    const nome = (lista, id) => lista.find(x => x.id === id)?.name ?? null;
    return {
      id: t.id,
      nome: t.name,
      status: t.status,
      prioridade: t.priority ?? null,
      prazo: t.deadline ?? null,
      atrasada: t.status !== 'Concluído' && !!t.deadline && t.deadline < localDayISO(),
      responsavel: nome(c.pessoas, responsibleOf(t)),
      criada_por: nome(c.pessoas, t.createdById),
      solicitante: nome(c.pessoas, t.requesterId),
      setor: nome(c.setores, setorDa(c, t)),
      tipo: nome(c.tipos, t.activityTypeId),
      categoria: nome(c.categorias, t.categoryId),
      horas: t.hoursInvested ?? 0,
      ...(t.type === 'subtask' ? { subtarefa: true } : {}),
    };
  }

  // Tudo o que se mostra de uma tarefa, com nomes no lugar dos ids
  function ficha(c, t) {
    return {
      ...resumo(c, t),
      descricao: t.description ?? '',
      inicio: t.startDate ?? null,
      conclusao: t.endDate ?? null,
      percentual: t.completionPercent ?? 0,
      checklist: (t.checklist ?? []).map(i => ({ texto: i.text, feito: !!i.done })),
      comentarios: (t.comments ?? []).map(k => ({
        de: c.pessoas.find(p => p.id === k.userId)?.name ?? null, texto: k.text, em: k.createdAt,
      })),
    };
  }

  // ── Consultas ─────────────────────────────────────────────

  async function verCadastros() {
    const c = await carregarCadastros();
    const setores = ids => (ids?.includes('ALL') ? ['Todos'] : (ids ?? []).map(id => c.setores.find(s => s.id === id)?.name ?? id));
    return {
      hoje: localDayISO(),
      eu: { nome: c.eu.name, setores: setores(c.eu.sectorIds) },
      pessoas: c.pessoas.filter(p => !p.external).map(p => ({ nome: p.name, cargo: p.role, setores: setores(p.sectorIds) })),
      solicitantes_externos: c.pessoas.filter(p => p.external).map(p => p.name),
      tipos: c.tipos.map(t => ({
        nome: t.name,
        setores: setores(t.sectorIds),
        categorias: c.categorias.filter(k => k.activityTypeId === t.id).map(k => k.name),
      })),
      status: STATUS,
      prioridades: PRIORIDADES,
    };
  }

  function faixaDePrazo({ prazo, prazo_de, prazo_ate }) {
    const hoje = localDayISO();
    for (const d of [prazo_de, prazo_ate]) {
      if (d && !dataValida(d)) throw new ErroDeUso(`Data inválida: "${d}". Use AAAA-MM-DD.`);
    }
    if (prazo === 'hoje')            return [hoje, hoje];
    if (prazo === 'amanha')          return [somarDias(hoje, 1), somarDias(hoje, 1)];
    if (prazo === 'atrasadas')       return [null, somarDias(hoje, -1)];
    if (prazo === 'proximos_7_dias') return [hoje, somarDias(hoje, 7)];
    return [prazo_de ?? null, prazo_ate ?? null];
  }

  async function buscar(filtros = {}) {
    const { responsavel = 'eu', passada_por, status, texto, setor, prioridade, limite = 50 } = filtros;
    const c = await carregarCadastros();
    const [de, ate] = faixaDePrazo(filtros);

    const quem = norm(responsavel);
    let tarefas;
    if (quem === 'todos')        tarefas = await ler(collection(db, 'tasks'));
    else if (quem === 'ninguem') tarefas = await tarefasOnde('responsibleId', null);
    else                         tarefas = await tarefasDe(acharPessoa(c, responsavel).id);

    const autor = passada_por ? acharPessoa(c, passada_por, { externos: true }).id : null;
    let setorId = null;
    if (setor) {
      const r = acharPorNome(c.setores.filter(s => s.id !== 'ALL'), setor, 'setores');
      if (r.erro) throw new ErroDeUso(r.erro);
      setorId = r.item.id;
    }
    // Sem pedir status: só o que ainda não terminou
    const querStatus = status?.length ? status : ['Para Fazer', 'Em Andamento'];
    const termo = norm(texto);

    const achadas = tarefas
      .filter(t => podeVer(c, t))
      .filter(t => querStatus.includes(t.status))
      .filter(t => !autor || t.createdById === autor || t.requesterId === autor)
      .filter(t => !setorId || setorDa(c, t) === setorId)
      .filter(t => !prioridade || t.priority === prioridade)
      .filter(t => !(de || ate) || (t.deadline && (!de || t.deadline >= de) && (!ate || t.deadline <= ate)))
      .filter(t => !termo || termo.split(' ').every(p => norm(`${t.name} ${t.description ?? ''}`).includes(p)))
      .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));

    return {
      hoje: localDayISO(),
      total: achadas.length,
      ...(achadas.length > limite ? { aviso: `Mostrando ${limite} de ${achadas.length}. Refine a busca para ver as demais.` } : {}),
      tarefas: achadas.slice(0, limite).map(t => resumo(c, t)),
    };
  }

  async function ver(id) {
    const c = await carregarCadastros();
    const t = await tarefaPorId(id);
    if (!podeVer(c, t)) throw new ErroDeUso('O seu usuário não tem acesso a esta tarefa.');
    const subs = t.type === 'task' ? await tarefasOnde('parentId', t.id) : [];
    return {
      ...ficha(c, t),
      subtarefas: subs.map(s => resumo(c, s)),
      posso_alterar: podeEditar(c, t, await tarefaPai(t)),
    };
  }

  // ── Prévias ───────────────────────────────────────────────

  function guardarPrevia(previa) {
    const agora = Date.now();
    for (const [k, p] of previas) if (agora - p.em > PREVIA_TTL) previas.delete(k);
    const codigo = generateId('previa');
    previas.set(codigo, { ...previa, em: agora });
    return codigo;
  }

  // Tipos que a pessoa pode receber: os dela, os meus e os de "TODOS". Os de
  // Admin e Gestão só para quem é do setor.
  function tiposPara(c, pessoa) {
    const setores = new Set([
      ...(c.eu.sectorIds ?? []),
      ...(pessoa.sectorIds ?? []).filter(s => pessoa.id === uid || !SETORES_GESTAO.includes(s)),
    ]);
    const serve = x => x.sectorIds?.includes('ALL') || x.sectorIds?.some(s => setores.has(s));
    return { tipos: c.tipos.filter(serve), categorias: c.categorias.filter(serve) };
  }

  function montarTarefa(c, d) {
    const pendencias = [];
    const tentar = fn => {
      try { return fn(); } catch (e) {
        if (!(e instanceof ErroDeUso)) throw e;
        pendencias.push(e.message);
        return null;
      }
    };

    const nome = String(d.nome ?? '').trim();
    if (!nome) pendencias.push('Falta o nome da tarefa.');

    if (!d.prazo) pendencias.push('Falta o prazo (obrigatório no app). Pergunte à pessoa; não invente uma data.');
    else if (!dataValida(d.prazo)) pendencias.push(`Prazo inválido: "${d.prazo}". Use AAAA-MM-DD.`);

    const responsavel = tentar(() => acharPessoa(c, d.responsavel || 'eu'));
    const solicitante = d.solicitante ? tentar(() => acharPessoa(c, d.solicitante, { externos: true })) : null;

    const opcoes = tiposPara(c, responsavel ?? c.eu);
    const tipo = acharPorNome(opcoes.tipos, d.tipo, 'tipos de atividade');
    if (tipo.erro) pendencias.push(tipo.erro);
    let categoria = {};
    if (tipo.item) {
      categoria = acharPorNome(opcoes.categorias.filter(k => k.activityTypeId === tipo.item.id), d.categoria,
        `categorias de ${tipo.item.name}`);
      if (categoria.erro) pendencias.push(categoria.erro);
    }

    const tarefa = {
      type: 'task',
      parentId: null,
      status: 'Para Fazer',
      name: nome,
      description: d.descricao ?? '',
      activityTypeId: tipo.item?.id ?? null,
      categoryId: categoria.item?.id ?? null,
      requesterId: solicitante?.id ?? null,
      responsibleId: responsavel?.id ?? null,
      deadline: d.prazo ?? null,
      priority: d.prioridade ?? 'Média',
      startDate: null,
      endDate: null,
      completionPercent: 0,
      hoursInvested: null,
      checklist: (d.checklist ?? []).map(text => ({ id: generateId('chk'), text, done: false })),
      comments: [],
      createdById: uid,
    };
    return { tarefa, pendencias };
  }

  async function prepararCriacao(lista) {
    if (!lista?.length) throw new ErroDeUso('Nenhuma tarefa para criar.');
    if (lista.length > MAX_POR_VEZ) throw new ErroDeUso(`Crie no máximo ${MAX_POR_VEZ} tarefas por vez.`);
    const c = await carregarCadastros();
    const montadas = lista.map(d => montarTarefa(c, d));

    const previa = montadas.map(({ tarefa, pendencias }) => {
      const { id, status, criada_por, horas, atrasada, ...campos } = resumo(c, tarefa);
      return {
        ...campos,
        descricao: tarefa.description,
        checklist: tarefa.checklist.map(i => i.text),
        ...(atrasada ? { aviso: 'O prazo já passou.' } : {}),
        ...(pendencias.length ? { pendencias } : {}),
      };
    });

    if (montadas.some(m => m.pendencias.length)) {
      return { pronto: false, previa, proximo_passo: 'Resolva as pendências com a pessoa e prepare de novo. Nada foi gravado.' };
    }
    return {
      pronto: true,
      codigo: guardarPrevia({ tipo: 'criar', tarefas: montadas.map(m => m.tarefa) }),
      previa,
      proximo_passo: 'Mostre a prévia. Só chame gravar com este código depois do ok da pessoa.',
    };
  }

  async function prepararAlteracao(pedido) {
    const { id, status, prazo, prioridade, responsavel, horas, inicio, conclusao, comentario } = pedido;
    const c = await carregarCadastros();
    const t = await tarefaPorId(id);
    const pai = await tarefaPai(t);
    if (!podeEditar(c, t, pai)) {
      throw new ErroDeUso('O seu usuário não pode alterar esta tarefa: só quem criou, o responsável ou Admin/Gestão.');
    }

    for (const [rotulo, d] of [['Prazo', prazo], ['Início', inicio], ['Conclusão', conclusao]]) {
      if (d !== undefined && !dataValida(d)) throw new ErroDeUso(`${rotulo}: data inválida "${d}". Use AAAA-MM-DD.`);
    }
    const concluindo = status === 'Concluído';
    if (!concluindo && (horas !== undefined || conclusao !== undefined)) {
      throw new ErroDeUso('Horas e data de conclusão só podem ser informadas ao concluir a tarefa. Para as demais, use o timer do app.');
    }

    const campos = {};
    const mudancas = [];
    const mudar = (campo, valor, texto) => {
      if ((t[campo] ?? null) === (valor ?? null)) return;
      campos[campo] = valor;
      if (texto) mudancas.push(texto);
    };
    const nomeDe = pid => c.pessoas.find(p => p.id === pid)?.name ?? 'Sem responsável';

    if (status) mudar('status', status, `status de ${t.status} para ${status}`);
    if (prazo) mudar('deadline', prazo, `prazo de ${t.deadline ?? 'sem prazo'} para ${prazo}`);
    if (prioridade) mudar('priority', prioridade, `prioridade de ${t.priority ?? 'sem prioridade'} para ${prioridade}`);
    if (responsavel) {
      const novo = acharPessoa(c, responsavel);
      if (novo.id !== responsibleOf(t)) {
        campos.responsibleId = novo.id;
        mudancas.push(`responsável de ${nomeDe(responsibleOf(t))} para ${novo.name}`);
      }
    }
    if (inicio) mudar('startDate', inicio, `início para ${inicio}`);

    const avisos = [];
    if (concluindo) {
      const hoje = localDayISO();
      const total = horas ?? t.hoursInvested;
      if (horas !== undefined && !(horas > 0)) throw new ErroDeUso('As horas precisam ser maiores que zero.');
      if (t.type === 'task' && !(total > 0)) {
        throw new ErroDeUso('Para concluir, o app exige as horas investidas. Pergunte quantas horas a tarefa levou.');
      }
      if (horas !== undefined) {
        if (pai?.hoursInvested && horas > pai.hoursInvested) {
          throw new ErroDeUso(`Horas da sub-tarefa não podem exceder as da tarefa pai (${pai.hoursInvested}h).`);
        }
        mudar('hoursInvested', horas, `horas de ${t.hoursInvested ?? 0} para ${horas}`);
      } else if (t.status === 'Em Andamento') {
        avisos.push(`Será concluída com as ${t.hoursInvested ?? 0}h já gravadas. O tempo que o timer ainda não gravou entra quando o app estiver aberto.`);
      }
      const comeco = campos.startDate ?? t.startDate ?? conclusao ?? hoje;
      const fim    = conclusao ?? t.endDate ?? hoje;
      if (comeco > fim) throw new ErroDeUso(`A conclusão (${fim}) não pode ser antes do início (${comeco}).`);
      mudar('startDate', comeco);
      mudar('endDate', fim);
      mudar('completionPercent', 100);
    } else if (status && t.status === 'Concluído') {
      mudar('endDate', null);             // deixou de estar concluída
    }

    const texto = String(comentario ?? '').trim();
    if (!Object.keys(campos).length && !texto) throw new ErroDeUso('Nada mudaria: a tarefa já está assim.');

    return {
      pronto: true,
      codigo: guardarPrevia({ tipo: 'alterar', id: t.id, nome: t.name, versao: t.updatedAt ?? null, campos, mudancas, comentario: texto }),
      tarefa: resumo(c, t),
      mudancas,
      ...(texto ? { comentario: texto } : {}),
      ...(avisos.length ? { avisos } : {}),
      proximo_passo: 'Mostre o que vai mudar. Só chame gravar com este código depois do ok da pessoa.',
    };
  }

  // ── Espelho no Obsidian ───────────────────────────────────

  const paraNota = (c, t, pai) => ({ ...ficha(c, t), mudou_em: t.updatedAt ?? null, tarefa_principal: pai?.name ?? null });

  // O app já foi gravado: uma falha no espelho vira aviso, nunca erro da gravação
  async function refletir(fichas, acao) {
    if (!espelho) return {};
    try {
      return { obsidian: await espelho.refletir(fichas, acao) };
    } catch (err) {
      console.error('[artrock-tarefas] Obsidian', err);
      return { obsidian: { erro: `A tarefa foi gravada no app, mas o Obsidian não foi atualizado: ${err.message}. Depois de resolver, use espelhar_obsidian.` } };
    }
  }

  // Traz as tarefas que já existem: abertas e concluídas há pouco tempo
  async function espelharTudo({ concluidas_dias = 90 } = {}) {
    if (!espelho) throw new ErroDeUso('Escolha a pasta do Obsidian nas configurações da extensão, no Claude.');
    const c = await carregarCadastros();
    const todas = await ler(collection(db, 'tasks'));
    const porId = new Map(todas.map(t => [t.id, t]));
    const corte = somarDias(localDayISO(), -concluidas_dias);
    const escolhidas = todas
      .filter(t => podeVer(c, t))
      .filter(t => t.status !== 'Concluído' || (t.endDate ?? t.updatedAt ?? '').slice(0, 10) >= corte);
    try {
      return await espelho.sincronizar(escolhidas.map(t => paraNota(c, t, porId.get(t.parentId))), new Set(porId.keys()));
    } catch (err) {
      console.error('[artrock-tarefas] Obsidian', err);
      throw new ErroDeUso(`Não consegui atualizar o Obsidian: ${err.message}.`);
    }
  }

  // ── Gravar ────────────────────────────────────────────────

  const registro = (text, agora) => ({ id: generateId('cmt'), userId: uid, text, createdAt: agora, isSystem: true });

  async function gravarCriacao({ tarefas }) {
    const agora = new Date().toISOString();
    const lote = writeBatch(db);          // todas ou nenhuma
    const criadas = tarefas.map(t => ({
      ...t,
      id: generateId('task'),
      comments: [registro('criou a tarefa pela IA', agora)],
      createdAt: agora,
      updatedAt: agora,
      statusChangedAt: agora,
    }));
    criadas.forEach(t => lote.set(doc(db, 'tasks', t.id), t));
    await lote.commit();
    const c = await carregarCadastros();
    return {
      gravado: true,
      tarefas: criadas.map(t => resumo(c, t)),
      ...await refletir(criadas.map(t => paraNota(c, t)), 'criada'),
    };
  }

  async function gravarAlteracao({ id, nome, versao, campos, mudancas, comentario }) {
    const atual = await tarefaPorId(id);
    if ((atual.updatedAt ?? null) !== versao) {
      throw new ErroDeUso(`"${nome}" mudou depois da prévia. Prepare a alteração de novo.`);
    }
    const agora = new Date().toISOString();
    const comments = [...(atual.comments ?? [])];
    if (mudancas.length) comments.push(registro(`alterou pela IA: ${mudancas.join('; ')}`, agora));
    if (comentario) comments.push({ id: generateId('cmt'), userId: uid, text: comentario, createdAt: agora });

    const final = { ...campos, comments, updatedAt: agora, ...('status' in campos ? { statusChangedAt: agora } : {}) };
    await updateDoc(doc(db, 'tasks', id), final);
    const c = await carregarCadastros();
    const nova = { ...atual, ...final };
    const acao = [...mudancas, ...(comentario ? [`comentário: ${comentario}`] : [])].join('; ');
    return {
      gravado: true,
      tarefa: resumo(c, nova),
      ...await refletir([paraNota(c, nova, espelho ? await tarefaPai(nova).catch(() => null) : null)], acao),
    };
  }

  async function gravar(codigo) {
    const previa = previas.get(codigo);
    if (!previa || Date.now() - previa.em > PREVIA_TTL) {
      throw new ErroDeUso('Este código não vale mais (já foi usado ou passou de 30 minutos). Prepare de novo.');
    }
    previas.delete(codigo);               // um código grava uma vez só
    return previa.tipo === 'criar' ? gravarCriacao(previa) : gravarAlteracao(previa);
  }

  return { verCadastros, buscar, ver, prepararCriacao, prepararAlteracao, gravar, espelharTudo };
}
