# Next Desktop

## Acesso privado da estacao a VPS

O perfil SSH exclusivo fica em ~/.ssh/next-backend.conf, fora do repositorio. Ha um modelo em scripts/backend-tunnel.ssh.example. A chave existente e a identidade do host ja estavam cadastradas nesta estacao. Usar somente uma instancia gerenciadora do tunel por vez.

npm run dev prepara o Vite/Electron e o SSH em paralelo. npm start usa o build existente e abre o mesmo tunel. npm run backend:tunnel permite abrir somente a conexao para diagnostico; encerre-a antes de usar um inicializador, pois eles recusam a porta 13100 ocupada. A identidade do host e conferida estritamente; nao ha senha, chave privada, permissao root ou conexao privilegiada de banco embutida no Electron.

O tunel escuta somente em 127.0.0.1:13100 e encaminha para 127.0.0.1:3100 da VPS. A janela abre sem aguardar SSH/health. As chamadas da Nav aguardam a conexao privada estar pronta; falhas aparecem no terminal e mantem o backend indisponivel, sem impedir o login. Queda posterior informa interrupcao; reiniciar o Next restabelece a conexao. Nao ha fallback silencioso para o Docker local. Ao fechar a instancia ou interromper seu inicializador, somente seus processos sao encerrados, aguardando o fechamento dos handles no Windows.

Essa e uma conexao da estacao de desenvolvimento. A configuracao SSH nao e distribuida a colaboradores e nao muda a forma futura de acesso das plataformas web/mobile. Nenhum dominio, DNS, proxy ou container da VPS foi alterado nesta atualizacao.

Validacao: build, 36 testes de nucleo e tres cenarios Electron direcionados passaram. O tunel real respondeu; um login real com a memoria protegida do aplicativo consultou conversas na VPS sem tokens no renderer. O inicializador start foi exercitado com abertura/encerramento completos. O modo dev detectou a instancia preexistente na porta 1420 e liberou seu proprio tunel sem encerrar o processo existente. A instancia aberta precisa ser reiniciada para carregar a nova ponte do Electron.


## Nav conectada ao backend

Revisão de 01/12/2026: o desktop usa o backend privado da VPS pelo túnel SSH em 127.0.0.1:13100. npm run dev e npm start abrem o Electron enquanto conectam o túnel em paralelo; chamadas da Nav aguardam health/live antes de enviar a sessão; ao encerrar, fecham somente os processos criados por essa execução. O endereco da conexao fica em shared/backend.ts, reexportado por electron/backend-config.cts. A porta 3100 do Docker local permanece independente. Reinicie a instância após mudanças em main/preload.

A ponte nav expõe list/get/submit/status/inactivate, com argumentos limitados e destino fixo. O token Supabase permanece no processo principal; somente message, conversationId e requestId são enviados para gerar resposta. O backend valida sessão/permissão e carrega o histórico canônico do dono.

Conversas/mensagens persistem no Supabase. Pastas, vínculos de pasta e rascunhos persistem no Supabase; o estado visual permanece local. O painel carrega até 100 conversas; a leitura busca até 20 mensagens por vez, carregando as anteriores automaticamente ao rolar para cima e preservando a posição de leitura. Uma resposta pendente não se mistura ao chat que o usuário selecionar depois.

Persona, contrato, resumos e especialistas estão em [Nav: persona e contexto](../docs/application/13-nav-persona-e-contexto.md). Encaminhamento a outro colaborador ainda é um rascunho marcado como não enviado. A implantação privada na VPS está descrita em [Ambiente do backend](../docs/application/14-ambiente-backend-vps.md); a entrega de notificações permanece pendente.

Validação da base anterior: build sem credenciais privadas nos artefatos, 29 testes de núcleo e cinco cenários direcionados Electron passaram. A UI usa transporte simulado nos testes; separadamente, três chamadas reais Terra via Vault confirmaram persistência e isolamento dos contextos no backend, revertendo as escritas diagnósticas. [Operação e verificação](../next-backend/readme.md).

Primeira interface do aplicativo, construída com Electron, React e TypeScript. O recorte inicial é login com Supabase Auth, ajuda de acesso, carregamento do perfil, página Início e encerramento da sessão. A identidade combina um cubo de vidro preto translúcido com bordas abauladas, formulário sem cartão e barra própria de janela.

## Executar

Requer Node.js 24 ou superior. Execute os comandos dentro de `next-desktop-app`:

```powershell
npm install
npm run setup:electron
npm run dev
```

O primeiro setup baixa o runtime do Electron e mantém seu cache nesta pasta. `npm run dev` prepara a configuração pública, verifica o código do processo principal e inicia o Vite em paralelo, usando o carregador nativo de configuração do Node.js 24. O [preparo do Electron](scripts/prepare-electron.mjs) compara hashes das fontes, configuração, dependências e saídas compiladas. Quando todos coincidem com uma compilação válida, dispensa o compilador; alterações, arquivos ausentes ou saídas modificadas exigem recompilação. Os hashes ficam em `.cache/dev-electron-state.json`; o cache incremental do TypeScript fica em `dist-electron/.dev.tsbuildinfo`. Erros de compilação impedem a abertura e não substituem a saída válida anterior. A interface tem recarga automática. Alterações no processo principal ou no preload exigem reiniciar o comando.

O Vite 8 usa `experimental.bundledDev` somente no desenvolvimento. A escolha elimina o bloqueio observado na preparação das dependências; as versões existentes de Vite/React/Tailwind foram preservadas. O plugin de CSP aplica a permissão de estilos/scripts inline e WebSocket exclusivamente em `serve`; o build mantém a política restrita. Por ser uma opção experimental, verificar o teste de desenvolvimento ao atualizar plugins. Consulte a [documentação do Vite](https://vite.dev/blog/announcing-vite8-1).

A medição de 01/12/2026 registrou o evento de renderização `ready-to-show` em aproximadamente 1,4 segundo com compilação em cache; ela não confirmou que a janela estava visível no Windows. Em 02/12/2026, foi corrigido `windowsHide: true` aplicado indevidamente ao Electron: o inicializador agora usa `windowsHide: false` para a aplicação interativa. A instância que estava carregada e oculta foi exibida sem encerrá-la. O teste `desktop-window.spec.ts` inicia o Electron pelo inicializador real e verifica a janela nativa com `IsWindowVisible`, usando perfil temporário e sem chamadas ao banco. Helpers de fundo continuam ocultos.

O desenvolvimento não imprime logs de rotina de configuração, URL, tempos ou eventos internos da janela/backend. Erros continuam sendo informados. O teste com Vite real verifica estilos/Tailwind e Fast Refresh preservando os campos digitados; isso é independente da verificação de visibilidade nativa. Tempos variam com hardware/cache/rede; fontes do processo principal alteradas ainda exigem compilação.

O inicializador registra a disponibilidade do seu túnel em `.cache/backend-connections/<sessao>.json`, sem credenciais. O processo principal aguarda esse estado antes das chamadas da Nav, inclusive se o usuário entrar antes da conexão. Arquivos ausentes, inválidos, conexão interrompida ou espera superior a 15 segundos recusam a chamada. Encerrar remove somente o marcador e os processos da própria execução. Configuração pública e SQL gerados não são regravados quando o conteúdo não mudou.

Validação específica: `npm run build`, `npm run test:core` e `npx playwright test dev-startup.spec.ts desktop-window.spec.ts`. O teste de desenvolvimento usa uma cópia temporária das fontes para exercitar Fast Refresh sem editar o projeto ou criar registros no banco.

Para validar e abrir o build local:

```powershell
npm run build
npm start
```

Esse build gera os arquivos executados pelo Electron instalado como dependência. Instalador, assinatura e atualização automática pertencem a uma etapa posterior.

## Configuração do login

O script de configuração lê o `.env.local` já existente na raiz do repositório e seleciona apenas:

- `SUPABASE_URL`, ou `SUPABASE_DATABASE_URL` se contiver a URL HTTPS do projeto ou sua entrada `/rest/v1`.
- `SUPABASE_PUBLISHABLE_KEY`, no formato `sb_publishable_`.

A configuração pública selecionada fica em `.generated/public-config.json`, ignorado pelo Git. A conexão PostgreSQL, chaves secretas do Supabase e credenciais Backblaze não são incluídas. O exemplo de variáveis está em [.env.example](.env.example).

O login utiliza uma conta já existente no Supabase Auth. O acesso exige um perfil ativo em `users.users` e papel ativo. A RPC `users.get_my_profile()` carrega o contexto da própria sessão antes de abrir Início. Criação administrativa de contas, redefinição de senha e MFA não foram implementadas neste recorte. O formulário apresenta “Solicitar redefinição de senha”. Por enquanto, essa ação abre um aviso para contatar os responsáveis pela gestão de usuários. A proposta futura de requisição por e-mail, notificação administrativa e senha temporária está [documentada nas decisões do projeto](../docs/application/02-perguntas-e-decisoes.md#gestão-de-acesso-e-solicitação-de-atualização-de-senha).

A autenticação acontece no processo principal. A interface recebe identificador e e-mail da conta mais o contexto validado do perfil (nome, unidade, setor, papel e permissões); tokens ficam em memória no processo principal e não são persistidos em SQLite, localStorage ou arquivos. Fechar completamente o aplicativo encerra a sessão local. Persistência segura de sessão será uma decisão posterior.

## Organização

| Pasta | Responsabilidade |
| --- | --- |
| `src` | Interface React e estilos |
| `src/design-system` | Tokens semânticos, temas e componentes básicos compartilhados |
| `src/ambient` | Geometria e renderização do cubo 3D |
| `src/feedback` | Preferências de movimento e som, síntese dos sinais sonoros |
| `src/components` | Barra de janela, ícones e integração do cubo com React |
| `electron` | Janela, autenticação e ponte restrita do preload |
| `electron/database` | SQLite por conta em worker, com bootstrap pelo espelho estrutural |
| `electron/agent` | Harness com contrato de provedor, ferramentas e autorização |
| `shared` | Contratos tipados entre interface e processo principal |
| `scripts` | Configuração pública, desenvolvimento, setup e verificação do build |
| `tests` | Testes do login executados no Electron |

O processo principal usa TypeScript em arquivos `.cts`, compilados para CommonJS (`.cjs`), para compatibilidade de inicialização e testes no Electron. A interface mantém módulos ESM pelo Vite.

A interface não expõe IPC genérico nem Node.js. A janela bloqueia navegação e novas janelas, mantendo a futura automação de tribunais separada do ambiente do login.

## Identidade e comportamento

O ícone nativo reutiliza a silhueta do cubo em um selo grafite, sem efeitos, e fica em `assets/app-icon.svg`, `app-icon.png` e `app-icon.ico`. O ICO reúne nove resoluções de 16 a 256 px para o Windows; o PNG tem 512 px. `BrowserWindow.icon` usa esse recurso na janela, e o Windows recebe também o identificador estável `br.com.next.desktop` e a propriedade de ícone da barra de tarefas. Funciona no modo dev e no build local; uma janela já aberta precisa ser reiniciada para receber a alteração. O futuro empacotador deverá incluir esses assets e configurar o ícone do executável/instalador separadamente.


Next é apresentado com a silhueta monocromática de um cubo. No login, a barra contém marca, troca de tema e controles de minimizar, maximizar/restaurar e fechar. Após entrar, o sino acompanha o tema nessa mesma barra, com divisor antes dos controles nativos. Perfil e saída ficam na sidebar curta de ícones. Os controles nativos aparecem apenas quando a ponte desktop está disponível. A janela usa `frame: false`, com área de arraste e comandos validados pelo processo principal. Os cantos internos têm raio de 12 px e ficam retos ao maximizar.

O login não tem rodapé. A composição reúne o cubo e “O próximo nível da advocacia brasileira.” à esquerda, com formulário à direita, sem cartão. A ação “Solicitar redefinição de senha” mantém a orientação administrativa existente.

Os tokens de [tokens.css](src/design-system/tokens.css) centralizam cores, tipografia, espaçamentos, raios e transições. **Dark Gray** é o padrão, com ação principal em champanhe; **Dark Blue** e **Light** completam os temas. O botão de paleta alterna diretamente Dark Gray → Dark Blue → Light → Dark Gray. A preferência fica em `next.theme`; o antigo valor `dark` é interpretado como Dark Gray. A transição curva de tinta dura cerca de 820 ms e mantém os campos preenchidos. Com movimento reduzido ou sem suporte à API, a troca é imediata.

O [GlassCubeRenderer](src/ambient/GlassCubeRenderer.ts) desenha somente o cubo de vidro preto, com bordas e cantos abaulados de raio médio. As normais da malha arredondada orientam os reflexos de duas luzes virtuais discretas, concentrados nas bordas; as faces continuam escuras. Não há neurônios, partículas, conexões ou blur calculado no renderizador. A antiga base Friday permanece em `ReferenceOrbRenderer.ts` como referência histórica, fora do desenho atual.

Uma camada de layout com `backdrop-filter` cobre o cubo. A ordem é cubo em `z-index: 0`, blur em `1` e formulário/textos em `2`. A intensidade atual é `--cube-glass-blur: 4px`, centralizada nos tokens. A camada não intercepta cliques; campos, ações e textos continuam nítidos.

O conjunto gira continuamente em X, Y e Z. A velocidade de referência é 0,035 rad/s, com razões de 1, √2 e √3 entre os períodos, evitando um ciclo curto conjunto. Não há reinício de fase ao completar uma volta, trocar tema, redimensionar ou mudar o estado do login. A projeção reserva espaço para as diagonais em todas as orientações. Movimento reduzido mantém o desenho estático; ocultar a janela suspende a animação e a retomada preserva a orientação.

A renderização usa WebGL 2 com malha reutilizada de 1.200 triângulos, limite de DPR 1,5 e de 1,8 milhão de pixels. Sua preparação é agendada após o primeiro quadro da interface, para priorizar o formulário. O cálculo quadrático das conexões de 1.400 pontos e o canvas auxiliar de blur foram removidos. Quando WebGL 2 não está disponível, a silhueta SVG substitui o cubo e o login continua utilizável.

O contrato visual continua aceitando `idle`, `attentive`, `thinking`, `acting`, `success` e `error`. Os eventos reais do login alimentam o estado; sucesso e erro ajustam discretamente a cor dos reflexos. O cubo não representa um modelo de IA conectado nem recebe senhas ou registros.

A densidade acompanha largura e altura por CSS, sem alterar o zoom do usuário. O formulário ocupa até 410 px; campos variam entre 40 e 52 px e ganham área de toque em dispositivos com ponteiro impreciso. Abaixo de 700 px, a composição passa para uma coluna. Em alturas pequenas, o cubo e os textos de apoio cedem espaço ao acesso. Se ampliação de texto, zoom ou mensagens exigirem espaço adicional, há rolagem interna sem bloquear campos e ações.

A abertura da janela respeita a área útil e a escala do monitor, com tamanho máximo inicial de 1120 × 740 e mínimo de 560 × 420, limitado pelo monitor. Os testes também liberam dimensões menores para conferir o layout de 320 × 640 até 1920 × 1080, incluindo 1360 × 760, e uma janela sem preload para verificar a ausência de controles nativos. Isso valida a interface compartilhável; `next-web-app` e `next-mobile-app` continuam reservados, e não há autenticação web implementada neste recorte.

Mensagens, foco, envio e confirmação mantêm os estados e a ajuda acessível. Os efeitos sonoros continuam locais e respeitam a preferência `next.sound`; os controles de som e saída foram removidos da topbar por solicitação do usuário. Falhas de áudio não impedem autenticação.

## Pós-login: Início e Nav

O Início usa a [composição contínua do Nav](../docs/application/08-nav-e-conversas.md), com texto nítido e cubo desfocado ao fundo. Na revisão de 01/12/2026, a topbar de abas foi removida e substituída por sidebar flutuante de ícones de 44 px, com raio de 16 px e afastada das bordas. Ela contém Início e, na base, perfil acima de saída. Sair da conta sempre usa vermelho `#C33E54` e ícone branco, encerra a sessão pelo processo principal e descarta o estado da conta.

Notificações e tema ficam na única barra superior, separados por divisor sutil dos controles nativos. Perfil consulta o contexto já carregado; notificações ainda não estão conectadas. O login mantém tema e controles da janela, sem sino. A navegação não tem ícones de som.

No Nav, o cubo recebe blur de 18 px e opacidade de 10% nos temas escuros, 4,5% no Light. A camada preta independente usa 12% nos escuros e 2% no claro. O texto discreto do Light é `#4C6070`. As cores principais continuam nos tokens existentes; a decoração não compete com a leitura. O cubo do login preserva seu tratamento separado.

O painel de conversas inicia recolhido em todas as resoluções. Abertura/fechamento usam 280 ms, preservam os componentes e respeitam movimento reduzido. Fechado, o conteúdo fica inerte e fora da árvore acessível. Em telas menores que 900 px, abre como diálogo com foco contido, Escape e retorno de foco; criar/selecionar conversa libera a área principal.

O corpo usa 13–14 px; o compositor cresce até `min(160px, 24dvh)` e depois rola. O histórico tem área independente. Nav / Visão geral preserva conversa e rascunho; Visão geral mantém apenas a saudação. Não há calendário, timeline ou tarefas fictícios.

`src/components/nav` e `shared/nav-workspace.ts` mantêm conversas/pastas apenas em memória por sessão. Enviar registra o texto do usuário e informa que o Nav ainda não está conectado. Recarregar/sair descarta esse estado. Não há persistência de chats ou provedor de IA conectado. Perfil ausente/inativo continua impedindo acesso. Veja [navegação atual](../docs/application/04-inicio-e-navegacao.md).

## Verificar

```powershell
npm run typecheck
npm test
```

Os testes usam um servidor local que simula respostas de autenticação. Exercitam validação, mostrar e ocultar senha, ajuda, autenticação, saída, credenciais recusadas, isolamento dos tokens, tamanhos de janela, temas, movimento reduzido e controles próprios. Também comparam quadros da animação, verificam pausa e retomada por visibilidade, processamento durante a resposta e inicialização do áudio após interação. A comparação de quadros usa relógio controlado e simula a visibilidade no documento; não é uma medição de fluidez no hardware do colaborador. O áudio das janelas de teste fica silenciado. Não criam usuários nem usam senhas reais.

O build verifica se valores privados do `.env.local` foram incluídos por acidente nos arquivos gerados. Prévias visuais produzidas pelos testes ficam em `.cache/screenshots`.

Validação do checkpoint anterior em 30/11/2026: build, dezenove testes de núcleo e vinte e um testes de interface passaram no Windows. O login usa respostas locais simuladas nos testes; a autenticação real foi confirmada pelo usuário em etapa anterior. A cobertura atual inclui 1360 × 760, telas estreitas, zoom de 200%, validação, temas, pixels efetivamente desenhados pelo WebGL, movimento reduzido, barra e uma janela sem ponte desktop. No incremento do Nav, o build e os 24 testes de núcleo passaram; os 23 cenários de interface foram conferidos, incluindo organização em pastas, preservação de rascunho entre visualizações/temas, limpeza ao sair, escrita longa limitada, rolagem independente, 1360 × 760 até 320 × 640 e diálogo de conversas com teclado em telas estreitas. O cache de desenvolvimento foi conferido com compilação real, alterações de fonte, saídas apagadas/modificadas e erros de tipo que devem impedir a abertura. A execução automatizada do Electron precisou ocorrer fora do sandbox do ambiente de desenvolvimento, mantendo o sandbox da janela do aplicativo habilitado.

Validação da revisão de 01/12/2026: build, 20 testes de núcleo e 25 cenários de interface passaram. Os cenários afetados pelo refinamento da sidebar flutuante também passaram após a alteração. A cobertura inclui contraste de leitura sobre os extremos possíveis da camada do cubo nos três temas, saída vermelha/branca, ausência de contorno externo, sidebar sobreposta e arredondada, 1360 × 760 até 320 × 640, painel inicialmente fechado, animação e movimento reduzido. As prévias reais estão em `.cache/screenshots/nav-sidebar-*.png`.

## Configurações e integrações

A engrenagem da sidebar fica abaixo do perfil e abre `#/configuracoes/usuarios`. A página lista metadados e permite criar, editar, inativar/reativar e excluir secrets. O valor salvo não é recuperado: editar começa vazio e mantém a credencial quando nenhum valor novo é enviado. Cancelar descarta a edição sem chamar o serviço. Sair da página desmonta o formulário; a conversa do Início permanece montada e preservada.

As operações passam por canais específicos do preload, revalidação do perfil no processo principal e RPCs de `integrations`, com admin ativo conferido também no banco. A ponte filtra as respostas para ID, nome, estado e última alteração; mensagens brutas do banco não são enviadas ao renderer. A página não guarda credenciais em localStorage ou SQLite. Os novos valores transitam somente para o Vault.

As seis RPCs e o audit automático foram aplicados e conferidos no Supabase em 01/12/2026. [Estrutura e operações](../docs/database/supabase/integrations/readme.md). A rotação e a exclusão são revertidas se o evento obrigatório falha. O audit inicial cobre movimentações de secrets, com eventos imutáveis; coleta geral de erros, outros schemas e gastos continua pendente.

A linha inferior da barra da janela foi removida. Botões de ação usam raio de 12 px; controles maiores, 16 px. Alterações na ponte/preload exigem reiniciar o processo `npm run dev`; apenas recarregar a interface não atualiza os handlers do processo principal.

Verificações deste incremento: build, 22 testes de núcleo e 27 cenários de interface passaram. Os testes de configurações foram repetidos após o ajuste de Cancelar, com prévias de 1360 × 760 até 320 × 640. O ensaio com Vault real foi revertido, sem registros fictícios persistidos. A API anônima foi recusada com HTTP 401/42501.

## Base local e harness

A infraestrutura local permite persistir rascunhos em SQLite por conta autenticada, em worker, com log textual por gravação. Ela não adiciona um painel à página Início. A interface não informa o identificador da conta nem recebe acesso a SQL. Mudança ou encerramento da sessão fecha os workers; respostas pendentes são verificadas novamente contra a sessão atual. O serviço de rascunho não é enviado a um provedor nem sincronizado com Supabase; seu formulário provisório foi removido do pós-login. A conta e o perfil são revalidados antes de acessar esse serviço.

O harness utiliza os contratos de [agent.ts](shared/agent.ts), independentes de OpenAI e Anthropic. Ele seleciona ferramentas autorizadas, revalida a permissão antes de executar, limita etapas e chamadas, acompanha cancelamento e impede repetir um identificador de operação com argumentos diferentes. Os testes usam provedores simulados somente para verificar o contrato e as regras. Esse harness é a base legada de contratos. A execução atual usa next-backend, LangGraph e OpenAI Responses API; a Nav já recebe respostas reais por uma ponte específica do Electron, com autorização no backend.

As estruturas ficam em [docs/database](../docs/database/readme.md). Em 30/11/2026, o usuário corrigiu o formato esperado para SQLs de criação legíveis por categoria, sem dumps brutos ou migrations permanentes. A [skill do repositório](../docs/skills/next-database-mirrors/SKILL.md) foi atualizada; a instalação global não foi alterada. O [schema users](../docs/database/supabase/users/readme.md) foi recriado em transação no Supabase PostgreSQL 17.12, com onze tabelas, cinco funções e 22 triggers; os sete SQLs de criação foram conferidos. A conta Auth foi preservada e o perfil administrador solicitado foi configurado. Os dados antigos de `users` não foram migrados e suas cópias não foram mantidas. O desktop agora carrega o próprio perfil e os códigos de permissões via RPC restrita; telas de administração e operações corporativas ainda são incrementos futuros. A função legada `public.count_records` permaneceu intacta, mas depende de views antigas removidas e precisa de revisão separada.

Os comandos abaixo são exportadores legados: continuam escrevendo arquivos no formato anterior e podem sobrescrever os SQLs de destino. Não usá-los como geradores do novo modelo; sua adaptação não integra esta revisão documental.

```powershell
npm run db:snapshot -- sqlite "CAMINHO_DO_BANCO_EXISTENTE.sqlite"
npm run db:snapshot -- supabase
```

Os espelhos seguem uma pasta por schema e arquivos numerados: `01_<schema>_tables.sql`, `02_<schema>_views.sql`, `03_<schema>_functions.sql`, `04_<schema>_triggers.sql`, `05_<schema>_rls.sql`, `06_<schema>_grants.sql` e `07_<schema>_reference_data.sql`. No SQLite e na extração antiga de public, `reference_data` permanece sem registros. Em geo, ele contém os cadastros públicos do IBGE explicitamente autorizados, sem CEPs ou dados pessoais. O build reúne os arquivos do schema SQLite `main` em `.generated/sqlite-schema.sql`, usado somente para inicializar bancos novos. Não o reaplica sobre bancos existentes nem tenta inferir atualizações destrutivas.

## Base geográfica

O [schema geo](../docs/database/supabase/geo/readme.md) foi criado no Supabase com 27 UFs e 5.571 cidades da base municipal oficial. O módulo `scripts/database/geo-source.mjs` consulta o IBGE, valida códigos e vínculos e gera a carga de referência sem credenciais ou gravação direta no banco. Os testes cobrem duplicidades, homônimos, UF divergente e cidades novas sem a hierarquia antiga. Não existe rotina periódica ou sincronização de escrita implementada.

O fluxo de CEP usará ViaCEP sob demanda e localizará a cidade pelo código IBGE. A integração na interface e a exposição de geo na Data API ainda estão pendentes.

## Próximas partes

Administração de perfis/permissões, sincronização de conteúdo, acesso aos arquivos Backblaze e ferramentas de automação continuam como incrementos separados. O histórico da Nav já persiste no Supabase; a integração atual está descrita abaixo. A base de fluxos e agentes reutilizáveis continua documentada em [fluxos](../docs/flows/readme.md) e [harness](../docs/harness/readme.md).


## Tabelas e filtros por demanda

Configurações registra páginas separadas por rota/aba e importação lazy; Integrações só consulta dados ao ser aberta. `src/components/data` fornece `DataTable`, `useInfiniteData`, `TableFilters` e `SearchableSelect`, sem dependência de integrações. Cada página informa suas colunas, carregador e filtros.

A tabela consulta 100 registros por vez com cursor UUID; rolar busca o próximo lote, preservando os anteriores. Falha mantém as linhas já carregadas e oferece tentar novamente. O filtro fica imediatamente à esquerda de adicionar (+), abre inputs pesquisáveis e só busca opções ao abrir/digitar: 50 por vez, mais 50 ao rolar. Busca usa debounce e invalidação das respostas antigas; trocar filtro reinicia os dados e descarta páginas pendentes. Vazio corresponde a NULL; limpar significa nenhuma condição.

O painel se reposiciona para caber na janela, tem teclado/ARIA e mantém a tabela rolável em telas estreitas. As consultas usam a view privada `integrations.secrets_overview`, por RPC administrativa, sem ler valores salvos do Vault. Os limites também são impostos no banco e na ponte. [Contrato e componentes](../docs/application/09-tabelas-e-filtros.md).

Validação da paginação: build e 24 testes de núcleo passaram; cinco cenários de interface afetados foram conferidos, incluindo operações, restrição de papel, lotes 100/50, falha e nova tentativa, busca concorrente, NULL, filtros, teclado e os três temas, em 1360 × 760 até 320 × 640. Prévias em `.cache/screenshots/settings-table-*.png`. Os componentes reutilizáveis usam limites de `shared/pagination.ts` e recusam páginas maiores ou cursores sem avanço.


## Revisão visual e acesso memorizado

O [contrato atualizado](../docs/application/10-componentes-visuais-e-acesso.md) centraliza `ApplicationShell`, `Modal` e estilos de uma única superfície. Tipografia Segoe UI regular, texto neutro sem verde, modais de edição com corpo de uma coluna e header/footer compactos. O cubo do Nav fica visível com blur de 12 px, opacidade de 70% nos escuros e 24% no claro; seu véu fica localizado, preservando o fundo comum com a barra.

Seleções de filtro ficam em rascunho até Aplicar. O botão só habilita quando há alteração. Limpar também remove imediatamente as condições da tabela. As opções abrem sobrepostas em portal com até seis linhas e rolagem interna. Lotes do banco permanecem 100/50.

A opção Memorizar usuário e senha usa `electron/login-memory.cts` e a API assíncrona safeStorage. Só armazena após login/perfil válidos, em arquivo criptografado na pasta userData. O renderer recebe e-mail e estado de disponibilidade, nunca a senha salva; não há sessão automática, tokens persistidos ou gravação em SQLite/localStorage. Desmarcar remove o arquivo. Mudanças do processo principal/preload exigem encerrar e iniciar `npm run dev` novamente.

Validação desta revisão: build, 24 testes de núcleo e 32 cenários de interface conferidos. A compactação do login foi corrigida após a primeira rodada, e os cenários afetados passaram novamente. A cobertura inclui acesso memorizado após reinício real, remoção do arquivo, ausência de senha no retorno IPC, contraste real nos três temas, modal e foco, limites de opções sobrepostas e Aplicar/Limpar. Prévias em `.cache/screenshots/*corrected-*.png` e `settings-table-*.png`.

Refinamento de botões: rounded-full global (9999 px), ações de ícone circulares e texto em pílula. No Light, ação principal #2563EB, hover/acentos #1D4ED8 e texto branco; foco e seleção seguem esse azul. Substitui os raios 12/16 px dos botões e a cor principal anterior.


## Cadastro de várias secrets

O [fluxo aprovado](../docs/application/11-secrets-em-conjunto.md) cria uma integração e suas credenciais em um modal. `SecretBatchFields` permite acrescentar/remover blocos Nome + Valor; o grupo é informado uma vez. `create_secret_batch` valida 1–100 entradas e grava integração, secrets no Vault e audit em uma transação. Falha preserva o formulário e não deixa registros parciais. A listagem inclui a integração e continua paginada em 100/50. Edição e status continuam por secret; exclusão da última remove também o cadastro vazio, com auditoria.

Os dados anteriores sem vínculo permanecem intactos. A tabela nova e a FK seguem os metadados universais e RLS. A ponte valida entrada e associação dos summaries e não retorna valores. Sem tabelas por provedor ou referências guardadas em JSON. JSONB aparece apenas no argumento/retorno da RPC.

Exemplo: integração Backblaze, secrets key_id e application_key. O bucket next-system fica na constante de backend `electron/integrations/backblaze-config.cts`; não é enviado ao renderer. O executor do serviço de arquivos ainda não foi conectado. Alterações no preload/main requerem reiniciar npm run dev.

Validação do cadastro em conjunto: build, 26 testes de núcleo e seis cenários de interface afetados passaram. Ensaios no Supabase foram revertidos, incluindo falha no segundo item, autoria/audit, unicidade de nomes ativos, inativação/reativação e rollback de rotação recusada. A RPC está aplicada e o acesso anônimo foi negado com HTTP 401/42501. Prévias reais de criação e listagem do exemplo Backblaze em `.cache/screenshots/backblaze-secrets-*.png`, com dados fictícios.


## Modal fixo e rascunhos de secrets

Após o checkpoint local `fe746cf`, o modal usa dimensões fixas por variante: 440×600 px no cadastro e 440×360 px nos compactos, sempre limitadas à viewport. A quantidade de itens não desloca o diálogo ou seu footer. Lista e corpo usam rolagem interna quando necessário.

`SecretBatchFields` mantém um único formulário e uma lista compacta de rascunhos, mostrando apenas nomes e ações de editar/remover. Adicionar à lista não chama RPC; limpa o formulário para outro item. Editar mantém o valor digitado apenas no estado da sessão. Salvar inclui toda a lista e um preenchimento ativo completo, ignorando o campo novo vazio. Dados parciais/repetidos são recusados; Cancelar/Escape descarta tudo. Não houve mudança de contrato da ponte, SQL ou banco nesta revisão.

Validação do refinamento: build e seis cenários afetados de interface passaram. Diálogo e footer mantiveram dimensões/posição com seis rascunhos; lista com rolagem interna, edição/remoção local, cancelamento e criação atômica preservados. Telas de 1360×760 até 320×640 verificadas. Prévias em `.cache/screenshots/*drafts*.png`.


## Experiência de campos no modal Secrets

Após o checkpoint local `fe859f0`, o modal usa título Secrets e ação final Salvar. Os captions externos e o subtítulo de preenchimento foram removidos. `FormInput` centraliza rótulo HTML acessível e placeholder visual discreto: o input inicia vazio, a indicação some ao digitar e não é enviada na gravação. O componente mantém os atributos e refs nativos. A lista vazia fica sem instrução redundante, e o tamanho fixo continua igual.

A experiência foi aplicada inicialmente à criação/edição de secrets. Prévias em `.cache/screenshots/modal-placeholders-*.png` e `backblaze-placeholders-light.png`, com dados fictícios.

Verificação do experimento: build e seis cenários afetados de interface validados. O teste de rolagem usa doze itens porque a redução de títulos liberou espaço para seis sem rolar. Diálogo e footer mantiveram posição/dimensões; placeholders foram conferidos como indicação visual, com value vazio antes da digitação e payload apenas com dados informados.


## Atualização local de linhas e sinalização

`DataTable` centraliza alinhamento (primeira coluna à esquerda; demais ao centro) e animações de entrada/deslocamento; `TableRowActions` organiza ações e `IconButton` fornece os hovers azul/branco e vermelho/branco. `StatusChip` usa verde para ativo e cinza para inativo. O azul principal do Light permanece igual.

`useInfiniteData.upsert/remove` reconcilia as respostas das mutações com as linhas existentes, mantém cursor/rolagem e os filtros, deduplica as próximas páginas e sobrepõe mudanças locais às respostas em andamento. Não há reload após cada CRUD. Novas linhas entram no início, com movimento discreto e respeito a movimento reduzido; feedback não desloca o conteúdo da página.

Filtros agora oferecem Integração, Nome e Status com rótulos discretos no campo. Integração consulta por UUID e Vazio significa associação NULL; há defaults nas novas condições da RPC para aceitar clientes anteriores. A ampliação foi aplicada e conferida no Supabase, sem mudar tabelas, credenciais ou permissões. Modais e popovers mantêm presença por 180 ms na saída; diálogo conserva conteúdo e tamanho fixo, bloqueia interação e devolve foco ao fechar.

A [escala de fontes atual](../docs/application/10-componentes-visuais-e-acesso.md) documenta os tamanhos encontrados no CSS, incluindo variações compactas e de toque. As regras dos componentes ficam em [tabelas e filtros](../docs/application/09-tabelas-e-filtros.md).

Validação desta revisão: build e 26 testes de núcleo passaram; oito cenários direcionados de interface confirmaram paginação 100/50, três temas/telas compactas, Backblaze, identidade das linhas, ausência de reload no CRUD, filtros ativos, criação concorrente, deduplicação, entrada/saída e foco dos overlays, movimento reduzido e filtro de integração/NULL. SQLs correspondem às funções aplicadas; permissões administrativas, duas tabelas, uma view, dez funções e RLS preservados. Prévias reais com dados fictícios: `.cache/screenshots/table-local-chips-light.png` e `filters-integration-minimal.png`.


## Densidade e tipografia centralizadas

A interface usa Tailwind CSS 4, integrado ao Vite e aos tokens da aplicação. `src/design-system/density.css` define os papéis tipográficos e as medidas comuns; componentes usam esses tokens, junto às cores e raios de `tokens.css`. Em viewport até 1366 px de largura ou 768 px de altura, a escala é 15 px para títulos, 12 px para subtítulos e 10 px para os demais textos, incluindo login, Nav, configurações, tabelas, filtros e formulários.

A mesma condição compacta alturas, margens, linhas e ações. A escala normal volta ao aumentar ambas as dimensões, preservando rascunhos e seleções. Não há zoom forçado ou regras diferentes por tema. Opções calculam geometria pelos tokens (28 px e seis linhas no compacto); o modal continua com tamanho fixo. [Contrato visual atualizado](../docs/application/10-componentes-visuais-e-acesso.md).

Validação da densidade: build e seis cenários direcionados de interface passaram, incluindo login em oito resoluções, redimensionamento por largura/altura, retorno à escala normal, três temas, preservação de rascunhos/formulários, modais fixos com doze itens, opções sobrepostas com seis linhas, zoom de 200% e controles da janela. Prévias reais em `.cache/screenshots/*density*.png`.


## Tailwind e login

Tailwind CSS e @tailwindcss/vite 4.3.5 estão fixados no manifesto e lockfile. O Vite compila as classes localmente. `design-system/tailwind.css` mapeia as cores/fontes existentes com @theme inline e limita a detecção de classes a src; o reset anterior continua e CSS específico fica na camada components. Espaçamento base de 4 px preserva as medidas ao usar raiz compacta de 10 px.

A composição já é usada por Button, IconButton, FormInput, ApplicationShell, tabela/ações, Modal, filtros e chips de status. Variantes reaproveitam @apply/@reference, os três temas e a escala 15/12/10. O cubo e as animações continuam nos estilos próprios. Novos componentes devem seguir os aliases semânticos, sem repetir cores ou tamanhos de fonte nas páginas.

A frase do login não contém quebra forçada: ocupa uma linha em 1360×760 e adapta naturalmente em outras dimensões. O rótulo Entrar fica centralizado independentemente da seta à direita. [Contrato e fontes oficiais](../docs/application/10-componentes-visuais-e-acesso.md).

Validação do Tailwind: build, 26 testes de núcleo e sete cenários direcionados de interface passaram. Conferidos temas, frase em uma linha em 1360×760, centro geométrico do rótulo Entrar, largura compacta de 340 px, resoluções de 1920×1080 a 320×640, zoom de 200%, modais/filtros animados, rascunhos Backblaze e atualização local das linhas. As três verificações de login/densidade passaram novamente após centralizar a largura do formulário. Prévias reais em `.cache/screenshots/login-tailwind-*-1360x760.png`.

Edição de secrets usa a variante global Modal short: altura fixa 320 px na escala normal e 256 px na compacta, largura 440 px limitada à viewport. Apenas a edição usa essa variante; cadastro preserva a lista e suas dimensões. O campo vazio continua preservando a chave no Vault.

## Usuarios em Configuracoes - 02/12/2026

A rota #/configuracoes/usuarios e importada sob demanda, ao lado de Integracoes, reutilizando ApplicationShell, DataTable/TableRowActions, TableFilters/SearchableSelect, Modal, FormInput/IconButton, StatusChip e useInfiniteData. Lista ate 100 por chamada, opcoes ate 20, Vazio corresponde a NULL e Aplicar/Limpar seguem o contrato global. Cadastro/edicao usam a variante form: 440 px de largura e altura fixa 560 px normal/460 px compacta, limitada a viewport, com uma coluna e scroll interno. Seletores no modal criam o portal dentro do dialog, preservando a camada superior e o foco.

O desktop chama as RPCs users diretamente pela sessao Supabase no processo principal. Nao depende da VPS para CRUD de perfis e nao envia conexao privilegiada/tokens ao renderer. Cada operacao revalida perfil administrativo; banco confere admin ativo e restringe argumentos/retornos. Alteracoes reconciliam somente as linhas afetadas e preservam cursores/filtros.

Este recorte cadastra perfis, preservando o vinculo Auth existente; nao cria contas/senhas ou vinculos Auth automaticamente. Novos perfis nao ganham login por terem sido cadastrados. E-mail de perfil ja vinculado deve corresponder ao Auth. Salarios/contas/Pix, gestao de catalogos e acessos de RH/gestores continuam em seus recortes proprios.

Inativacao/reativacao segue metadados universais. Hard delete exige admin e confirmacao, preserva FKs RESTRICT e gera audit na mesma transacao. O ultimo admin ativo com Auth nao pode ser inativado/excluido/rebaixado. RPCs e SQLs conferidos estao em docs/database/supabase/users.

Validacao: build, 38 testes de nucleo e quatro cenarios Electron (CRUD sem reload/identidade das linhas, limites 100/50 e filtros aplicados, recusa sem admin, temas/densidade/modal fixo). O banco passou por 41 conferencias com rollback de perfis/eventos sinteticos; nenhum cadastro ficticio foi persistido. Comando manual autorizado: node tests/database/check-users.mjs, requer next-backend compilado e a conexao administrativa existente na raiz. Imagens de interface com fixtures locais em .cache/screenshots/users-*.png.

A base de informacoes para os agentes e seu nome permanecem para discussao posterior; nao houve criacao de schema de conhecimento, indice vetorial ou nova integracao da Nav neste recorte. Reinicie npm run dev para carregar a ponte Electron atualizada.

## Refinamento de Usuarios - 02/12/2026

Usuarios e a primeira aba de Configuracoes e a rota padrao da engrenagem. Tabela: Nome, E-mail corporativo (coluna propria por correcao do usuario), Setor, Unidade, Papel, Status e Acoes. Modal conserva tamanho fixo, agrupando Dados do usuario e Vinculo profissional. Criacao/edicao administrativas mostram nome, CPF, e-mail profissional, setor, unidade, papel e flags. Flags ficam na mesma linha, lider a esquerda e gestor a direita.

Seletores globais usam lotes de 20, seis linhas completas e popover nativo para escapar de recortes do dialog/scroll. Foco unico no contorno externo do combobox, sem borda/outline adicional no input interno. Regras e SQLs foram atualizados no Supabase.

CEP tem IconButton de pesquisa; main consulta somente o endpoint ViaCEP permitido e resolve a cidade oficial por IBGE e UF na RPC administrativa users.resolve_postal_city. Preenchimento manual e consultas antigas sao preservados/descartados conforme a identidade atual do formulario; numero/complemento nao sao substituidos pela consulta. Nenhum catalogo de CEPs e criado. Alteracao da ponte requer reiniciar npm run dev.

Os demais dados pessoais, endereco, contrato, cargo, salarios, contas bancarias e Pix pertencem a futura gestao de RH, conforme o recorte administrativo confirmado. O modal nao consulta nem reenvia esses campos; save_user atualiza somente as oito colunas iniciais, preservando os demais dados no banco.

Validacao do refinamento: build e 40 testes de nucleo passaram; cinco cenarios de Usuarios confirmaram CRUD, filtros 100/20, permissao, temas/densidade, agrupamento, borda unica, seis linhas completas, flags lado a lado, data brasileira convertida para ISO e CEP sem sobrescrever edicao manual. Consulta publica ViaCEP e resolucao real IBGE/UF foram conferidas sem criar registros de CEP.

## Abertura de modais - 02/12/2026

Diagnostico em janela Electron visivel: a abertura de criacao de usuario nao faz consultas, e nao foi reproduzida espera prolongada. Medicoes locais com fontes de teste: no build, dialog aberto em 5-12 ms; no dev, 16-37 ms. Essas medicoes separam clique/abertura de conclusao da animacao de 180 ms e nao representam latencia real do Supabase.

Modal global usa useLayoutEffect para abrir/focar antes da pintura, preservando tamanho fixo e animacoes de saida. Edicao de usuario abre o mesmo modal imediatamente com UserFormSkeleton; Salvar fica bloqueado ate receber o detalhe. Cancelar/Escape continuam disponiveis durante leitura. Respostas de uma abertura cancelada/antiga nao reabrem o modal nem sobrescrevem um novo rascunho.

A ponte users deixou de consultar get_my_profile antes de cada RPC de gestao. Os contratos users revalidam identidade e admin ativos no PostgreSQL em cada chamada; nao houve relaxamento de grants ou cache de dados pessoais. A ponte preserva verificacao de sessao, argumentos e retornos; uma recusa 42501 atualiza o perfil, e alteracoes do proprio usuario continuam atualizando o contexto.

Verificacao: build, 41 testes de nucleo e cenarios de janela visivel, leitura lenta (1,6 s), cancelamento e rascunho novo. Medicao de performance fica em anexo do teste, sem logs adicionais na inicializacao/aplicacao. Mudanca de ponte exige reiniciar npm run dev.


## Cadastro inicial administrativo - 02/12/2026

Criacao e edicao em Configuracoes usam somente nome, CPF, e-mail profissional, setor, unidade, papel, lider de setor e gestor de unidade. O conjunto e validado na ponte e em get_user/save_user; campos adicionais sao recusados. Outros dados continuam nas tabelas existentes para o RH, sem serem apagados ou sobrescritos ao salvar aqui. A base de datas/CEP permanece disponivel para essas futuras telas, fora deste modal.

Validacao desta revisao: build, cinco testes de contrato/datas/CEP, tres cenarios Electron (CRUD sem reload, temas/densidade e formulario minimo com preservacao de RH) e 48 conferencias de banco com rollback. RPCs aplicadas preservando grants e registros existentes. Reinicie o desktop para carregar o contrato atualizado da ponte.


## Skeletons globais e modal de usuarios menor - 02/12/2026

Skeleton/SkeletonGroup centralizam formas, animacao sutil por tema, movimento reduzido e anuncio acessivel sem texto avulso visivel. DataSkeleton compoe linhas de tabela, status, acoes, opcoes e paginas lazy. DataTable usa 20 linhas de skeleton inicialmente e ao paginar; os registros existentes permanecem montados. SearchableSelect preserva Vazio, a altura de seis linhas e as opcoes ja recebidas enquanto carrega mais.

UserFormSkeleton reproduz exatamente o formulario inicial na edicao: seis campos e duas flags, sem controles interativos ficticios. A nova variante global Modal form tem 560 px normal/460 px compacta e largura 440 px; carregamento e formulario mantem a mesma geometria, com cancelamento disponivel. Criacao continua imediata/local, com skeleton nas consultas dos seletores. Aberturas usam o feedback tap existente. Usuarios nao repete o titulo e a descricao abaixo da aba.

Validacao desta revisao: build sem avisos de CSS e oito cenarios Electron aprovados. Conferidos modal de 460/560 px sem scroll nas resolucoes verificadas, alinhamento entre skeleton e campos carregados, cancelamento de leitura com resposta atrasada, fallback lazy real, skeletons na paginacao de tabela/opcoes sem desmontar registros, movimento reduzido, CRUD sem reload, recuperacao de falhas e animacoes/foco globais.

CPF no formulario administrativo: mascara visual 000.000.000-00, teclado numerico e tratamento de colagem. Estado/enviados usam ate onze digitos; placeholder continua CPF. Build e cenario Electron de cadastro/edicao e preservacao de RH conferidos.

Revisao de Configuracoes e Nav: todas as abas usam o afastamento comum definido em SettingsPage, sem titulo/descricao repetidos. Usuarios/Integracoes foram conferidos com 28 px na escala compacta. Nav solicita status com wait=true; a ponte conserva token no main e recebe conclusao por espera HTTP limitada/evento, sem timer fixo de 1,8 s. Teste Electron de envio/alternancia/historico passou com o novo consumo. Reiniciar a instancia carrega a ponte atualizada.


## Tabela estavel e tooltip global - 02/12/2026

DataTable mantem filtro/adicionar fora da area rolavel e cabecalho sticky dentro da mesma tabela das celulas. SettingsPage oferece altura delimitada com flex/min-height:0 para todas as abas, deixando apenas as linhas rolarem. O excesso horizontal fica na tabela. TableStructure e os metadados unicos em settings/table-layouts.ts alinham skeleton lazy, skeleton de consulta, dados e paginacao; gutter existe desde o inicio. E-mails ficam inteiros em uma linha, sem reticencias ou sobreposicao, com largura reservada e expansao para enderecos extensos.

Tooltip e global e nao cria wrapper de layout. IconButton, conversas e nomes de rascunhos passam a usar a dica personalizada no lugar do title nativo. Preserva refs/eventos, nomes acessiveis, mouse, foco por teclado e Escape; fica sobreposta inclusive em dialog, limitada a viewport e usando os tres temas/densidade/movimento reduzido.


Validacao: build e nove cenarios direcionados de interface aprovados nas execucoes finais (seis combinacoes de aba/resolucao, endereco extenso, tooltip e CRUD). Conferidos 1360x760, 640x760 e 1920x1080; geometria entre skeleton lazy/consulta/dados, cabecalho/toolbar fixos, rolagem e paginacao de 100, alinhamento horizontal, e-mail completo sem sobreposicao e tooltip nos tres temas com mouse/teclado/Escape dentro do dialog. As verificacoes anteriores de filtros, recuperacao de falha e atualizacao local tambem passaram. Capturas com dados sinteticos: .cache/screenshots/table-fixed-header-users.png e tooltip-global-light.png.


## Catalogos de users em Configuracoes - 02/12/2026

Abas na ordem Usuarios, Setores, Unidades, Cargos, Tipos de contratos, Papeis e Integracoes. Cargos e contratos ja eram tabelas proprias com FKs; a interface agora administra os cinco catalogos por CatalogPage, componentes globais e consultas por demanda. Tabela 100 por chamada, filtros/opcoes 20, CRUD local, status/chips, hard delete confirmado, toolbar/cabecalho fixos e 20 linhas de skeleton no inicio/paginacao/fallback.

Papeis tem somente nome, descricao e permissoes existentes. O codigo interno e gerado no PostgreSQL e recusado no payload de edicao. RolePermissions pagina atribuicoes e opcoes em 20, exibe nomes sem codigos tecnicos e envia somente deltas, preservando atribuicoes nao carregadas. Cadastro/edicao e alteracoes de vinculos sao atomicos; admin permanece com todas as permissoes. A aba de Papeis mostra descricao em vez de codigo. Os demais catalogos tambem usam somente nome/descricao.

RPCs e auditoria aplicadas no Supabase, com 84 verificacoes transacionais revertidas, 28 corpos de funcao comparados aos scripts e grants restritos conferidos. Build e 44 testes de nucleo passaram. Alteracao da ponte Electron exige reiniciar npm run dev para carregar os novos contratos; dados reais foram preservados. Documentacao: docs/database/supabase/users/readme.md e docs/application/09-tabelas-e-filtros.md.


Conferencia de interface: ordem das sete abas, CRUD dos cinco catalogos sem refazer a listagem, formulários com dimensoes fixas, Papeis somente com nome/descricao/permissoes, atribuicoes paginadas em 20 preservando as nao carregadas, filtros Aplicar/Limpar, lotes 100/20, bloqueio sem admin, navegacao estreita e 20 skeletons globais aprovados nos cenarios direcionados. Preview local com dados ficticios: .cache/screenshots/roles-permissions-light.png.


## Checkpoint e correcao de configuracoes - 02/12/2026

Checkpoint local c2b4c47 preserva o estado anterior a estas correcoes. Todos os catalogos agora usam Nome/Descricao, sem Codigo na tabela, filtro ou formulario. Code foi apagado de setores/unidades/cargos/tipos de contratos no Supabase apos autorizacao explicita; o identificador tecnico do papel permanece interno para preservar a autorizacao existente.

Criacao/edicao de Papeis compartilham a mesma estrutura, incluindo permissoes. Admin lista as permissoes efetivas como acesso completo. A primeira permissao aprovada e cadastrada e settings.manage, que habilita Configuracoes e operacoes logicas nas tres camadas. Hard delete permanece exclusivo de admin; gerentes de configuracoes nao podem atribuir o papel admin ou modificar seus cadastros. Campos de Auth e RH continuam fora do formulario inicial. Reiniciar o desktop carrega o contrato atualizado da ponte.


Validacao da correcao: build, 45 testes de nucleo e cinco cenarios Electron aprovados. Conferidos os cinco cadastros sem input Codigo, mesma geometria de criacao/edicao de Papeis, lista de permissoes efetivas do admin, acesso por settings.manage e ausencia de hard delete para nao admin. No Supabase, 88 verificacoes de catalogos com rollback, 12 verificacoes da politica (nove cenarios SQL de leitura), remocao das quatro colunas e comparacao dos 39 corpos de funcao de users/integrations. A validacao organizacional da Nav foi adaptada para a protecao atual do admin sem desativa-la.

A verificacao organizacional final da Nav passou por 56 assercoes com rollback, preservando a protecao do administrador e a recusa de identidade invalida.


Refinamento visual: descricoes de catalogos usam FormTextarea global de quatro linhas, altura pela densidade e sem resize manual. RolePermissions usa SelectionChip reutilizavel, com selecao, nome/tooltip, remocao e cadeado administrativo, organizado em linhas com scroll interno. Modal preserva dimensoes e a mesma estrutura na criacao/edicao. Build e quatro cenarios Electron passaram, incluindo round-trip de descricao com quebras de linha.


Light revisado em 02/12/2026: fundo #FAFAFA, superficies #FFFFFF e textos cinza neutro; azul apenas nas acoes/foco/indicadores. Marca e sidebar compartilham tokens para manter o centro do cubo alinhado ao redimensionar. Modal fields usa 296/244 px e confirm 192/160 px (normal/compacta), com corpo interno e Button danger global vermelho/branco. Catalogos simples mantem descricao de quatro linhas e formulario identico na criacao/edicao.


## Views privadas das abas de Configurações — 02/12/2026

Todas as abas de listagem de Configurações leem views pelas RPCs existentes. Aos resumos de Usuários/Integrações somam-se users.sectors_overview, units_overview, job_positions_overview, contract_types_overview e roles_overview. list_catalog, catalog_options, catalog_row e os seletores de user_options usam essas projeções, mantendo 100/20, formato de retorno e permissões. Aplicado no Supabase; SQLs de criação nas categorias 02/03/06 atualizados. Nenhuma mudança de componente ou configuração local é necessária.

Medição EXPLAIN ANALYZE: medianas por catálogo abaixo de 1 ms antes/depois, em três amostras na base atual. Isso mede somente execução no PostgreSQL; latência de rede e renderização não estão incluídas. Testes de banco em tests/database/check-catalogs.mjs verificam também colunas/security_invoker, recusa de SELECT direto e presença de registros ativos/inativos, sempre com rollback das fixtures e eventos.

Validação desta revisão: 138 verificações de catálogos e 48 de usuários no Supabase, com rollback integral das fixtures/eventos; quatro cenários Electron de CRUD, permissões e filtros/paginação aprovados. Nova conexão confirmou seis views, onze tabelas, 29 funções e 31 triggers em users, com os quatro corpos de função alterados idênticos aos SQLs canônicos.


## Consultas diretas das views e perfil único — 02/12/2026

Correção do transporte: Configurações usa GETs de views do Supabase para tabelas, filtros, opções, permissões e detalhe do usuário. Não usa RPC intermediária de leitura nem busca o perfil a cada aba/paginação/registro. O perfil carregado no login controla a navegação; a própria consulta aplica a autorização do banco através de settings_access, sem chamada extra. Integrações também deixou de executar refreshAccount antes de toda operação.

view-query/read-view centralizam filtros, busca literal com escape, ordem, cursor e limites 100/20; IPC e schemas/colunas de cada operação continuam validados. Views de opções fazem DISTINCT no banco para evitar duplicatas e lacunas na paginação. As oito antigas RPCs de leitura foram removidas no Supabase e dos SQLs canônicos. Funções de escrita continuam cuidando de transações, auditoria, FKs e Vault; atualizam somente as linhas afetadas na interface. Consulte os contratos atuais nos readmes dos schemas users/integrations.

Validação final da leitura direta: build, 46 testes de núcleo e dez cenários afetados de interface aprovados nas execuções finais; 144 verificações de catálogos, 48 de usuários e 12 de política no Supabase, com fixtures/eventos revertidos. Confirmados GETs das views e uma única consulta de perfil no login ao navegar pelas sete abas, ausência das oito RPCs removidas, 31 funções restantes nos dois schemas idênticas aos SQLs canônicos, grants somente de leitura e autorização em InitPlan com no máximo uma execução por consulta. Buscas verificadas com acentos, aspas, %/_/* e barra invertida.

A ponte Electron mudou: reiniciar npm run dev carrega as consultas diretas. GETs não usam repetição automática do cliente; Tentar novamente continua sob controle do componente global. As instâncias interativas preexistentes não foram encerradas pelo desenvolvimento.


## Início e cadastro operacional — revisão de 02/12/2026

O painel de conversas recebe apenas um divisor vertical neutro e discreto; não altera a superfície ou o cubo. O botão da direita foi removido. O único controle permanece à esquerda na navegação; em telas estreitas ele se move para a esquerda do título do painel para continuar acessível sem duplicar ação.

Pastas usam Modal/FormInput/Button globais, com criação local e erro de nome duplicado. Mover conversa usa SearchableSelect: opções sobrepostas, seis linhas e lotes locais de 20. Exclusão pede confirmação no Modal compacto e usa Button danger; continua sendo a inativação existente. Tooltip global prefere posição acima quando há espaço, para preservar acesso às ações próximas.

O formulário de Usuário inclui exatamente nome, CPF com máscara, e-mail corporativo, setor, unidade, cargo, tipo de contrato, papel e flags de líder/gestor. Cargo/contrato usam tabelas/FKs existentes, sem dados novos de endereço ou finanças. Modal user mantém altura fixa 548 px compacta/668 px normal (limitada à viewport), mesma geometria na criação/edição e skeleton com oito controles e duas flags. Seletores seguem as views e os limites globais, sem buscar perfil novamente.

Validação: build desktop, 46 testes de núcleo e sete cenários de interface afetados aprovados nas execuções finais; build backend e 33 testes aprovados, com um teste de Redis externo não executado. Conferidos layout/foco em desktop/mobile, opções globais e modais de pastas, confirmação de conversa, tooltip, tamanhos e alinhamento do skeleton, round-trip de cargo/contrato e preservação dos dados fora do formulário. Prévias com fixtures locais: .cache/screenshots/nav-conversations-shared-light.png e users-operational-modal-light.png.


## Feedback da Nav — 03/12/2026

Saudações do Início/Nav e Visão geral usam somente o primeiro nome. NavFeedbackTracker reconhece conclusão/falha uma vez por conversa/pedido, ignora histórico e preserva isolamento entre conversas. O som reply distingue chegada de resposta do sucesso genérico de operações. Há sinal de envio e erro; som permanece sujeito à preferência global e disponibilidade de áudio.

CubeMotion integra os ângulos e mistura estados sem reconstruir a malha: atenção ao compositor/envio/fila, respiração/oscilação discreta no processamento confirmado, pulso breve no acento principal na conclusão e vermelho semântico no erro. A chegada anima somente a nova mensagem. Movimento reduzido mantém o objeto estático e desativa entrada animada. Não há etapas fictícias de ferramentas ou voz simulada; acting aguarda eventos reais do backend.

Contrato de runtime independente, catálogo progressivo, resultados reutilizáveis e entregas por regras estão documentados em [runtime, catálogo e feedback](../docs/application/16-runtime-catalogo-e-feedback.md). Essa parte continua como desenho; nesta revisão não houve DDL, publicação ou alteração do worker.

Validação: build desktop, 12 testes de núcleo de conversa/feedback e cinco cenários Electron aprovados (isolamento/histórico, alinhamento nos três temas/mobile, estados e avisos de áudio deduplicados, silêncio e movimento reduzido). A síntese real de áudio é exercitada com a janela de teste silenciada. Prévia local: .cache/screenshots/nav-feedback-dark-gray.png.


## Persistência e memória da Nav — 03/12/2026

Ponte inclui folders/saveFolder/deleteFolder/saveWorkspace/memories/saveMemory/setMemory, com sessão no main e contratos limitados. Reabrir npm run dev/start carrega o preload atualizado. Supabase conserva pastas, vínculos, mensagens, rascunhos e memórias; cache React e expansão/recolhimento são estado visual temporário. Rascunho sincroniza após 800 ms ou blur, compara o texto anterior e preserva edição local em erro. Sem fila offline durável.

NavMemories reutiliza Modal/FormTextarea/Button/IconButton/Skeleton para gravação manual, revisão/edição e esquecimento. Sugestões na resposta exigem Guardar na memória/Descartar. Confirmação é recuperada junto do histórico e não é inferida do texto do modelo. Pastas persistem antes de fechar o modal, opções pesquisam no servidor em 20 e exclusão resolve todos os chats da pasta no servidor.

Validação final: build, 17 testes de núcleo/transporte e cenários Electron de persistência, organização/exclusão, histórico, feedback e edição/cancelamento aprovados nas execuções finais. FormTextarea global tem rótulo acessível estável por aria-labelledby, sem incorporar o conteúdo editado. Prévia sintética: .cache/screenshots/nav-memories-light.png. Backend/banco ativos e limites em docs/application/17-persistencia-e-memoria-nav.md.


Exclusão de chats/pastas em 03/12 foi corrigida para hard delete, conforme decisão explícita do usuário. Confirmação compacta informa exclusão definitiva e preservação de memórias; cache remove os textos após sucesso. Gravações de rascunho já em andamento são aguardadas antes de excluir. Caminhos /delete são canônicos; a API mantém os aliases anteriores para pontes instaladas. Builds, 17 testes de núcleo/transporte e cenário Electron de exclusão/preservação passaram.


Correção de chat novo em 03/12/2026: estado local de conversa já nasce com conteúdo conhecido; registros descobertos por listagem remota precisam da leitura inicial. Confirmação de persistência e chegada de resposta não disparam novo GET/hidratação ou skeleton. Cache carregado é reutilizado na sessão, com releitura explícita por Reconectar; scroll superior continua buscando 20 mensagens por lote. Cenários Electron verificam ausência de GET/skeleton em dois chats novos, recuperação após novo login, paginação sem salto e rejeição de busca atrasada ao trocar de conversa.


Memórias em 03/12: página #/inicio/memorias, com Pessoais/Escritório, tabela de 100 com scroll infinito, pesquisa/filtro e editor até 32000 caracteres, sem modal de listagem/edição. WorkspacePage também atende Configurações; componentes globais são reutilizados. Treinadores publicam/gerenciam as do escritório; demais sugerem, mantendo suas pessoais. getMemory exige reabrir a instância para atualizar main/preload. Exclusão de chat/pasta tem máscara no histórico, título Excluindo…, rotação com movimento reduzido e sons; falha preserva os dados. Compilação, 19 testes de núcleo e cenários Electron pertinentes passaram.


Esclarecimento de modal em 03/12/2026, após checkpoint 8e47d2b: a lista de memórias continua na página, e criação/edição/leitura passam ao Modal global size text (760×520 normal, 640×440 compacto, limitado à viewport). A tabela permanece montada por trás; skeleton não altera tamanho, texto rola internamente, header/footer permanecem curtos e não há linha redundante de Memória pessoal. Ajuste somente do desktop, sem alterações de banco/backend.

Anexos da Nav: clipe para PDF/DOCX/XLSX/CSV/TXT/PNG/JPEG/WebP, até cinco de 10 MB, envio sem texto, progresso na mensagem e histórico com metadados. Anexo comum é transitório; download apenas se explicitamente arquivado pelo chat. Ensino/correção também são pelo chat, sem seletor de finalidade/editor de entendimento. Falha de envio mostra “Não consegui enviar sua mensagem.” e uma única ação “Tente novamente” sob a mensagem enviada; arquivo e IDs permanecem para nova tentativa na sessão, sem duplicação.

O main/preload precisa ser reiniciado para carregar uploadDocument/downloadDocument; Fast Refresh não atualiza IPC. Backend publicado em 20261203-nav-contract-5b94018a147c. Build, 59 testes de núcleo e quatro cenários Electron pertinentes aprovados; a correção da repetição do texto foi reconferida separadamente. Ver documentos 19–22 em docs/application.
