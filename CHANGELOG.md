# Atualizações — ArtRock Tarefas

Histórico de novidades e melhorias do aplicativo.

---

## [2.1.0] — a publicar

### Novidades

- **Converse com a IA sobre as suas tarefas** — Com o novo conector para o Claude no computador, você pergunta "o que tenho para entregar hoje?" ou "o que a Aline me passou e falta concluir?" e recebe a lista. Também dá para colar um texto com vários pedidos: a IA separa em tarefas, classifica, mostra como vai ficar e só grava depois do seu ok. Ela também muda status, prazo, prioridade e responsável, e escreve comentários. Não exclui tarefas e só faz o que o seu usuário já pode fazer no aplicativo. Cada mudança fica anotada no histórico da tarefa.
- **Suas tarefas no Obsidian** — Escolha uma pasta do Obsidian no conector e tudo o que a IA criar ou mudar nas tarefas aparece lá sozinho: uma nota por tarefa, com painéis por pessoa, setor, tipo, categoria, prioridade e prazo, e um diário do que a IA fez. Para trazer as tarefas que já existem, é só pedir ao Claude. O que você escrever nas notas é mantido.
- **Tarefas novas aparecem sozinhas** — Quando um colega ou a IA cria ou muda uma tarefa, ela aparece na tela aberta (Dashboard, Minhas Tarefas, Tarefas Delegadas e Backlog) sem precisar recarregar. A busca e os filtros que você escolheu continuam como estavam.

### Correções

- **Tarefa concluída por outra pessoa com o timer rodando** — Se alguém conclui, informando as horas, a tarefa em que o seu timer está contando, valem as horas informadas. Antes, o timer gravava as dele por cima.

---

## [2.0.0] — 2026-10-13

### Novidades

- **Dashboard Equipe (para o setor Admin)** — Nova opção no menu que mostra para onde vai o tempo da equipe: horas por dia de cada setor, horas por setor, por tipo de atividade, por pessoa, as categorias que mais consomem tempo e as categorias de um setor dia a dia. No topo ficam os totais do período: horas, média por dia útil, pessoas com horas registradas e tarefas concluídas.
- **Período para todos os gráficos** — No alto da Dashboard Equipe você escolhe "últimos X dias" ou "de uma data até outra" e clica em Aplicar. "Resetar filtros" volta ao período padrão.
- **Filtro de cada gráfico** — Cada gráfico tem o botão Filtros, que abre um painel com período próprio, setores, pessoas, tipos de atividade, categorias e status. O filtro vale só para aquele gráfico. Ao aplicar o período geral, todos os gráficos passam a usar esse período, mas continuam com os outros filtros que você escolheu.
- **Seus próprios gráficos** — Em "Gráficos personalizados" você monta quantos gráficos quiser, de pizza ou de barras: escolhe o que contar (horas ou número de tarefas) e como agrupar (setor, pessoa, categoria, status…). Cada um pode ser editado, duplicado ou excluído.
- **Presets** — "Salvar preset" guarda, com um nome, o período, os filtros e os gráficos personalizados do jeito que estão, para você voltar a eles depois pelo botão Presets.
- **Exportar em PDF ou Excel** — Exporte todos os gráficos ou só os escolhidos. No PDF vai a imagem de cada gráfico; no Excel, uma aba por gráfico com os números e a imagem.
- **Período padrão nas Configurações** — Quem é do setor Admin escolhe em Configurações o "PRESET Dashboard Equipe": últimos 7, 14 ou 30 dias.
- **Minhas Tarefas em Kanban** — Além da lista, agora dá para ver suas tarefas em três colunas: Para Fazer, Em Andamento e Concluído. Arraste um cartão de uma coluna para outra para mudar o status. Pelo teclado, use o botão "Mover" do cartão, ou Alt + seta para a esquerda/direita. Em cada coluna, a tarefa que mudou de status por último aparece no topo. O quadro tem um único filtro, "Últimos X dias" (começa em 30): mostra as tarefas que mudaram de status nesse período, e um aviso diz quantas mais antigas ficaram de fora. Para concluir, a tarefa precisa ter horas registradas; se não tiver, o app abre os detalhes para você preencher.
- **Duplicar tarefa** — Nos detalhes de qualquer tarefa, em "Ações", o botão "Duplicar" abre uma nova tarefa já preenchida com os mesmos dados (nome, descrição, tipo, categoria, solicitante, responsável, prazo, prioridade e a lista de verificação, com os itens desmarcados). Datas de início e conclusão, horas e porcentagem ficam em branco, e a cópia começa em "Para Fazer". A tarefa só é criada quando você clica em "Criar Tarefa". Duplicar uma sub-tarefa cria outra sub-tarefa da mesma tarefa principal.
- **Nova tarefa delegada** — Em Tarefas Delegadas, o botão "Nova tarefa delegada" começa perguntando para quem é a tarefa. Dá para escolher uma ou várias pessoas: cada uma recebe uma tarefa igual, só dela. Os tipos de atividade e as categorias oferecidos são os do setor de quem vai receber (e não os seus), com o nome do setor ao lado de cada tipo. Os tipos dos setores Admin e Gestão nunca aparecem. Marque "Mostrar todos os setores" para escolher um tipo de outro setor. O botão "Para: …" no rodapé volta para trocar as pessoas sem perder o que você já preencheu.
- **Escolher como Minhas Tarefas abre** — Use o botão Lista/Kanban no alto da página para trocar na hora, ou escolha em Configurações → Minhas Tarefas qual visualização abre primeiro.
- **Solicitantes externos** — Em Gerenciar Usuários dá para cadastrar uma pessoa que não usa o sistema (um cliente, um fornecedor) só com nome e iniciais. Ela aparece na lista de Solicitante das tarefas, marcada como "(externo)", mas não pode ser escolhida como responsável. Se depois ela passar a usar o sistema, basta editar o cadastro e escolher "Usuário do sistema": as tarefas em que ela era solicitante passam automaticamente para o novo cadastro.
- **A tela fica como você deixou** — Ao voltar para a Dashboard Equipe, ou abrir o aplicativo de novo, os filtros continuam como estavam. Gráficos personalizados e presets ficam guardados na sua conta e aparecem em qualquer computador.

### Melhorias

- **Filtros da Administração continuam ao trocar de aba** — Em Administração, ao passar de "Tipos de Atividade" para "Categorias" (ou ao contrário), os filtros de setor e de uso continuam escolhidos. Por exemplo, filtrando por "Vendas" nos tipos, as categorias também já aparecem filtradas por "Vendas". O filtro por tipo de atividade, que só existe em Categorias, fica guardado para quando você voltar. Só a busca por nome recomeça em branco. "Limpar filtros" limpa tudo.
- **Ordenar Minhas Tarefas nos dois sentidos** — Clique de novo no botão de ordenação que já está selecionado para inverter a ordem (a setinha ▲ ou ▼ mostra qual está valendo). Por exemplo, "Prazo" mostra primeiro o prazo mais próximo e, clicando de novo, o mais distante. Tarefas sem prazo ou sem solicitante ficam sempre no fim.
- **Ordenar por "Última modificação"** — Novo botão em Minhas Tarefas que mostra primeiro as tarefas mexidas mais recentemente (clique de novo para ver as mais antigas).
- **A ordenação fica guardada** — Ao sair de Minhas Tarefas e voltar, a ordem que você escolheu continua a mesma.
- **Parar o timer sozinho no fim do dia** — Em Configurações → Timer, ligue "Parar o timer automaticamente" e escolha o horário (17:30 já vem sugerido). Todo dia, nesse horário, o timer pausa e registra o tempo só até ali, mesmo que o computador esteja suspenso. Se você começar o timer depois do horário, ele não para naquele dia. A opção vem desligada.
- **Horas registradas por dia** — O timer agora anota em que dia cada parte do tempo foi feita, até quando a contagem passa da meia-noite. Para o tempo registrado antes desta versão, ou digitado à mão, as horas são divididas igualmente entre o início e a conclusão da tarefa.
- **Tipos de atividade do seu setor em destaque** — Ao criar uma tarefa ou mudar o tipo de atividade nos detalhes, os tipos do seu setor aparecem em negrito na lista. Os tipos comuns a todos os setores continuam em letra normal.

### Correções

- **Timer com o computador suspenso** — Antes, o timer pausava quando o computador entrava em suspensão. Agora ele continua contando e, ao voltar, avisa por quanto tempo o computador ficou suspenso, para você corrigir as horas se não estava trabalhando.
- **Concluir tarefa sem querer pelo timer** — A área "Solte para concluir" ficou mais afastada da lista, e só conclui quando a tarefa é arrastada bem para dentro dela. Arrastar uma tarefa para o topo da lista não a conclui mais por engano.
- **Links abrem no navegador** — Clicar num link (por exemplo, na descrição de uma tarefa) abria a página dentro do próprio aplicativo. Agora o app pergunta antes ("Abrir este endereço no Chrome?"), para evitar abrir por um clique sem querer, e abre no navegador. Em Configurações → Links você escolhe qual navegador usar; se não escolher, usa o navegador padrão do Windows. Links de email abrem no seu aplicativo de email.
- **Salvar a tarefa com o timer rodando** — Salvar os detalhes de uma tarefa enquanto o timer contava tempo nela podia apagar o registro de horas de cada dia. Corrigido.

---

## [1.1.2] — 2026-09-28

### Melhorias

- **Usar o aplicativo pelo teclado** — As janelas de tarefa agora recebem o cursor assim que abrem, a tecla Tab não "escapa" mais para o que está atrás delas, e ao fechar (com Esc ou no ✕) você volta exatamente para onde estava.
- **Escolher o responsável pelo teclado** — Na janela "Escolher Responsável", digite parte do nome, use as setas ↑ e ↓ e aperte Enter para confirmar. O mesmo vale para o campo Responsável nos detalhes da tarefa.
- **Timer pelo teclado** — Com uma tarefa do timer selecionada, as setas ↑ e ↓ passam de uma tarefa para outra, e Alt + ↑/↓ mudam a ordem (a do topo é a que conta o tempo). A tecla Menu do teclado (ou Shift+F10) abre as opções da tarefa.
- **Concluir pelo menu do timer** — Clique com o botão direito numa tarefa do timer e escolha "Concluir tarefa". Antes, só dava para concluir arrastando.
- **Editar o nome da tarefa pelo teclado** — Nos detalhes, chegue ao nome com Tab e aperte Enter para editar.
- **Programas que leem a tela em voz alta** — Todos os campos dos formulários agora têm nome, as janelas se apresentam com o nome da tarefa, e as abas e botões de ordenação avisam qual está selecionado.
- **Textos mais fáceis de ler** — As etiquetas de status e prioridade, os textos em cinza e os botões verdes ficaram mais escuros e com mais contraste. Isso ajuda principalmente quem enxerga com dificuldade.
- **Janela da tarefa clara** — As janelas de criar e de ver uma tarefa agora são claras, como o resto do aplicativo. Os olhos não precisam mais se readaptar do claro para o escuro a cada tarefa aberta.
- **Cada cor com um significado** — Status aparece como etiqueta preenchida e prioridade como etiqueta com contorno, para não confundir as duas. A categoria ficou neutra (antes era azul, como "Em Andamento"). O campo em que você está digitando fica com borda azul; vermelho agora aparece só em erros, atrasos e prioridade Alta.
- **Campos com borda visível** — Os campos de texto, datas e listas têm contorno mais forte, fácil de enxergar.
- **Letras maiores e mais organizadas** — Nenhum texto do aplicativo fica mais abaixo de um tamanho confortável de leitura. Etiquetas, datas, o timer e os rótulos dos campos cresceram, e os tamanhos foram padronizados para que títulos, textos e detalhes se diferenciem de relance.
- **Menos letras maiúsculas** — Rótulos como "Criado por", "Setores" e os títulos das colunas agora aparecem em letras normais, que são mais fáceis de ler do que TUDO EM MAIÚSCULAS.
- **Funciona bem com zoom** — Quem aumenta o tamanho da tela (Ctrl +) agora vê tudo sem cortes. Com zoom alto, o menu lateral vira uma coluna de ícones que mantém o timer à vista; o botão ☰ no topo abre o menu completo. O Dashboard, as Tarefas Delegadas e as abas se reorganizam para caber, e os detalhes da tarefa passam a rolar como uma página só.
- **Backlog cabe na tela** — A tabela do Backlog não corta mais a coluna de Prazo. Em janelas mais estreitas, as colunas menos importantes ("Criado por" e depois "Categoria") saem da tabela — elas continuam nos detalhes da tarefa — e, bem estreito, cada tarefa aparece como um cartão.
- **Descrição mais confortável de ler** — As linhas da descrição da tarefa ficaram mais curtas e espaçadas, e o campo de edição da descrição usa a mesma letra do resto do aplicativo.
- **Gráficos do Dashboard** — Cada categoria tem a mesma cor nos dois gráficos, a legenda da pizza mostra as horas de cada categoria, e as cores foram escolhidas para serem diferenciadas também por quem tem daltonismo. Com muitas categorias, as menores aparecem juntas em "Outras".

### Correções

- **Nome errado de um campo** — Ao criar uma tarefa, o campo de prioridade aparecia como "Etiquetas". Agora aparece como "Prioridade", igual aos detalhes da tarefa.
- **Botão Salvar do comentário** — Ao passar com Tab pela caixa de comentário vazia, o botão Salvar sumia e o cursor se perdia. Corrigido.
- **Esc na lista de responsável** — Apertar Esc na lista de responsável, nos detalhes, fechava a tarefa inteira. Agora fecha só a lista.
- **Sub-tarefas no Backlog pelo teclado** — Apertar Enter na setinha de sub-tarefas abria a tarefa em vez de mostrar as sub-tarefas. Corrigido.

---

## [1.1.1] — 2026-09-26

### Correções

- **Editar a descrição sem internet** — Antes, se o aplicativo abrisse sem internet, o botão "Editar" da descrição de uma tarefa não funcionava. Agora a descrição pode ser editada normalmente, num campo de texto simples.
- **Histórico de tarefa nova** — Tarefas recém-criadas mostravam no histórico uma "Última atualização" que não tinha acontecido. Agora aparece só o registro de criação.
- **Timer mais seguro** — Se o relógio do computador fosse ajustado para trás, o timer podia deixar de guardar o tempo por um período e, se o aplicativo travasse nesse meio-tempo, horas podiam se perder. Isso foi corrigido.
- **Abrir tarefa ao sair da conta** — Se a sessão fosse encerrada enquanto os detalhes de uma tarefa abriam, a janela podia travar. Agora ela abre só para visualização.

---

## [1.1.0] — 2026-09-25

### Novidades

- **Backlog** — Nova tela no menu lateral onde você vê as tarefas de todos os setores. Escolha um setor, depois um tipo de atividade, e veja a lista de tarefas com responsável, categoria, prioridade, status e prazo. Tarefas com sub-tarefas podem ser expandidas na própria lista.
- **Tarefas sem responsável** — Pelo Backlog é possível criar uma tarefa sem responsável, para atribuir a alguém depois. Um filtro mostra só as tarefas que ainda estão sem responsável.
- **Criar tarefa para qualquer setor** — No Backlog, você escolhe primeiro o setor da tarefa; depois aparecem apenas os tipos de atividade e categorias daquele setor.
- **Filtros e ordenação na Administração** — Nas abas Tipos de Atividade e Categorias, agora dá para filtrar por setor e por uso em tarefas, e ordenar por nome, setores, quantidade de tarefas e mais.
- **Timer de tarefas** — No rodapé do menu lateral aparecem suas tarefas em andamento, cada uma com seu tempo. A tarefa do topo é a que conta o tempo: aperte ▶ para iniciar e ⏸ para pausar. O tempo vai direto para as Horas Investidas da tarefa.
- **Trocar de tarefa arrastando** — Arraste uma tarefa para o topo da lista e o timer passa a contar para ela. Arraste uma tarefa para cima da lista e ela é concluída — a próxima começa a contar sozinha. Errou? Use o botão "Desfazer".
- **Adicionar tempo rápido** — Clique com o botão direito numa tarefa do timer para somar 5, 10, 15 ou 30 minutos.
- **Configurações** — Clique no seu nome, no topo do menu, para ver seu perfil, ligar ou desligar o timer, recarregar o aplicativo ou sair da conta.

### Melhorias

- **Quem pode editar uma tarefa** — Além de quem criou, o responsável pela tarefa e os setores Admin e Gestão também podem editar ou excluir. As demais pessoas abrem a tarefa apenas para visualização.
- **Tarefas de Admin e Gestão protegidas** — No Backlog, as tarefas desses setores só aparecem para quem faz parte deles ou para quem criou a tarefa.
- **Nova e Editar Categoria** — Os setores agora são escolhidos antes do tipo de atividade, e a lista mostra apenas os tipos disponíveis para os setores marcados. Categorias para "TODOS" só podem usar tipos marcados como "TODOS".
- **Seu tempo não se perde** — O tempo do timer é salvo ao pausar, trocar de tarefa, concluir, sair da conta e fechar o aplicativo. Se o aplicativo fechar de repente ou o computador entrar em suspensão, o tempo é registrado até aquele momento e o timer é pausado.
- **Horas no detalhe da tarefa** — Com o timer rodando, as Horas Investidas acompanham o tempo ao vivo. Se você corrigir as horas à mão, o timer passa a contar a partir do novo valor.
- **Menu lateral reorganizado** — Seu nome agora fica no topo do menu e o botão Sair foi para a tela de Configurações.
- **Aplicativo mais leve** — Menos leituras repetidas dos dados, deixando as telas mais rápidas.

---

## [1.0.0] — 2026-09-24

Primeira versão do aplicativo.

### Novidades

- **Login com email e senha** — Cada usuário acessa o sistema com suas próprias credenciais. Inclui opção de recuperar senha por email.
- **Dashboard pessoal** — Tela inicial com resumo das suas tarefas: quantas estão pendentes, em andamento e concluídas, total de horas investidas, gráfico de horas por categoria e gráfico de horas por dia.
- **Minhas Tarefas** — Visualize todas as tarefas atribuídas a você. Filtre por status (Para Fazer, Em Andamento, Concluído), busque por nome, categoria ou prioridade, e ordene como preferir.
- **Tarefas Delegadas** — Veja as tarefas que você criou mas delegou para outras pessoas. Filtre por prazo, status, prioridade e muito mais.
- **Criar tarefa** — Crie tarefas com nome, prioridade, prazo, tipo de atividade, categoria, responsável e descrição formatada.
- **Detalhes da tarefa** — Edite qualquer campo da tarefa. Adicione checklist, comentários e subtarefas. A descrição usa editor de texto rico com formatação.
- **Salvamento automático de rascunho** — Se você começar a escrever uma descrição e fechar sem salvar, o rascunho fica guardado automaticamente. Um aviso aparece no card da tarefa indicando que há um rascunho pendente.
- **Subtarefas** — Crie subtarefas dentro de uma tarefa principal. Elas herdam automaticamente o tipo de atividade e a categoria.
- **Administração (apenas admins)** — Gerencie tipos de atividade, categorias e usuários do sistema. O sistema impede exclusão de itens que estão em uso.
- **Atualização automática** — O aplicativo verifica automaticamente se há novas versões. Quando uma atualização é encontrada, ela é baixada em segundo plano e você recebe um aviso para reiniciar.
- **Instalador simplificado** — Basta baixar o arquivo .exe e executar. A instalação é feita com um único clique, sem precisar de permissão de administrador.
