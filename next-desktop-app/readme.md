# Next Desktop

Primeira interface do aplicativo, construída com Electron, React e TypeScript. O recorte inicial é login com Supabase Auth, ajuda de acesso, confirmação da conta e encerramento da sessão. A identidade combina um cubo de vidro preto translúcido com bordas abauladas, formulário sem cartão e barra própria de janela.

## Executar

Requer Node.js 24 ou superior. Execute os comandos dentro de `next-desktop-app`:

```powershell
npm install
npm run setup:electron
npm run dev
```

O primeiro setup baixa o runtime do Electron e mantém seu cache nesta pasta. `npm run dev` prepara a configuração pública, verifica o código do processo principal e inicia o Vite em paralelo, usando o carregador nativo de configuração do Node.js 24. O [preparo do Electron](scripts/prepare-electron.mjs) compara hashes das fontes, configuração, dependências e saídas compiladas. Quando todos coincidem com uma compilação válida, dispensa o compilador; alterações, arquivos ausentes ou saídas modificadas exigem recompilação. Os hashes ficam em `.cache/dev-electron-state.json`; o cache incremental do TypeScript fica em `dist-electron/.dev.tsbuildinfo`. Erros de compilação impedem a abertura e não substituem a saída válida anterior. A interface tem recarga automática. Alterações no processo principal ou no preload exigem reiniciar o comando.

O terminal informa o tempo de preparação, separado do carregamento da janela. Na medição local de 30/11/2026, uma reabertura sem alterações preparou o modo dev em 123 ms. A primeira compilação ainda exige mais tempo; essa medição não representa o tempo total de abertura em todo hardware. No desenho anterior, o cálculo das conexões gerou tarefas de aproximadamente 200 ms na thread da interface; elas não apareceram nas três amostras após sua remoção.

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

O login utiliza uma conta já existente no Supabase Auth. Criação de contas, redefinição de senha, MFA e carregamento de perfil, setor e permissões não foram implementados neste recorte. O formulário apresenta “Solicitar redefinição de senha”. Por enquanto, essa ação abre um aviso para contatar os responsáveis pela gestão de usuários. A proposta futura de requisição por e-mail, notificação administrativa e senha temporária está [documentada nas decisões do projeto](../docs/application/02-perguntas-e-decisoes.md#gestão-de-acesso-e-solicitação-de-atualização-de-senha).

A autenticação acontece no processo principal. A interface recebe apenas identificador e e-mail; tokens ficam em memória no processo principal e não são persistidos em SQLite, localStorage ou arquivos. Fechar completamente o aplicativo encerra a sessão local. Persistência segura de sessão será uma decisão posterior.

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

Next é apresentado com a silhueta monocromática de um cubo. A barra contém somente marca, troca de tema e controles de minimizar, maximizar/restaurar e fechar. Os controles nativos aparecem apenas quando a ponte desktop está disponível. A janela usa `frame: false`, com área de arraste e comandos validados pelo processo principal. Os cantos internos têm raio de 12 px e ficam retos ao maximizar.

O login não tem rodapé. A composição reúne o cubo e “O próximo nível da advocacia brasileira.” à esquerda, com formulário à direita, sem cartão. A ação “Solicitar redefinição de senha” mantém a orientação administrativa existente.

Os tokens de [tokens.css](src/design-system/tokens.css) centralizam cores, tipografia, espaçamentos, raios e transições. **Dark Gray** é o padrão, com ação principal em champanhe; **Dark Blue** e **Light** completam os temas. O botão de paleta alterna diretamente Dark Gray → Dark Blue → Light → Dark Gray. A preferência fica em `next.theme`; o antigo valor `dark` é interpretado como Dark Gray. A transição curva de tinta dura cerca de 820 ms e mantém os campos preenchidos. Com movimento reduzido ou sem suporte à API, a troca é imediata.

O [GlassCubeRenderer](src/ambient/GlassCubeRenderer.ts) desenha somente o cubo de vidro preto, com bordas e cantos abaulados de raio médio. As normais da malha arredondada orientam os reflexos de duas luzes virtuais discretas, concentrados nas bordas; as faces continuam escuras. Não há neurônios, partículas, conexões ou blur calculado no renderizador. A antiga base Friday permanece em `ReferenceOrbRenderer.ts` como referência histórica, fora do desenho atual.

Uma camada de layout com `backdrop-filter` cobre o cubo. A ordem é cubo em `z-index: 0`, blur em `1` e formulário/textos em `2`. A intensidade atual é `--cube-glass-blur: 4px`, centralizada nos tokens. A camada não intercepta cliques; campos, ações e textos continuam nítidos.

O conjunto gira continuamente em X, Y e Z. A velocidade de referência é 0,035 rad/s, com razões de 1, √2 e √3 entre os períodos, evitando um ciclo curto conjunto. Não há reinício de fase ao completar uma volta, trocar tema, redimensionar ou mudar o estado do login. A projeção reserva espaço para as diagonais em todas as orientações. Movimento reduzido mantém o desenho estático; ocultar a janela suspende a animação e a retomada preserva a orientação.

A renderização usa WebGL 2 com malha reutilizada de 1.200 triângulos, limite de DPR 1,5 e de 1,8 milhão de pixels. Sua preparação é agendada após o primeiro quadro da interface, para priorizar o formulário. O cálculo quadrático das conexões de 1.400 pontos e o canvas auxiliar de blur foram removidos. Quando WebGL 2 não está disponível, a silhueta SVG substitui o cubo e o login continua utilizável.

O contrato visual continua aceitando `idle`, `attentive`, `thinking`, `acting`, `success` e `error`. Os eventos reais do login alimentam o estado; sucesso e erro ajustam discretamente a cor dos reflexos. O cubo não representa um modelo de IA conectado nem recebe senhas ou registros.

A densidade acompanha largura e altura por CSS, sem alterar o zoom do usuário. O formulário ocupa até 410 px; campos variam entre 40 e 52 px e ganham área de toque em dispositivos com ponteiro impreciso. Abaixo de 700 px, a composição passa para uma coluna. Em alturas pequenas, o cubo e os textos de apoio cedem espaço ao acesso. Se ampliação de texto, zoom ou mensagens exigirem espaço adicional, há rolagem interna sem bloquear campos e ações.

A abertura da janela respeita a área útil e a escala do monitor, com tamanho máximo inicial de 1120 × 740 e mínimo de 560 × 420, limitado pelo monitor. Os testes também liberam dimensões menores para conferir o layout de 320 × 640 até 1920 × 1080, incluindo 1360 × 760, e uma janela sem preload para verificar a ausência de controles nativos. Isso valida a interface compartilhável; `next-web-app` e `next-mobile-app` continuam reservados, e não há autenticação web implementada neste recorte.

Mensagens, foco, envio e confirmação mantêm os estados e a ajuda acessível. Os efeitos sonoros continuam locais e passam a ser configurados na área de conta conectada, fora da barra do login. O controle permite silenciar e testar som, com preferência em `next.sound`. Falhas de áudio não impedem autenticação.

## Verificar

```powershell
npm run typecheck
npm test
```

Os testes usam um servidor local que simula respostas de autenticação. Exercitam validação, mostrar e ocultar senha, ajuda, autenticação, saída, credenciais recusadas, isolamento dos tokens, tamanhos de janela, temas, movimento reduzido e controles próprios. Também comparam quadros da animação, verificam pausa e retomada por visibilidade, processamento durante a resposta e inicialização do áudio após interação. A comparação de quadros usa relógio controlado e simula a visibilidade no documento; não é uma medição de fluidez no hardware do colaborador. O áudio das janelas de teste fica silenciado. Não criam usuários nem usam senhas reais.

O build verifica se valores privados do `.env.local` foram incluídos por acidente nos arquivos gerados. Prévias visuais produzidas pelos testes ficam em `.cache/screenshots`.

Validação em 30/11/2026: build, quinze testes de núcleo e dezessete testes de interface passaram no Windows. O login usa respostas locais simuladas nos testes; a autenticação real foi confirmada pelo usuário em etapa anterior. A cobertura atual inclui 1360 × 760, telas estreitas, zoom de 200%, validação, temas, pixels efetivamente desenhados pelo WebGL, movimento reduzido, barra e uma janela sem ponte desktop. O cache de desenvolvimento foi conferido com compilação real, alterações de fonte, saídas apagadas/modificadas e erros de tipo que devem impedir a abertura. A execução automatizada do Electron precisou ocorrer fora do sandbox do ambiente de desenvolvimento, mantendo o sandbox da janela do aplicativo habilitado.

## Base local e harness

Após o login, o usuário pode preparar e salvar manualmente um rascunho para o assistente. Ele é persistido em SQLite por conta autenticada, em worker, com log textual por gravação. A interface não informa o identificador da conta nem recebe acesso a SQL. Mudança ou encerramento da sessão fecha os workers; respostas pendentes são verificadas novamente contra a sessão atual. O rascunho não é enviado a um provedor ou sincronizado com Supabase.

O harness utiliza os contratos de [agent.ts](shared/agent.ts), independentes de OpenAI e Anthropic. Ele seleciona ferramentas autorizadas, revalida a permissão antes de executar, limita etapas e chamadas, acompanha cancelamento e impede repetir um identificador de operação com argumentos diferentes. Os testes usam provedores simulados somente para verificar o contrato e as regras. Adaptadores reais das APIs, serviço de execução e carregamento das permissões ainda serão implementados; nenhum modelo gera respostas na interface atual.

As estruturas ficam em [docs/database](../docs/database/readme.md). Em 30/11/2026, o usuário corrigiu o formato esperado para SQLs de criação legíveis por categoria, sem dumps brutos ou migrations permanentes. A [skill do repositório](../docs/database/skill/next-database-mirrors/SKILL.md) foi atualizada; a instalação global não foi alterada. O [schema users](../docs/database/supabase/users/readme.md) foi recriado em transação no Supabase PostgreSQL 17.12, com onze tabelas vazias, quatro funções e 22 triggers; os sete SQLs de criação foram conferidos. A conta Auth foi preservada. Os dados antigos de `users` não foram migrados e suas cópias não foram mantidas. O desktop ainda não carrega perfis ou permissões desse schema. A função legada `public.count_records` permaneceu intacta, mas depende de views antigas removidas e precisa de revisão separada.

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

Carregamento de perfil e permissões, adaptadores dos provedores, histórico de conversas, sincronização de conteúdo, acesso autorizado aos arquivos Backblaze e ferramentas de automação serão incrementos separados. A base de fluxos e agentes reutilizáveis continua documentada em [fluxos](../docs/flows/readme.md) e [harness](../docs/harness/readme.md).
