// @vitest-environment node
// Conector de IA: consultas, prévias e gravação, com as regras do app.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { __all, __doc, __failNext, __remoteWrite, stats } from 'firebase/firestore';
import { criarServico } from '../../conector-ia/src/tarefas.js';
import { seedWorld, makeTask, makeLegacyTask, makeSubtask, USERS } from '../helpers/world.js';

const { dev, dev2, sales, admin, manager } = USERS;
const EXT = { id: 'ext-1', name: 'Kaká Fornecedor', initials: 'KF', external: true };
const HOJE = '2026-12-28';

const servico = (user = dev) => criarServico({ db: {}, uid: user.id });
const nomes = r => r.tarefas.map(t => t.nome);
const escritas = () => stats.writes.length;

function mundo(tasks = []) {
  seedWorld({ tasks, users: [...Object.values(USERS), EXT] });
}

const nova = (extra = {}) => ({ nome: 'Avaliar postagens', tipo: 'Reunião', categoria: 'Alinhamento', prazo: HOJE, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${HOJE}T15:00:00Z`), toFake: ['Date'] });
});

describe('Conector — consultas', () => {
  it('"o que tenho para hoje?": só as minhas, com prazo hoje e não concluídas', async () => {
    mundo([
      makeTask({ name: 'Hoje', deadline: HOJE }),
      makeTask({ name: 'Amanhã', deadline: '2026-12-29' }),
      makeTask({ name: 'Hoje já feita', deadline: HOJE, status: 'Concluído' }),
      makeTask({ name: 'Hoje do Bruno', deadline: HOJE, responsibleId: dev2.id }),
      makeLegacyTask({ name: 'Antiga sem responsável gravado', deadline: HOJE }),
    ]);
    const r = await servico().buscar({ prazo: 'hoje' });
    expect(nomes(r).sort()).toEqual(['Antiga sem responsável gravado', 'Hoje']);
    expect(r.hoje).toBe(HOJE);
  });

  it('"o que o Bruno me passou e falta concluir?": criadas ou solicitadas por ele', async () => {
    mundo([
      makeTask({ name: 'Criada por ele', createdById: dev2.id }),
      makeTask({ name: 'Pedida por ele', requesterId: dev2.id }),
      makeTask({ name: 'Concluída', createdById: dev2.id, status: 'Concluído' }),
      makeTask({ name: 'Minha mesmo' }),
    ]);
    expect(nomes(await servico().buscar({ passada_por: 'bruno' })).sort()).toEqual(['Criada por ele', 'Pedida por ele']);
  });

  it('atrasadas, próximos 7 dias, intervalo, prioridade e texto sem acento', async () => {
    mundo([
      makeTask({ name: 'Relatório', deadline: '2026-12-20', priority: 'Alta' }),
      makeTask({ name: 'Ligação', deadline: '2027-01-04', description: 'Falar do relatório' }),
      makeTask({ name: 'Longe', deadline: '2027-02-01' }),
    ]);
    const s = servico();
    expect(nomes(await s.buscar({ prazo: 'atrasadas' }))).toEqual(['Relatório']);
    expect(nomes(await s.buscar({ prazo: 'proximos_7_dias' }))).toEqual(['Ligação']);
    expect(nomes(await s.buscar({ prazo_de: '2027-02-01', prazo_ate: '2027-02-28' }))).toEqual(['Longe']);
    expect(nomes(await s.buscar({ prioridade: 'Alta' }))).toEqual(['Relatório']);
    expect(nomes(await s.buscar({ texto: 'relatorio' }))).toEqual(['Relatório', 'Ligação']);
    await expect(s.buscar({ prazo_de: '31/12/2026' })).rejects.toThrow('Data inválida');
  });

  it('buscar as minhas não lê a coleção inteira de tarefas', async () => {
    mundo([makeTask()]);
    await servico().buscar();
    expect(stats.getDocs).not.toContain('tasks');
  });

  it('tarefas de Gestão ficam ocultas para quem não participa, como no Backlog', async () => {
    const secreta = makeTask({ name: 'Orçamento', createdById: manager.id, responsibleId: manager.id });
    mundo([secreta, makeTask({ name: 'Pública', responsibleId: sales.id, createdById: sales.id })]);
    expect(nomes(await servico().buscar({ responsavel: 'todos' }))).toEqual(['Pública']);
    await expect(servico().ver(secreta.id)).rejects.toThrow('não tem acesso');
    expect(nomes(await servico(admin).buscar({ responsavel: 'todos' })).sort()).toEqual(['Orçamento', 'Pública']);
  });

  it('nome que serve para duas pessoas ou para ninguém: devolve as opções', async () => {
    seedWorld({ users: [...Object.values(USERS), { ...dev2, id: 'u-x', name: 'Bruno Vendas' }] });
    await expect(servico().buscar({ responsavel: 'Bruno' })).rejects.toThrow('Bruno TI, Bruno Vendas');
    await expect(servico().buscar({ responsavel: 'Zé' })).rejects.toThrow('Não encontrei "Zé"');
  });

  it('avisa quando mostra só uma parte', async () => {
    mundo([makeTask(), makeTask(), makeTask()]);
    const r = await servico().buscar({ limite: 2 });
    expect(r).toMatchObject({ total: 3, aviso: expect.stringContaining('2 de 3') });
    expect(r.tarefas).toHaveLength(2);
  });

  it('login sem cadastro no app: mensagem clara', async () => {
    mundo();
    await expect(criarServico({ db: {}, uid: 'fantasma' }).buscar()).rejects.toThrow('não tem cadastro');
  });
});

describe('Conector — criar tarefas', () => {
  it('preparar não grava; gravar cria todas, com os campos do app e o registro no histórico', async () => {
    mundo();
    const s = servico();
    const p = await s.prepararCriacao([
      nova(),
      nova({ nome: 'Cancelar Teams', prioridade: 'Baixa', solicitante: 'kaka', checklist: ['Kaká', 'João'] }),
    ]);
    expect(p.pronto).toBe(true);
    expect(p.previa[1]).toMatchObject({ nome: 'Cancelar Teams', prioridade: 'Baixa', responsavel: dev.name, solicitante: EXT.name });
    expect(escritas()).toBe(0);

    await s.gravar(p.codigo);
    const [a, b] = __all('tasks');
    expect(a).toMatchObject({
      type: 'task', parentId: null, status: 'Para Fazer', name: 'Avaliar postagens', activityTypeId: 'at-reuniao',
      categoryId: 'c-alinhamento', deadline: HOJE, priority: 'Média', createdById: dev.id, responsibleId: dev.id,
      completionPercent: 0, hoursInvested: null, startDate: null, endDate: null,
    });
    expect(a.comments).toEqual([expect.objectContaining({ isSystem: true, userId: dev.id, text: 'criou a tarefa pela IA' })]);
    expect(b).toMatchObject({ requesterId: EXT.id, checklist: [{ text: 'Kaká', done: false }, { text: 'João', done: false }] });
  });

  it('sem prazo ou com categoria errada: diz o que falta e não dá código', async () => {
    mundo();
    const p = await servico().prepararCriacao([nova({ prazo: undefined }), nova({ categoria: 'OKRs' }), nova({ prazo: '2026-02-31' })]);
    expect(p.pronto).toBe(false);
    expect(p.codigo).toBeUndefined();
    expect(p.previa[0].pendencias[0]).toContain('Falta o prazo');
    expect(p.previa[1].pendencias[0]).toContain('Alinhamento');
    expect(p.previa[2].pendencias[0]).toContain('Prazo inválido');
  });

  it('para outra pessoa: aceita os tipos do setor dela, nunca os de Gestão', async () => {
    mundo();
    const s = servico();
    const ok = await s.prepararCriacao([nova({ responsavel: 'Carla', tipo: 'Prospecção', categoria: 'Visita a cliente' })]);
    expect(ok.pronto).toBe(true);
    const nao = await s.prepararCriacao([nova({ responsavel: 'Eva', tipo: 'Planejamento', categoria: 'OKRs' })]);
    expect(nao.previa[0].pendencias[0]).toContain('Não encontrei "Planejamento"');
    const externo = await s.prepararCriacao([nova({ responsavel: 'Kaká' })]);
    expect(externo.pronto).toBe(false);
  });

  it('o código vale uma vez só e vence em 30 minutos', async () => {
    mundo();
    const s = servico();
    const { codigo } = await s.prepararCriacao([nova()]);
    await s.gravar(codigo);
    await expect(s.gravar(codigo)).rejects.toThrow('não vale mais');
    expect(__all('tasks')).toHaveLength(1);

    const velho = await s.prepararCriacao([nova()]);
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await expect(s.gravar(velho.codigo)).rejects.toThrow('não vale mais');
    await expect(s.gravar('inventado')).rejects.toThrow('não vale mais');
  });

  it('falha ao gravar várias: nenhuma é criada', async () => {
    mundo();
    const s = servico();
    const { codigo } = await s.prepararCriacao([nova(), nova()]);
    __failNext('batch', 'unavailable');
    await expect(s.gravar(codigo)).rejects.toMatchObject({ code: 'unavailable' });
    expect(__all('tasks')).toHaveLength(0);
  });
});

describe('Conector — alterar tarefas', () => {
  const T = (extra = {}) => makeTask({ id: 't', name: 'Postagens', ...extra });

  it('começar uma tarefa: muda o status, registra no histórico e atualiza a ordem do Kanban', async () => {
    mundo([T({ comments: [{ id: 'c1', userId: dev.id, text: 'oi', createdAt: '2026-09-01T10:00:00.000Z' }] })]);
    const s = servico();
    const p = await s.prepararAlteracao({ id: 't', status: 'Em Andamento' });
    expect(p.mudancas).toEqual(['status de Para Fazer para Em Andamento']);
    expect(__doc('tasks', 't').status).toBe('Para Fazer');
    await s.gravar(p.codigo);
    const t = __doc('tasks', 't');
    expect(t).toMatchObject({ status: 'Em Andamento', statusChangedAt: new Date().toISOString() });
    expect(t.comments.map(c => c.text)).toEqual(['oi', 'alterou pela IA: status de Para Fazer para Em Andamento']);
  });

  it('concluir exige horas; com horas, preenche datas e 100%', async () => {
    mundo([T()]);
    const s = servico();
    await expect(s.prepararAlteracao({ id: 't', status: 'Concluído' })).rejects.toThrow('horas investidas');
    await s.gravar((await s.prepararAlteracao({ id: 't', status: 'Concluído', horas: 1.5 })).codigo);
    expect(__doc('tasks', 't')).toMatchObject({
      status: 'Concluído', hoursInvested: 1.5, startDate: HOJE, endDate: HOJE, completionPercent: 100,
    });
  });

  it('concluir com as horas do timer não mexe nelas; reabrir limpa a data de conclusão', async () => {
    mundo([T({ status: 'Em Andamento', hoursInvested: 2, startDate: '2026-12-20' })]);
    const s = servico();
    const p = await s.prepararAlteracao({ id: 't', status: 'Concluído' });
    expect(p.avisos[0]).toContain('2h');
    await s.gravar(p.codigo);
    expect(stats.writes.at(-1).data).not.toHaveProperty('hoursInvested');
    await s.gravar((await s.prepararAlteracao({ id: 't', status: 'Para Fazer' })).codigo);
    expect(__doc('tasks', 't')).toMatchObject({ status: 'Para Fazer', endDate: null, startDate: '2026-12-20' });
  });

  it('horas fora da conclusão, datas trocadas e horas acima da tarefa pai são recusadas', async () => {
    const pai = T({ hoursInvested: 2 });
    mundo([pai, makeSubtask(pai, { id: 'sub' })]);
    const s = servico();
    await expect(s.prepararAlteracao({ id: 't', horas: 3 })).rejects.toThrow('só podem ser informadas ao concluir');
    await expect(s.prepararAlteracao({ id: 't', status: 'Concluído', inicio: '2026-12-29' })).rejects.toThrow('antes do início');
    await expect(s.prepararAlteracao({ id: 'sub', status: 'Concluído', horas: 3 })).rejects.toThrow('tarefa pai');
    await expect(s.prepararAlteracao({ id: 't', status: 'Concluído', horas: -1 })).rejects.toThrow('maiores que zero');
  });

  it('prazo, prioridade, responsável e comentário de uma vez', async () => {
    mundo([T()]);
    const s = servico();
    const p = await s.prepararAlteracao({ id: 't', prazo: '2026-12-30', prioridade: 'Alta', responsavel: 'Bruno', comentario: 'Falei com o Lucas' });
    expect(p.mudancas).toHaveLength(3);
    await s.gravar(p.codigo);
    const t = __doc('tasks', 't');
    expect(t).toMatchObject({ deadline: '2026-12-30', priority: 'Alta', responsibleId: dev2.id });
    expect(t).not.toHaveProperty('statusChangedAt');
    expect(t.comments.at(-1)).toMatchObject({ text: 'Falei com o Lucas', userId: dev.id });
    expect(t.comments.at(-1).isSystem).toBeUndefined();
  });

  it('só quem pode editar no app altera por aqui (sub-tarefa: também quem cuida da principal)', async () => {
    const alheia = T({ createdById: sales.id, responsibleId: sales.id });
    const pai = makeTask({ id: 'pai' });
    mundo([alheia, pai, makeSubtask(pai, { id: 'sub', createdById: sales.id, responsibleId: sales.id })]);
    await expect(servico().prepararAlteracao({ id: 't', status: 'Em Andamento' })).rejects.toThrow('não pode alterar');
    expect((await servico(manager).prepararAlteracao({ id: 't', status: 'Em Andamento' })).pronto).toBe(true);
    expect((await servico().prepararAlteracao({ id: 'sub', status: 'Em Andamento' })).pronto).toBe(true);
  });

  it('a tarefa mudou depois da prévia: não sobrescreve', async () => {
    mundo([T()]);
    const s = servico();
    const { codigo } = await s.prepararAlteracao({ id: 't', prioridade: 'Alta' });
    __remoteWrite('tasks', 't', { priority: 'Baixa', updatedAt: '2026-12-28T15:00:01.000Z' });
    await expect(s.gravar(codigo)).rejects.toThrow('mudou depois da prévia');
    expect(__doc('tasks', 't').priority).toBe('Baixa');
  });

  it('nada a mudar ou tarefa apagada: mensagem clara', async () => {
    mundo([T()]);
    await expect(servico().prepararAlteracao({ id: 't', status: 'Para Fazer' })).rejects.toThrow('Nada mudaria');
    await expect(servico().prepararAlteracao({ id: 'nao-existe', status: 'Para Fazer' })).rejects.toThrow('não existe mais');
  });
});
