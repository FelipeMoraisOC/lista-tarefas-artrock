# Conector de IA do ArtRock Tarefas

Permite conversar com o Claude para consultar, criar e atualizar tarefas do app.
Funciona no aplicativo do Claude para computador.

## Instalar

1. Baixe o arquivo `artrock-tarefas-1.1.0.mcpb`.
2. No Claude do computador, abra **Configurações → Aplicativo para computador → Extensões → Gerenciar**
   (em algumas versões, **Configurações → Extensões**).
3. Arraste o arquivo para essa tela e clique em **Instalar**.
4. Preencha o **email** e a **senha** que você usa no ArtRock Tarefas.
5. Confira se a extensão está ligada e abra uma conversa nova.

A senha fica guardada pelo Claude no seu computador. Se você trocar a senha do app, troque também nas configurações da extensão.

## Usar

Escreva como falaria com uma pessoa:

- "Quais tarefas estão marcadas para entregar hoje?"
- "Quais tarefas a Aline me passou e ainda não estão concluídas?"
- "Adiciona essas tarefas: …"
- "Começa a tarefa das postagens."
- "Concluí a tarefa das postagens, levou 1 hora."

Antes de gravar, o Claude mostra uma prévia e espera o seu ok. O aplicativo também pede permissão para usar cada ferramenta.
Nas de consulta, você pode escolher "Permitir sempre". Em **Gravar no ArtRock Tarefas**, prefira permitir uma vez de cada.

## Espelho no Obsidian (opcional)

1. No Obsidian, crie um cofre ou escolha um que já existe. O cofre é só uma pasta do computador.
2. Nas configurações da extensão, no Claude, escolha essa pasta em **Pasta do Obsidian**.
3. Em uma conversa nova, peça: "Atualize o Obsidian com as tarefas do app".

Depois disso, tudo o que o Claude criar ou alterar aparece sozinho no Obsidian. O que a equipe muda direto no app só entra quando você pedir de novo.

O conector cria a pasta `ArtRock Tarefas` dentro do cofre:

| Pasta | O que tem |
|---|---|
| `Tarefas` | Uma nota por tarefa. Pode renomear, mover e criar subpastas aqui |
| `Pessoas`, `Setores`, `Tipos`, `Categorias` | Uma página para cada, com as tarefas dela |
| `Projetos` | Páginas suas, para juntar tarefas de várias pessoas e setores |
| `Painéis` | Prazos, tarefas em aberto, quem está fazendo o quê e concluídas |
| `Diário` | O que o Claude fez no app, por dia |

- O app é quem manda: mudar o status na nota não muda no app.
- O que você escreve em "Anotações" e as propriedades que você cria são mantidos.
- Os painéis usam o recurso **Bases**, que já vem no Obsidian. Se não aparecerem, atualize o Obsidian e ligue Bases em Configurações → Plugins nativos.
- As notas têm só o que o seu usuário pode ver no app. Quem tiver acesso à pasta lê tudo o que está nela.

## O que ele não faz

- Não exclui tarefas.
- Não altera usuários, tipos de atividade nem categorias.
- Não faz nada que o seu usuário não possa fazer no app.

## Para quem desenvolve

| Arquivo | Função |
|---|---|
| `src/index.js` | Entrada: liga o Firebase, o login e o servidor |
| `src/sessao.js` | Login com o email e a senha da extensão |
| `src/servidor.js` | Ferramentas MCP que a IA enxerga e as instruções para ela |
| `src/tarefas.js` | Regras: consultas, prévias e gravação |
| `src/obsidian.js` | Notas, páginas, painéis e diário no Obsidian |
| `src/texto.js` | Busca por nome sem acento e datas |

`npm run conector:build` gera `release/artrock-tarefas-<versão>.mcpb`. A versão fica no `manifest.json`.
Os testes ficam em `tests/conector/` e rodam com `npm test`.
