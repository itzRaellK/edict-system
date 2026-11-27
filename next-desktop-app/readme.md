# Next Desktop

Primeira interface do aplicativo, construída com Electron, React e TypeScript. O recorte inicial é login com Supabase Auth, ajuda de acesso, confirmação da conta e encerramento da sessão. A identidade combina superfícies de vidro, uma esfera neural em volume e uma barra própria de janela.

## Executar

Requer Node.js 24 ou superior. Execute os comandos dentro de `next-desktop-app`:

```powershell
npm install
npm run setup:electron
npm run dev
```

O primeiro setup baixa o runtime do Electron e mantém seu cache nesta pasta. `npm run dev` abre o aplicativo com recarga da interface. Alterações no processo principal ou no preload exigem reiniciar o comando.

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
| `src/ambient` | Geometria e renderização da esfera neural |
| `src/feedback` | Preferências de movimento e som, síntese dos sinais sonoros |
| `src/components` | Barra de janela, ícones e integração da esfera com React |
| `electron` | Janela, autenticação e ponte restrita do preload |
| `electron/database` | SQLite por conta em worker, com bootstrap pelo espelho estrutural |
| `electron/agent` | Harness com contrato de provedor, ferramentas e autorização |
| `shared` | Contratos tipados entre interface e processo principal |
| `scripts` | Configuração pública, desenvolvimento, setup e verificação do build |
| `tests` | Testes do login executados no Electron |

O processo principal usa TypeScript em arquivos `.cts`, compilados para CommonJS (`.cjs`), para compatibilidade de inicialização e testes no Electron. A interface mantém módulos ESM pelo Vite.

A interface não expõe IPC genérico nem Node.js. A janela bloqueia navegação e novas janelas, mantendo a futura automação de tribunais separada do ambiente do login.

## Identidade e comportamento

Next é o nome apresentado na barra própria. O login contém campos e ações essenciais, sem textos promocionais. A janela utiliza `frame: false`, sem menu padrão, com área de arraste na barra e controles de minimizar, maximizar/restaurar e fechar. Os comandos passam por uma ponte explícita com validação da origem. Os cantos nativos usam `roundedCorners`; o suporte depende do sistema operacional, especialmente Windows 11 a partir do build 22000. A superfície interna usa raio de 12 px e fica reta ao maximizar.

Os tokens de [tokens.css](src/design-system/tokens.css) centralizam cores, superfícies, bordas, tipografia, espaçamentos, raios e transições. O tema padrão é **Dark Gray**, com superfícies cinza neutras. **Dark Blue** preserva a identidade azul escura, e **Light** oferece a opção clara. O botão de paleta alterna diretamente Dark Gray → Dark Blue → Light → Dark Gray, sem menu. A preferência é salva como `next.theme` em localStorage; o antigo valor `dark` é interpretado como Dark Gray. Dados da sessão continuam apenas no processo principal. Vidro aqui significa composição visual dentro do aplicativo, sem expor ou capturar o conteúdo das janelas atrás dele.

A base visual foi reutilizada diretamente de [friday-voice-tutor](https://github.com/itzRaellK/friday-voice-tutor), em particular `OrbRenderer.ts`, com autorização do autor. O [ReferenceOrbRenderer](src/ambient/ReferenceOrbRenderer.ts) mantém a esfera Fibonacci de 1.400 nós, os três vizinhos, fios elásticos, separação por profundidade, brilho e faíscas da referência. Os estados Next são mapeados para espera, escuta, processamento e fala da base original, com cores adicionais para sucesso e erro. O suporte a intensidade continua disponível para uma fonte de nível real futura, sem simular captura de voz nesta etapa. Não há membrana preenchida nem modelo de IA conectado ao login.

A renderização usa Canvas 2D como a referência. A geometria é calculada uma vez e reutilizada; o desenho acompanha `requestAnimationFrame`, com transições suaves entre os pesos dos estados. A resolução é limitada a 1,8 milhão de pixels e DPR 1,5. O renderizador WebGL experimental foi removido para manter a base visual solicitada.

O desenho pausa ao ocultar ou minimizar, acompanha movimento reduzido do sistema e libera recursos ao desmontar. A barra não oferece controle de pausa. A cadência efetiva precisa ser conferida no hardware dos colaboradores; os testes de quadros não constituem medição de FPS desse hardware.

A troca de tema usa View Transitions e uma máscara curva que avança pela janela como tinta, em cerca de 820 ms. A interface mantém suas posições e o preenchimento dos campos. Cliques sucessivos cancelam a transição visual anterior e selecionam o próximo tema, sem bloquear a ação. Com movimento reduzido ou sem suporte à API, a troca é imediata.

O cartão tem largura máxima de 320 px, campos de 40 px e espaçamentos menores conforme largura e altura disponíveis. A abertura da janela respeita a área útil do monitor, incluindo sua escala, com tamanho máximo inicial de 1120 × 740 e mínimo de 560 × 420, limitado pelo monitor. O layout admite rolagem interna quando necessária. Foram conferidas janelas de 1366 × 768, 1024 × 600, 800 × 500, 640 × 480 e 560 × 420.

Entrada da tela, troca do conteúdo, abertura do diálogo e mensagens têm transições breves. Validação e falha destacam o cartão e os campos; autenticação apresenta estado de processamento; sucesso altera o conteúdo e a esfera. Sinais sonoros curtos são sintetizados localmente pela Web Audio API após interação do usuário, para envio, erro, sucesso, saída e abertura da solicitação. Não há áudio de abertura automático nem som ao digitar. O menu “Configurações de som” na barra permite silenciar os efeitos e usar “Testar som”; guarda `next.sound`. Falhas de áudio não impedem o login.

O contrato visual aceita `idle`, `attentive`, `thinking`, `acting`, `success` e `error`. Nesta etapa, apenas eventos reais do login dirigem o estado: espera, foco, autenticação, sucesso e erro. `acting` fica disponível para futuras tarefas autorizadas. O componente recebe apenas o estado visual, sem acesso a senhas, ferramentas ou registros. A esfera não representa um modelo conectado nesta implementação.

## Verificar

```powershell
npm run typecheck
npm test
```

Os testes usam um servidor local que simula respostas de autenticação. Exercitam validação, mostrar e ocultar senha, ajuda, autenticação, saída, credenciais recusadas, isolamento dos tokens, tamanhos de janela, temas, movimento reduzido e controles próprios. Também comparam quadros da animação, verificam pausa e retomada por visibilidade, processamento durante a resposta e inicialização do áudio após interação. A comparação de quadros usa relógio controlado e simula a visibilidade no documento; não é uma medição de fluidez no hardware do colaborador. O áudio das janelas de teste fica silenciado. Não criam usuários nem usam senhas reais.

O build verifica se valores privados do `.env.local` foram incluídos por acidente nos arquivos gerados. Prévias visuais produzidas pelos testes ficam em `.cache/screenshots`.

Validação em 27/11/2026: build e testes executados no Windows com respostas locais simuladas para Supabase Auth. O usuário confirmou que conseguiu autenticar no ambiente real. A execução automatizada do Electron precisou ocorrer fora do sandbox do ambiente de desenvolvimento, mantendo o sandbox da janela do aplicativo habilitado.

## Base local e harness

Após o login, o usuário pode preparar e salvar manualmente um rascunho para o assistente. Ele é persistido em SQLite por conta autenticada, em worker, com log textual por gravação. A interface não informa o identificador da conta nem recebe acesso a SQL. Mudança ou encerramento da sessão fecha os workers; respostas pendentes são verificadas novamente contra a sessão atual. O rascunho não é enviado a um provedor ou sincronizado com Supabase.

O harness utiliza os contratos de [agent.ts](shared/agent.ts), independentes de OpenAI e Anthropic. Ele seleciona ferramentas autorizadas, revalida a permissão antes de executar, limita etapas e chamadas, acompanha cancelamento e impede repetir um identificador de operação com argumentos diferentes. Os testes usam provedores simulados somente para verificar o contrato e as regras. Adaptadores reais das APIs, serviço de execução e carregamento das permissões ainda serão implementados; nenhum modelo gera respostas na interface atual.

Os espelhos ficam em [docs/database](../docs/database/readme.md). A [skill next-database-mirrors](../docs/database/skill/next-database-mirrors/SKILL.md) foi criada e instalada no catálogo local do Codex. Ela determina alterações transitórias, sem arquivos permanentes de migration, seguidas de uma nova exportação estrutural. No Supabase foi apenas extraído o schema `public`; nenhuma tabela central foi criada ou alterada.

```powershell
npm run db:snapshot -- sqlite "CAMINHO_DO_BANCO_EXISTENTE.sqlite"
npm run db:snapshot -- supabase
```

Os espelhos seguem uma pasta por schema e arquivos numerados: `01_<schema>_tables.sql`, `02_<schema>_views.sql`, `03_<schema>_functions.sql`, `04_<schema>_triggers.sql`, `05_<schema>_rls.sql`, `06_<schema>_grants.sql` e `07_<schema>_reference_data.sql`. O último permanece sem registros no escopo atual. O build reúne os arquivos do schema SQLite `main` em `.generated/sqlite-schema.sql`, usado somente para inicializar bancos novos. Não o reaplica sobre bancos existentes nem tenta inferir atualizações destrutivas.

## Próximas partes

Carregamento de perfil e permissões, adaptadores dos provedores, histórico de conversas, sincronização de conteúdo, acesso autorizado aos arquivos Backblaze e ferramentas de automação serão incrementos separados. A base de fluxos e agentes reutilizáveis continua documentada em [fluxos](../docs/flows/readme.md) e [harness](../docs/harness/readme.md).
