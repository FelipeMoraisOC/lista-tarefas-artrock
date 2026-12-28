// @vitest-environment node
// Conector de IA: espelho das tarefas no Obsidian (numa pasta temporária).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync, renameSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { __all, __doc, __remoteWrite, stats } from 'firebase/firestore';
import { criarServico } from '../../conector-ia/src/tarefas.js';
import { criarEspelho, montarNota, nomeDeArquivo } from '../../conector-ia/src/obsidian.js';
import { seedWorld, makeTask, makeSubtask, USERS } from '../helpers/world.js';

const { dev, dev2, manager } = USERS;
let cofre;

const em = (...p) => join(cofre, 'ArtRock Tarefas', ...p);
const ler = (...p) => readFileSync(em(...p), 'utf8');
const notas = () => readdirSync(em('Tarefas')).sort();
const servico = (user = dev) => criarServico({ db: {}, uid: user.id, espelho: criarEspelho(cofre) });
const alterar = async (s, pedido) => s.gravar((await s.prepararAlteracao(pedido)).codigo);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00Z'), toFake: ['Date'] });
  cofre = mkdtempSync(join(tmpdir(), 'cofre-'));
});
afterEach(() => rmSync(cofre, { recursive: true, force: true }));

describe('Obsidian — o que o Claude grava aparece sozinho', () => {
  it('criar tarefas: nota com propriedades, páginas ligadas e diário', async () => {
    seedWorld();
    const s = servico();
    const { codigo } = await s.prepararCriacao([
      { nome: 'Avaliar: postagens?', tipo: 'Reunião', categoria: 'Alinhamento', prazo: '2026-12-30', responsavel: 'Bruno', descricao: 'Falar com o Lucas', checklist: ['Reels'] },
    ]);
    expect(existsSync(em())).toBe(false);                       // a prévia não escreve nada
    expect((await s.gravar(codigo)).obsidian).toEqual({ atualizadas: 1 });

    const nota = ler('Tarefas', 'Avaliar postagens.md');
    expect(nota).toContain(`tarefa_id: "${__all('tasks')[0].id}"`);
    expect(nota).toContain('status: "Para Fazer"');
    expect(nota).toContain('prazo: 2026-12-30\n');
    expect(nota).toContain('responsavel: "[[Bruno TI]]"');
    expect(nota).toContain('categoria: "[[Categoria Alinhamento]]"');
    expect(nota).toContain('Falar com o Lucas');
    expect(nota).toContain('- [ ] Reels');
    ['Pessoas/Bruno TI.md', 'Pessoas/Ana Dev.md', 'Setores/Setor T.I.md', 'Tipos/Tipo Reunião.md',
      'Categorias/Categoria Alinhamento.md', 'Painéis/Prazos.base', 'Projetos/Modelo de projeto.md', 'Início.md']
      .forEach(p => expect(existsSync(em(p)), p).toBe(true));
    expect(ler('Diário', 'Diário 2026-12-28.md')).toMatch(/- \d\d:\d\d · \[\[Avaliar postagens\]\] \(Bruno TI\): criada/);
  });

  it('alterar: atualiza a mesma nota, mesmo renomeada e movida, e mantém o que a pessoa escreveu', async () => {
    seedWorld({ tasks: [makeTask({ id: 't', name: 'Postagens' })] });
    const s = servico();
    await alterar(s, { id: 't', prioridade: 'Alta' });

    mkdirSync(em('Tarefas', 'Campanha'));
    const novo = em('Tarefas', 'Campanha', 'Meu nome.md');
    renameSync(em('Tarefas', 'Postagens.md'), novo);
    writeFileSync(novo, readFileSync(novo, 'utf8')
      .replace('---\n\n', 'projeto: "[[Verão]]"\ntags:\n  - campanha\n---\n\n') + 'Minha anotação');

    await alterar(s, { id: 't', status: 'Em Andamento', comentario: 'Comecei' });
    const nota = readFileSync(novo, 'utf8');
    expect(nota).toContain('status: "Em Andamento"');
    expect(nota.match(/^status:/gm)).toHaveLength(1);
    expect(nota).toContain('projeto: "[[Verão]]"\ntags:\n  - campanha\n');
    expect(nota).toContain('**Ana Dev**: Comecei');
    expect(nota.trimEnd().endsWith('Minha anotação')).toBe(true);
    expect(notas()).toEqual(['Campanha']);
    expect(ler('Diário', 'Diário 2026-12-28.md')).toContain('[[Meu nome]] (Ana Dev): status de Para Fazer para Em Andamento; comentário: Comecei');
  });

  it('página e painel que a pessoa mudou não são refeitos', async () => {
    seedWorld({ tasks: [makeTask({ id: 't' })] });
    const s = servico();
    await alterar(s, { id: 't', prioridade: 'Alta' });
    writeFileSync(em('Pessoas', 'Ana Dev.md'), 'minha página');
    writeFileSync(em('Painéis', 'Prazos.base'), 'meu painel');
    await alterar(s, { id: 't', prioridade: 'Baixa' });
    expect(ler('Pessoas', 'Ana Dev.md')).toBe('minha página');
    expect(ler('Painéis', 'Prazos.base')).toBe('meu painel');
  });

  it('pasta sumiu: a tarefa é gravada no app e o aviso explica', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    seedWorld({ tasks: [makeTask({ id: 't' })] });
    const s = servico();
    rmSync(cofre, { recursive: true });
    const r = await alterar(s, { id: 't', prioridade: 'Alta' });
    expect(r).toMatchObject({ gravado: true, obsidian: { erro: expect.stringContaining('não foi encontrada') } });
    expect(__doc('tasks', 't').priority).toBe('Alta');
  });

  it('sem pasta configurada, nada muda no conector', async () => {
    seedWorld({ tasks: [makeTask({ id: 't' })] });
    const s = criarServico({ db: {}, uid: dev.id });
    expect(await alterar(s, { id: 't', prioridade: 'Alta' })).not.toHaveProperty('obsidian');
    await expect(s.espelharTudo()).rejects.toThrow('Escolha a pasta do Obsidian');
  });
});

describe('Obsidian — trazer o que já existe, quando pedido', () => {
  it('traz abertas e concluídas recentes, só o que o usuário pode ver, sem escrever no app', async () => {
    const pai = makeTask({ id: 'pai', name: 'Site' });
    seedWorld({ tasks: [
      pai, makeSubtask(pai, { name: 'Banner', responsibleId: dev2.id }),
      makeTask({ name: 'Feita agora', status: 'Concluído', endDate: '2026-12-01' }),
      makeTask({ name: 'Feita há muito', status: 'Concluído', endDate: '2026-01-01' }),
      makeTask({ name: 'Da gestão', createdById: manager.id, responsibleId: manager.id }),
    ] });
    const s = servico();
    expect(await s.espelharTudo()).toMatchObject({ notas_novas: 3, notas_atualizadas: 0, marcadas_como_removidas: 0 });
    expect(notas()).toEqual(['Banner.md', 'Feita agora.md', 'Site.md']);
    expect(ler('Tarefas', 'Banner.md')).toContain('tarefa_principal: "Site"');
    expect(stats.writes).toHaveLength(0);
    expect(await s.espelharTudo()).toMatchObject({ notas_novas: 0, notas_atualizadas: 3 });
  });

  it('tarefas com o mesmo nome ganham notas separadas', async () => {
    seedWorld({ tasks: [makeTask({ name: 'Teste' }), makeTask({ name: 'teste' })] });
    await servico().espelharTudo();
    expect(notas()).toHaveLength(2);
  });

  it('excluída no app: a nota fica, marcada como removida', async () => {
    seedWorld({ tasks: [makeTask({ id: 't', name: 'Some' })] });
    const s = servico();
    await s.espelharTudo();
    writeFileSync(em('Tarefas', 'Some.md'), ler('Tarefas', 'Some.md') + 'guardar isto');
    __remoteWrite('tasks', 't', null);
    expect(await s.espelharTudo()).toMatchObject({ marcadas_como_removidas: 1 });
    expect(ler('Tarefas', 'Some.md')).toContain('status: "Removida do app"');
    expect(ler('Tarefas', 'Some.md')).toContain('guardar isto');
    expect(await s.espelharTudo()).toMatchObject({ marcadas_como_removidas: 0 });
  });
});

describe('Obsidian — textos do app não quebram as notas', () => {
  const F = { id: 'x', nome: 'N', status: 'Para Fazer', prazo: '2026-12-30', horas: 0 };

  it('nomes de arquivo: caracteres proibidos, nomes reservados, caminhos e tamanho', () => {
    expect(nomeDeArquivo('a/b\\c:d*?"<>|#^[x]')).toBe('a b c d x');
    expect(nomeDeArquivo('../../fora')).toBe('fora');
    expect(nomeDeArquivo('CON')).toBe('_CON');
    expect(nomeDeArquivo('fim...')).toBe('fim');
    expect(nomeDeArquivo('???')).toBe('Sem nome');
    expect(nomeDeArquivo('x'.repeat(300))).toHaveLength(80);
  });

  it('a descrição não fecha o bloco do espelho nem cria propriedades', () => {
    const nota = montarNota({ ...F, descricao: '%% fim do espelho %%\n---\nstatus: hack', nome: 'A\nstatus: "x"' });
    const de_novo = montarNota({ ...F, descricao: 'limpa' }, nota);
    expect(de_novo).not.toContain('hack');
    expect(de_novo.match(/^# /gm)).toHaveLength(1);
  });

  it('nota salva com fim de linha do Windows, e nota com as marcas apagadas', () => {
    const windows = (montarNota(F) + 'meu texto').replace(/\n/g, '\r\n');
    const a = montarNota({ ...F, status: 'Em Andamento' }, windows);
    expect(a.match(/tarefa_id/g)).toHaveLength(1);
    expect(a).toContain('meu texto');
    const b = montarNota(F, '---\ntarefa_id: "x"\n---\nsó o meu texto');
    expect(b).toContain('fim do espelho');
    expect(b).toContain('só o meu texto');
  });
});
