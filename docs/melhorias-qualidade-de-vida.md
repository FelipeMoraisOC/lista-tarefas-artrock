# Melhorias de Qualidade de Vida — plano em etapas

Pedidos de melhoria para **todos os usuários**, organizados em etapas que podem
ser executadas uma de cada vez. Cada etapa é independente o bastante para virar
um commit (e uma entrada no CHANGELOG) sozinha.

**Como usar:** peça "execute a Etapa N deste documento". Antes de começar, as
**decisões em aberto** da etapa precisam de resposta. Se não houver resposta,
vale a recomendação marcada com ★. Ao terminar, marque a etapa como concluída
na tabela abaixo.

| # | Etapa | Tipo | Tamanho | Depende de | Status |
|---|---|---|---|---|---|
| 1 | Links abrem no navegador, com confirmação | Bug | Médio | — | ☑ |
| 2 | Timer: suspensão, parada automática e zona "Concluir" | Bug | Médio | — | ☑ |
| 3 | Minhas Tarefas: ordem crescente/decrescente e "Última modificação" | Melhoria | Pequeno | — | ☑ |
| 4 | Minhas Tarefas: visualização Kanban | Novidade | Grande | 3 | ☑ |
| 5 | Duplicar tarefa | Novidade | Pequeno | — | ☑ |
| 6 | Nova criação de tarefa delegada | Novidade | Grande | — | ☑ |

**Por que essa divisão:**
- Os dois bugs vêm primeiro e ficam separados porque mexem em partes diferentes. Os links ficam no processo principal do Electron; o timer, no `task-timer.js`.
- Tudo o que é do timer (suspensão, parada automática, espaço da zona "Concluir") fica junto, por estar no mesmo componente e nos mesmos testes.
- A ordenação de Minhas Tarefas vem antes do Kanban, porque o Kanban reaproveita os mesmos filtros e a mesma ordenação.
- Duplicar tarefa é pequeno e só mexe no detalhe da tarefa, então fica sozinho.
- A tarefa delegada é a maior mudança e reescreve o modal de criação nesse fluxo, por isso fica isolada.

**Regras que valem para todas as etapas** (ver `CLAUDE.md`):
- TDD: o teste vem primeiro, e nenhum teste acessa o Firebase ou a rede.
- Use os tokens de cor e tipografia do `style.css` e confira com zoom de 150% e 200%.
- Novas opções de Configurações seguem o padrão do timer: preferência por usuário no `localStorage`, salvo indicação contrária.
- Ao terminar, atualizar o `CHANGELOG.md` em linguagem simples e o `CLAUDE.md` quando mudar estrutura ou comportamento.

---

## Etapa 1 — Links abrem no navegador, com confirmação ✅

> **Concluída em 11/10/2026.** Decisões tomadas: as três recomendações ★ (registro do Windows, sem "não perguntar de novo", confirmação só para links externos). Além disso: o Internet Explorer fica de fora da lista (aposentado; o Windows abre o Edge), e endereços que não são `http`/`https`/`mailto` são bloqueados com aviso.

**Tipo:** bug · **Arquivos principais:** `main.js`, `preload.js`, `views/settings.js`, `views/modals.js`, `tests/main/`

### Problema
Hoje, clicar num link (por exemplo, na descrição de uma tarefa) abre a página dentro do próprio aplicativo. Isso está errado.

### O que fazer
- Nenhum link externo abre dentro do app. No `main.js`, bloquear a navegação com `setWindowOpenHandler` e `will-navigate`, e repassar o endereço para o renderer pedir confirmação.
- Ao clicar num link, aparece uma confirmação, porque pode ter sido um clique sem querer: "Abrir **endereço** no **Navegador X**?" com os botões **Abrir** e **Cancelar**.
- Nas **Configurações**, nova opção **"Navegador para abrir links"**. A primeira opção é o navegador padrão do Windows; as demais são os navegadores instalados (Chrome, Edge, Firefox…).
- Abrir o link: navegador padrão via `shell.openExternal`; navegador escolhido executando o `.exe` dele com o endereço.
- Por segurança, só abrir endereços `http`, `https` e `mailto`.

### Critérios de aceite
- Clicar em qualquer link nunca troca a tela do app.
- A confirmação mostra o endereço completo e o nome do navegador. Cancelar não abre nada.
- A escolha do navegador fica salva e é usada nas próximas vezes.
- Se o navegador escolhido não existir mais, abre no padrão do Windows e avisa.

### Decisões em aberto
1. Como descobrir os navegadores instalados? ★ Ler o registro do Windows (`StartMenuInternet`) no processo principal. Alternativa: uma lista fixa (Chrome, Edge, Firefox) e só mostrar os que existirem no disco.
2. A confirmação deve ter "Não perguntar de novo"? ★ Não, conforme o pedido (evitar clique sem querer).
3. Links para outras partes do próprio app (se surgirem) também pedem confirmação? ★ Não; a confirmação é só para links externos.

---

## Etapa 2 — Timer: suspensão, parada automática e zona "Concluir" ✅

> **Concluída em 11/10/2026.** Decisões tomadas: as três recomendações ★ (suspensão conta e avisa quanto tempo foi; app fechado continua como antes; parada automática todos os dias). Detalhes: iniciar o timer depois do horário da parada não pausa no mesmo dia; concluir exige soltar na metade de cima da zona "Concluir", que também ficou mais longe da lista.

**Tipo:** bug · **Arquivos principais:** `components/task-timer.js`, `views/settings.js`, `style.css`, `tests/features/timer.test.js`

### Problemas
1. Com o computador **suspenso**, o timer para. Hoje isso é proposital: depois de 5 minutos sem batimento, o timer pausa e só credita o tempo até a suspensão (`SLEEP_GAP_MS`). O pedido é que ele **continue contando**.
2. Usuários concluem tarefas sem querer: a zona "Solte para concluir" fica muito perto do topo da lista, que é onde se solta uma tarefa para ela virar a ativa.

### O que fazer
- **Suspensão:** ao voltar da suspensão, o timer credita todo o tempo em que o computador ficou suspenso e continua rodando. O registro por dia (`dailyHours`) já divide o tempo entre os dias se passar da meia-noite.
- **Parada automática (Configurações):** caixa **"Parar o timer automaticamente às [17:30]"**, com horário editável e **desligada por padrão**. Quando ligada, o timer pausa sozinho no horário escolhido, mesmo que o computador esteja suspenso nessa hora: ao voltar, credita só até o horário de parada.
- **Zona "Concluir":** aumentar a distância entre a zona e a lista, ou exigir que a tarefa seja arrastada claramente para dentro da zona (por exemplo, além do meio dela), para soltar no topo nunca concluir por acidente. O "Desfazer" continua.

### Critérios de aceite
- Timer rodando, computador suspenso por 40 min: ao voltar, as horas incluem os 40 min e o timer continua rodando.
- Parada automática às 17:30 ligada e computador suspenso das 17:00 às 19:00: ao voltar, credita até 17:30 e o timer está pausado, com aviso.
- Parada automática desligada (padrão): nenhum horário pausa o timer.
- Soltar uma tarefa logo acima da primeira da lista a coloca como ativa e **não** conclui. Concluir exige soltar dentro da zona.
- Os testes atuais de suspensão (`timer.test.js`) são atualizados para a nova regra.

### Decisões em aberto
1. Sem a parada automática, um computador suspenso a noite toda soma a noite inteira de horas. Isso é aceitável? ★ Sim, mas avisar ao voltar ("o timer contou X h enquanto o computador estava suspenso"), para a pessoa corrigir se precisar.
2. E com o **app fechado** (não suspenso)? Hoje o timer credita só até o último registro e pausa. ★ Manter como está: o pedido é só sobre suspensão.
3. A parada automática vale todos os dias ou só em dias úteis? ★ Todos os dias, que é mais simples. Dá para refinar depois.

---

## Etapa 3 — Minhas Tarefas: ordem crescente/decrescente e "Última modificação" ✅

> **Concluída em 11/10/2026.** Decisões tomadas: as duas recomendações ★ (lembrar a ordenação por usuário; "Última modificação" começa decrescente). A ordenação ficou em `renderer/js/task-sort.js` (`sortTasks`, `nextSort`, `loadSort`/`saveSort`), pronta para o Kanban da Etapa 4. Valores vazios (sem prazo, sem solicitante) ficam sempre no fim; empate pelo nome, de A a Z.

**Tipo:** melhoria · **Arquivos principais:** `views/tasks.js`, `tests/features/minhas-tarefas.test.js`

### O que fazer
- Cada botão de ordenação existente (Status, Prioridade, Prazo, Solicitante) ganha direção **crescente/decrescente**. Clicar de novo no botão já ativo inverte a direção, e uma seta (▲/▼) mostra qual está valendo. Tarefas Delegadas já faz isso (`sortDir` em `delegated.js`) e serve de referência.
- Nova ordenação **"Última modificação"** (`updatedAt`), também nas duas direções.
- A direção é anunciada para leitores de tela (por exemplo, `aria-label` "Prazo, crescente").

### Critérios de aceite
- Clicar em "Prazo" ordena do mais próximo para o mais distante; clicar de novo inverte.
- "Última modificação" decrescente mostra primeiro a tarefa editada mais recentemente.
- A escolha continua ao trocar de aba de status.

### Decisões em aberto
1. A ordenação escolhida deve ser lembrada ao sair e voltar à tela? ★ Sim, no `localStorage` por usuário, igual aos filtros da Dashboard Equipe.
2. Qual a direção inicial de "Última modificação"? ★ Decrescente (mais recentes primeiro).

---

## Etapa 4 — Minhas Tarefas: visualização Kanban ✅

> **Concluída em 11/10/2026.** Decisões tomadas: as três recomendações ★ (concluir sem horas abre o detalhe com aviso; Concluído mostra 30 dias com "Mostrar todas"; ordem das colunas = ordenação escolhida). Detalhes: `tasks.js` continua sendo o controlador (busca, ordenação e dados compartilhados) e `views/tasks-kanban.js` só desenha o quadro; tirar uma tarefa de Concluído apaga a data de conclusão; concluir uma tarefa com o timer rodando grava o tempo do timer antes; teclado: botão "Mover" e Alt+←/→; o interruptor da página vale enquanto o app está aberto, e as Configurações definem como abre ao iniciar.
>
> **Ajuste pedido depois (11/10/2026):** o Kanban **não tem filtros** (sem busca nem ordenação) e a ordem dos cartões em cada coluna é a **data e hora da última mudança de status**, a mais recente no topo. Para isso as tarefas ganharam o campo `statusChangedAt`; as antigas, sem esse registro, usam a última modificação.
> Em seguida: o Kanban tem **um único filtro, "Últimos X dias"** (padrão 30, guardado por usuário), pela mesma data da mudança de status e em todas as colunas — substitui o limite de 30 dias só da coluna Concluído e o "Mostrar todas". Um aviso ao lado mostra quantas tarefas mais antigas ficaram de fora.

**Tipo:** novidade · **Depende de:** Etapa 3 · **Arquivos principais:** novo `views/tasks-kanban.js`, `views/tasks.js`, `views/settings.js`, `components/task-card.js`, `style.css`

### O que fazer
- Nova visualização **Kanban** de Minhas Tarefas: uma coluna por status (Para Fazer, Em Andamento, Concluído) com os cartões das tarefas.
- O código fica em módulo próprio, separado da lista padrão, mas só muda a **visualização**: os dados, a busca e os filtros são os mesmos. Reaproveitar a busca, os filtros e a ordenação de `tasks.js` (Etapa 3), que devem ser extraídos para funções compartilhadas.
- Como ativar:
  - um **interruptor na própria página** (Lista ↔ Kanban);
  - nas **Configurações**, "Abrir Minhas Tarefas em: Lista / Kanban" como padrão.
- **Arrastar** um cartão para outra coluna muda o status da tarefa (gravação via `updateTask`, que já avisa o timer pelo evento `tasks-changed`).
- Precisa ser acessível pelo teclado, por exemplo com o menu do cartão oferecendo "Mover para…", como o timer já faz.
- Clicar num cartão abre o detalhe da tarefa, como na lista.

### Critérios de aceite
- Interruptor alterna entre Lista e Kanban sem recarregar os dados. A preferência das Configurações define qual abre primeiro.
- Arrastar de "Para Fazer" para "Em Andamento" grava o novo status, e a tarefa aparece no timer.
- Busca e filtros afetam o Kanban igual à lista.
- Com zoom de 200%, as colunas ficam uma abaixo da outra (ou com rolagem lateral só dentro do quadro) e nada sai da tela.

### Decisões em aberto
1. Arrastar para **Concluído** sem horas, início ou fim: hoje o detalhe exige esses campos para concluir. ★ Preencher início e fim com hoje (como o timer faz); se não houver horas, abrir o detalhe da tarefa com o aviso, em vez de concluir direto.
2. A coluna Concluído mostra todas as concluídas ou só as recentes? ★ As dos últimos 30 dias, com "mostrar todas", para a coluna não ficar enorme.
3. Ordem dentro de cada coluna: a ordenação escolhida (Etapa 3) ou ordem manual por arraste? ★ A ordenação escolhida. Ordem manual exigiria um campo novo no banco.

---

## Etapa 5 — Duplicar tarefa ✅

> **Concluída em 13/10/2026.** Decisões tomadas: as cinco recomendações ★ (cópia em "Para Fazer"; mesmo nome; checklist copiado com itens desmarcados, sem comentários; sub-tarefas não copiadas e sub-tarefa duplicada fica no mesmo pai; quem só visualiza também duplica). Detalhes: a seção "Ações" passou a aparecer no modo visualização (só o "Excluir" continua restrito); com alterações não salvas no detalhe, o app pede para salvar antes de duplicar; tarefa do Backlog vira cópia no modo Backlog, com o mesmo setor; o responsável só vem preenchido se ainda puder ser escolhido ali.

**Tipo:** novidade · **Arquivos principais:** `views/modals.js` (`openTaskDetail` e `openCreateTask`), `tests/features/detalhe-tarefa.test.js`

### O que fazer
- No detalhe de **qualquer** tarefa, na seção **Ações**, um botão **"Duplicar"** **acima de "Excluir"**.
- Duplicar **não cria** a tarefa: abre o modal de **Nova Tarefa** já preenchido com os mesmos campos, **menos**:
  - data de conclusão,
  - horas investidas (e o registro por dia, `dailyHours`),
  - % de conclusão,
  - data de início.
- A tarefa só é criada quando o usuário salva o novo modal, que mantém as validações normais.

### Critérios de aceite
- "Duplicar" aparece acima de "Excluir" no detalhe.
- O modal novo vem com nome, descrição, tipo, categoria, solicitante, responsável, prazo e prioridade iguais aos da original, e os quatro campos acima vazios.
- Cancelar o modal não cria nada; salvar cria uma tarefa nova e não altera a original.

### Decisões em aberto
1. Status da cópia: ★ sempre "Para Fazer" (sem início, horas nem %, ela ainda não começou).
2. Nome: igual ou com "(cópia)"? ★ Igual, como está no pedido; o usuário edita se quiser.
3. Checklist: copia? ★ Sim, com todos os itens desmarcados. Comentários e histórico **não** são copiados.
4. Sub-tarefas da original: ★ não são copiadas. Duplicar uma **sub-tarefa** cria outra sub-tarefa do mesmo pai.
5. Quem não pode editar a tarefa (modo só leitura) pode duplicá-la? ★ Sim, já que duplicar não altera a original.

---

## Etapa 6 — Nova criação de tarefa delegada ✅

> **Concluída em 13/10/2026.** Decisões tomadas: as cinco recomendações ★ (o "Nova Tarefa" do topo some em Tarefas Delegadas; tipos de TODOS aparecem com "Todos os setores"; tarefas independentes; pessoa sem setor ou só de Admin/Gestão não traz tipos do setor, com aviso para marcar "Mostrar todos os setores"; qualquer usuário delega). Detalhes: é um modo do `openCreateTask` (`{ delegate: true }`) com os dois passos no mesmo modal, então "Para: …" volta às pessoas sem perder o formulário; quem cria não aparece na lista de pessoas (a tarefa não seria "delegada"), nem os solicitantes externos; o tipo escolhido continua ao trocar as pessoas ou marcar/desmarcar "Mostrar todos", se ainda estiver disponível; as tarefas são gravadas num lote só (`createTasks`): ou todas são criadas, ou nenhuma.

**Tipo:** novidade · **Arquivos principais:** `views/delegated.js`, `views/modals.js` (novo fluxo ou modal próprio), `store.js` (tipos e categorias por setores), `tests/features/tarefas-delegadas.test.js`

### O que fazer
- Na tela **Tarefas Delegadas**, botão **"Nova tarefa delegada"**.
- **Primeiro passo: para quem é a tarefa.** Escolher uma ou **mais pessoas**. Com várias pessoas, é criada **uma tarefa igual para cada uma**.
- **Tipos de atividade e categorias** oferecidos: os dos **setores das pessoas escolhidas**, e não os de quem está criando, como acontece hoje.
  - **Nunca** mostrar tipos e categorias dos setores **Admin** e **Gestão**.
  - Ao lado de cada tipo de atividade, mostrar **o nome do setor** ao qual ele pertence.
- Caixa **"Mostrar todos os setores"**: quando marcada, aparecem os tipos e categorias de todos os setores (menos Admin e Gestão), e dá para criar uma tarefa de um setor X para uma pessoa Y que não pertence a ele.
- O resto do modal segue o de criar tarefa (nome, descrição, prazo, prioridade, solicitante…).

### Critérios de aceite
- Sem nenhuma pessoa escolhida, não dá para avançar.
- Escolher Ana (T.I) e Carla (Vendas) mostra os tipos de T.I e de Vendas, cada um com o nome do setor ao lado, e nenhum tipo de Admin ou Gestão.
- Com "Mostrar todos os setores", aparecem também Backoffice Digital etc., mas nunca Admin e Gestão.
- Salvar com 2 pessoas cria 2 tarefas, uma com cada responsável, e as duas aparecem em Tarefas Delegadas.

### Decisões em aberto
1. O botão "Nova Tarefa" do topo continua existindo na tela Tarefas Delegadas? ★ Não; nessa tela ele é substituído por "Nova tarefa delegada", para não haver dois caminhos.
2. Tipos marcados como **TODOS** os setores (ex.: Reunião): aparecem? ★ Sim, com o rótulo "Todos os setores".
3. Com várias pessoas, as tarefas criadas ficam ligadas entre si (uma "tarefa mãe")? ★ Não, são independentes. Ligar exigiria mudar o modelo de dados.
4. Uma pessoa sem setor, ou só do setor Admin/Gestão: ★ não aparece nenhum tipo do setor dela; com "Mostrar todos os setores" dá para escolher outro.
5. Quem pode delegar? ★ Qualquer usuário, como hoje. As regras do Firestore já permitem criar uma tarefa com outra pessoa como responsável.
