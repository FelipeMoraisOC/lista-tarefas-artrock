// @vitest-environment node
// Conector de IA: o que o Claude vê (ferramentas MCP), login e pacote.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { __addAccount, __failNextAuth, authCalls, getAuth } from 'firebase/auth';
import { __all, __failNext } from 'firebase/firestore';
import { criarServidor } from '../../conector-ia/src/servidor.js';
import { criarSessao } from '../../conector-ia/src/sessao.js';
import { seedWorld, makeTask, USERS } from '../helpers/world.js';

const manifest = JSON.parse(readFileSync('conector-ia/manifest.json', 'utf8'));

async function conectar({ email = 'ana@artrock.test', senha = 'segredo' } = {}) {
  __addAccount({ uid: USERS.dev.id, email: 'ana@artrock.test', password: 'segredo' });
  const server = criarServidor(criarSessao({ auth: getAuth(), db: {}, email, senha }));
  const client = new Client({ name: 'teste', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    client,
    chamar: async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      return { erro: !!r.isError, texto: r.content[0].text, dados: r.isError ? null : JSON.parse(r.content[0].text) };
    },
  };
}

beforeEach(() => { seedWorld({ tasks: [makeTask({ name: 'Minha' })] }); });

describe('Conector — ferramentas', () => {
  it('só `gravar` escreve no app (e `espelhar_obsidian`, no computador), nenhuma exclui, e o manifesto lista as mesmas', async () => {
    const { client } = await conectar();
    const { tools } = await client.listTools();
    expect(tools.filter(t => !t.annotations.readOnlyHint).map(t => t.name)).toEqual(['gravar', 'espelhar_obsidian']);
    expect(manifest.tools.map(t => t.name)).toEqual(tools.map(t => t.name));
    expect(client.getInstructions()).toContain('espere o ok');
  });

  it('do pedido à tarefa gravada, com um login só', async () => {
    const { chamar } = await conectar();
    expect((await chamar('buscar_tarefas')).dados.tarefas[0].nome).toBe('Minha');
    expect((await chamar('ver_cadastros')).dados).toMatchObject({ eu: { nome: 'Ana Dev' } });
    const p = await chamar('preparar_criacao', {
      tarefas: [{ nome: 'Nova', tipo: 'Reunião', categoria: 'Alinhamento', prazo: '2026-12-30' }],
    });
    await chamar('gravar', { codigo: p.dados.codigo });
    expect(__all('tasks').map(t => t.name)).toEqual(['Minha', 'Nova']);
    expect(authCalls.signIn).toHaveLength(1);
  });

  it('erros viram frases para a pessoa', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { chamar } = await conectar();
    __failNext('getDocs', 'permission-denied');
    expect(await chamar('buscar_tarefas')).toMatchObject({ erro: true, texto: expect.stringContaining('não tem permissão') });
    expect(await chamar('buscar_tarefas', { responsavel: 'Zé' })).toMatchObject({ erro: true, texto: expect.stringContaining('Não encontrei') });
  });
});

describe('Conector — login', () => {
  it('senha errada: explica onde corrigir', async () => {
    const { chamar } = await conectar({ senha: 'x' });
    expect(await chamar('buscar_tarefas')).toMatchObject({ erro: true, texto: expect.stringContaining('Email ou senha incorretos') });
  });

  it('sem internet na primeira vez: a pergunta seguinte tenta de novo', async () => {
    const { chamar } = await conectar();
    __failNextAuth('auth/network-request-failed');
    expect((await chamar('buscar_tarefas')).texto).toContain('Sem conexão');
    expect((await chamar('buscar_tarefas')).erro).toBe(false);
  });

  it('sem email ou senha: pede para preencher', async () => {
    const { chamar } = await conectar({ email: '' });
    expect((await chamar('buscar_tarefas')).texto).toContain('Preencha o email e a senha');
    expect(authCalls.signIn).toHaveLength(0);
  });

  it('a senha é guardada como campo sensível e não aparece no pacote', () => {
    expect(manifest.user_config.senha).toMatchObject({ sensitive: true, required: true });
    expect(manifest.user_config.senha.default).toBeUndefined();
  });
});
