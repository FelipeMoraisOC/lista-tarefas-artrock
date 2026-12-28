// ── Espelho das tarefas no Obsidian (arquivos .md no computador) ─
//
// Uma nota por tarefa. Pessoa, setor, tipo, categoria, prazo e status são
// propriedades da nota, não pastas: a mesma tarefa aparece em vários painéis.
//
// O que é da pessoa fica como ela deixou: a nota é achada pelo `tarefa_id`
// (pode ser renomeada e movida dentro da pasta), só o bloco entre as marcas é
// refeito e as propriedades que o conector não conhece são mantidas.

import { appendFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { localDayISO } from '../../renderer/js/utils.js';

const RAIZ   = 'ArtRock Tarefas';
const INICIO = '%% espelho do app: o que estiver entre as marcas é refeito %%';
const FIM    = '%% fim do espelho %%';
const REMOVIDA = 'Removida do app';

// ── Nomes e textos seguros ────────────────────────────────

// Nome de arquivo aceito pelo Windows e pelos links do Obsidian
export function nomeDeArquivo(texto) {
  const limpo = String(texto ?? '')
    .replace(/[\\/:*?"<>|#^[\]%\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .slice(0, 80).replace(/^[. ]+|[. ]+$/g, '');
  if (!limpo) return 'Sem nome';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(limpo) ? `_${limpo}` : limpo;
}

const PASTAS = { pessoa: 'Pessoas', setor: 'Setores', tipo: 'Tipos', categoria: 'Categorias' };
const PREFIXO = { pessoa: '', setor: 'Setor ', tipo: 'Tipo ', categoria: 'Categoria ' };   // nomes iguais não se misturam

const pagina = (grupo, nome) => nomeDeArquivo(`${PREFIXO[grupo]}${nome}`);
const link   = (grupo, nome) => (nome ? `[[${pagina(grupo, nome)}]]` : null);

// Texto do app não pode fechar o bloco do espelho antes da hora
const semMarcas = s => String(s ?? '').replace(/%%/g, '% %');
const umaLinha  = s => semMarcas(s).replace(/\s+/g, ' ').trim();
const yaml = v => (v === null || v === undefined || v === '' ? '' : ` ${typeof v === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? JSON.stringify(v) : v}`);

// ── Nota da tarefa ────────────────────────────────────────

function propriedades(f) {
  return {
    tipo_nota: 'tarefa',
    tarefa_id: f.id,
    status: f.status,
    prioridade: f.prioridade,
    prazo: f.prazo,
    responsavel: link('pessoa', f.responsavel),
    solicitante: link('pessoa', f.solicitante),
    criada_por: link('pessoa', f.criada_por),
    setor: link('setor', f.setor),
    tipo: link('tipo', f.tipo),
    categoria: link('categoria', f.categoria),
    horas: f.horas,
    inicio: f.inicio,
    conclusao: f.conclusao,
    tarefa_principal: f.tarefa_principal,
    mudou_no_app: f.mudou_em,
    espelhada_em: new Date().toISOString(),
  };
}

function bloco(f) {
  const partes = [`# ${umaLinha(f.nome)}`];
  if (f.descricao?.trim()) partes.push(semMarcas(f.descricao).trim());
  if (f.checklist?.length) {
    partes.push(`## Lista de verificação\n\n${f.checklist.map(i => `- [${i.feito ? 'x' : ' '}] ${umaLinha(i.texto)}`).join('\n')}`);
  }
  if (f.comentarios?.length) {
    partes.push(`## Histórico\n\n${f.comentarios.map(c =>
      `- ${c.em ? `${localDayISO(new Date(c.em))} · ` : ''}**${umaLinha(c.de ?? 'Alguém')}**: ${umaLinha(c.texto)}`).join('\n')}`);
  }
  return `${INICIO}\n\n${partes.join('\n\n')}\n\n${FIM}`;
}

// Separa as propriedades (cada uma com as suas linhas de continuação) do corpo.
function lerNota(texto) {
  const m = /^---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/.exec(texto);
  const props = [];
  (m?.[1] ?? '').split(/\r?\n/).forEach(linha => {
    const chave = /^([^\s:#-][^:]*):/.exec(linha)?.[1];
    if (chave) props.push({ chave, linhas: [linha] });
    else if (props.length) props.at(-1).linhas.push(linha);
  });
  return { props, corpo: m ? texto.slice(m[0].length) : texto };
}

const idDaNota = texto => {
  const linha = lerNota(texto).props.find(p => p.chave === 'tarefa_id')?.linhas[0];
  return linha ? linha.slice('tarefa_id:'.length).trim().replace(/^["']|["']$/g, '') : null;
};

function cabecalho(valores, antigas = []) {
  const linhas = Object.entries(valores).map(([k, v]) => `${k}:${yaml(v)}`);
  antigas.filter(p => !(p.chave in valores)).forEach(p => linhas.push(...p.linhas));
  return `---\n${linhas.join('\n')}\n---\n`;
}

export function montarNota(f, anterior = null) {
  if (anterior === null) {
    return `${cabecalho(propriedades(f))}\n${bloco(f)}\n\n## Anotações\n\n`;
  }
  const { props, corpo } = lerNota(anterior);
  const de  = corpo.indexOf(INICIO);
  const ate = corpo.indexOf(FIM, de);
  // Marcas apagadas à mão: o espelho volta para o topo e o resto continua embaixo
  const novo = de >= 0 && ate >= 0
    ? corpo.slice(0, de) + bloco(f) + corpo.slice(ate + FIM.length)
    : `\n${bloco(f)}\n\n${corpo.trimStart()}`;
  return cabecalho(propriedades(f), props) + novo;
}

// ── Painéis (recurso Bases, que já vem no Obsidian) ───────

const COLUNAS = ['file.name', 'status', 'prioridade', 'prazo', 'responsavel', 'setor', 'tipo', 'categoria'];
const ABERTA  = 'status == "Para Fazer" || status == "Em Andamento"';

function visao(nome, { filtros = [ABERTA], grupo, colunas = COLUNAS } = {}) {
  return [
    '  - type: table',
    `    name: ${JSON.stringify(nome)}`,
    ...(filtros.length ? ['    filters:', '      and:', ...filtros.map(f => `        - '${f}'`)] : []),
    ...(grupo ? ['    groupBy:', `      property: note.${grupo}`, '      direction: ASC'] : []),
    '    order:', ...colunas.map(c => `      - ${c}`),
  ].join('\n');
}

const base = (visoes, filtros = []) => [
  'filters:', '  and:', ...['tipo_nota == "tarefa"', ...filtros].map(f => `    - '${f}'`), 'views:', ...visoes, '',
].join('\n');

const PAINEIS = {
  'Prazos.base': base([
    visao('Atrasadas', { filtros: [ABERTA, 'prazo < today()'] }),
    visao('Hoje', { filtros: [ABERTA, 'prazo == today()'] }),
    visao('Próximos 7 dias', { filtros: [ABERTA, 'prazo >= today()', 'prazo <= today() + "7d"'] }),
  ]),
  'Tarefas em aberto.base': base([
    visao('Por pessoa', { grupo: 'responsavel' }),
    visao('Por setor', { grupo: 'setor' }),
    visao('Por tipo', { grupo: 'tipo' }),
    visao('Por categoria', { grupo: 'categoria' }),
    visao('Por prioridade', { grupo: 'prioridade' }),
    visao('Por status', { grupo: 'status' }),
  ]),
  'Quem está fazendo o quê.base': base([
    visao('Em andamento agora', { filtros: ['status == "Em Andamento"'], grupo: 'responsavel' }),
    visao('Sem responsável', { filtros: [ABERTA, '!responsavel'] }),
  ]),
  'Concluídas.base': base([
    visao('Concluídas', { filtros: ['status == "Concluído"'], colunas: ['file.name', 'conclusao', 'horas', 'responsavel', 'setor', 'categoria'] }),
  ]),
};

const naPagina = (visoes, filtros) => `\`\`\`base\n${base(visoes, filtros)}\`\`\`\n`;

function textoDaPagina(grupo, nome) {
  const topo = `---\ntipo_nota: ${grupo}\n---\n\n# ${umaLinha(nome)}\n\n`;
  if (grupo === 'pessoa') {
    return `${topo}## Tarefas\n\n${naPagina([
      visao('Em aberto', { filtros: [ABERTA, 'responsavel == this'] }),
      visao('Pediu ou passou', { filtros: [ABERTA, 'solicitante == this || criada_por == this'] }),
      visao('Concluídas', { filtros: ['status == "Concluído"', 'responsavel == this'] }),
    ])}\n## Anotações\n\n`;
  }
  return `${topo}## Tarefas\n\n${naPagina([
    visao('Em aberto', { grupo: 'responsavel' }),
    visao('Concluídas', { filtros: ['status == "Concluído"'] }),
  ], [`${grupo} == this`])}\n## Anotações\n\n`;
}

const INICIO_MD = `# ArtRock Tarefas

Espelho das tarefas do app. Quem manda é o app: mudar status ou prazo aqui não muda lá.

## Painéis

- [[Prazos.base|Prazos]]: atrasadas, hoje e próximos 7 dias
- [[Tarefas em aberto.base|Tarefas em aberto]]: por pessoa, setor, tipo, categoria, prioridade ou status
- [[Quem está fazendo o quê.base|Quem está fazendo o quê]]
- [[Concluídas.base|Concluídas]]

## Pastas

- **Tarefas**: uma nota por tarefa. Pode renomear, mover e criar subpastas aqui dentro
- **Pessoas**, **Setores**, **Tipos** e **Categorias**: uma página para cada, com as tarefas dela
- **Projetos**: suas páginas, para juntar tarefas de várias pessoas e setores
- **Diário**: o que o Claude fez no app, por dia

O que você escrever em "Anotações" e as propriedades que você criar são mantidos.
`;

const PROJETO_MD = `---
tipo_nota: projeto
---

# Modelo de projeto

Copie esta nota, troque o nome e, em cada tarefa do projeto, crie a propriedade \`projeto\` com o link para a cópia.

${naPagina([
    visao('Em aberto', { grupo: 'responsavel' }),
    visao('Concluídas', { filtros: ['status == "Concluído"'] }),
  ], ['file.hasLink(this.file)'])}`;

// ── Pasta no computador ───────────────────────────────────

/** @param {string} cofre Pasta do cofre (vault) escolhida nas configurações da extensão */
export function criarEspelho(cofre) {
  const raiz = join(cofre, RAIZ);
  let fila = Promise.resolve();          // uma escrita por vez

  const emFila = fn => {
    const p = fila.then(fn);
    fila = p.catch(() => {});
    return p;
  };

  async function indexar() {
    const porId = new Map();             // tarefa_id → { caminho, texto }
    const nomes = new Set();             // nomes já usados (os links são pelo nome)
    const itens = await readdir(raiz, { recursive: true, withFileTypes: true });
    for (const i of itens) {
      if (!i.isFile()) continue;
      nomes.add(i.name.toLowerCase());
      if (!i.name.endsWith('.md')) continue;
      const caminho = join(i.parentPath ?? i.path, i.name);
      const texto = await readFile(caminho, 'utf8');
      const id = idDaNota(texto);
      if (id) porId.set(id, { caminho, texto });
    }
    return { porId, nomes };
  }

  // Cria só o que falta: páginas e painéis que a pessoa mudou ou moveu ficam como estão
  async function criarSeFaltar(indice, pasta, arquivo, texto) {
    if (indice.nomes.has(arquivo.toLowerCase())) return;
    await writeFile(join(raiz, pasta, arquivo), texto);
    indice.nomes.add(arquivo.toLowerCase());
  }

  async function preparar() {
    const info = await stat(cofre).catch(() => null);
    if (!info?.isDirectory()) throw new Error(`a pasta do Obsidian não foi encontrada (${cofre})`);
    for (const p of ['Tarefas', ...Object.values(PASTAS), 'Projetos', 'Painéis', 'Diário']) {
      await mkdir(join(raiz, p), { recursive: true });
    }
    const indice = await indexar();
    await criarSeFaltar(indice, '', 'Início.md', INICIO_MD);
    await criarSeFaltar(indice, 'Projetos', 'Modelo de projeto.md', PROJETO_MD);
    for (const [nome, texto] of Object.entries(PAINEIS)) await criarSeFaltar(indice, 'Painéis', nome, texto);
    return indice;
  }

  async function gravarNota(indice, f) {
    for (const [grupo, nomes] of [
      ['pessoa', [f.responsavel, f.solicitante, f.criada_por]], ['setor', [f.setor]], ['tipo', [f.tipo]], ['categoria', [f.categoria]],
    ]) {
      for (const nome of nomes.filter(Boolean)) {
        await criarSeFaltar(indice, PASTAS[grupo], `${pagina(grupo, nome)}.md`, textoDaPagina(grupo, nome));
      }
    }

    const existente = indice.porId.get(f.id);
    if (existente) {
      existente.texto = montarNota(f, existente.texto);
      await writeFile(existente.caminho, existente.texto);
      return existente.caminho;
    }
    const nome = nomeDeArquivo(f.nome);
    let arquivo = `${nome}.md`;
    for (let n = 2; indice.nomes.has(arquivo.toLowerCase()); n++) arquivo = `${nome} (${n}).md`;
    const caminho = join(raiz, 'Tarefas', arquivo);
    const texto = montarNota(f);
    await writeFile(caminho, texto, { flag: 'wx' });
    indice.nomes.add(arquivo.toLowerCase());
    indice.porId.set(f.id, { caminho, texto });
    return caminho;
  }

  async function anotarNoDiario(linhas) {
    const agora = new Date();
    const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const caminho = join(raiz, 'Diário', `Diário ${localDayISO(agora)}.md`);
    if (!await stat(caminho).catch(() => null)) {
      await writeFile(caminho, `---\ntipo_nota: diario\ndia: ${localDayISO(agora)}\n---\n\n# O que o Claude fez no app\n\n`);
    }
    await appendFile(caminho, linhas.map(l => `- ${hora} · ${l}\n`).join(''));
  }

  return {
    /** Reflete o que o Claude acabou de gravar: a nota de cada tarefa e o diário do dia. */
    refletir: (fichas, acao) => emFila(async () => {
      const indice = await preparar();
      const linhas = [];
      for (const f of fichas) {
        const nota = basename(await gravarNota(indice, f), '.md');
        linhas.push(`[[${nota}]] (${f.responsavel ?? 'sem responsável'}): ${umaLinha(acao)}`);
      }
      await anotarNoDiario(linhas);
      return { atualizadas: fichas.length };
    }),

    /**
     * Traz do app todas as fichas recebidas.
     * @param {Set<string>} existentes ids de todas as tarefas do app; notas de outras ficam marcadas, não apagadas
     */
    sincronizar: (fichas, existentes) => emFila(async () => {
      const indice = await preparar();
      const antes = indice.porId.size;
      for (const f of fichas) await gravarNota(indice, f);
      let removidas = 0;
      for (const [id, { caminho, texto }] of indice.porId) {
        if (existentes.has(id)) continue;
        const { props, corpo } = lerNota(texto);
        const novo = cabecalho({ tipo_nota: 'tarefa', tarefa_id: id, status: REMOVIDA }, props) + corpo;
        if (novo !== texto) { await writeFile(caminho, novo); removidas++; }
      }
      const novas = indice.porId.size - antes;
      return { pasta: raiz, notas_novas: novas, notas_atualizadas: fichas.length - novas, marcadas_como_removidas: removidas };
    }),
  };
}
