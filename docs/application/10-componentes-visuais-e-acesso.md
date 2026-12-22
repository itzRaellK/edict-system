# Superfície, modais, filtros e acesso memorizado

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Revisão solicitada em 01/12/2026. Substitui os tratamentos anteriores que deixavam Início e Configurações com fundos diferentes, filtros aplicados na seleção e formulários inline.

## Superfície e texto

`ApplicationShell` renderiza a única barra da janela e a superfície comum de login, Início e Configurações. O fundo segue o padrão de Configurações, pelo token de background. A decoração da Sophia não pode tingir a página inteira ou produzir uma emenda na barra.

`WorkspacePage` define as margens laterais adaptáveis das páginas de trabalho. O conteúdo ocupa toda a largura entre essas margens, inclusive nas páginas com rolagem geral. Abrir um painel lateral redistribui a área interna dentro das mesmas margens.

A fonte comum passa a Segoe UI regular, sem a variante Variable, sem itálico e sem espaçamento negativo nos títulos das páginas. Texto principal/secundário no Light usa cinzas neutros, com azul apenas nos acentos; Dark Gray usa cinzas neutros e o acento champanhe existente. Mensagens de sucesso usam o mesmo tom neutro do texto em todos os temas, sem verde. Vermelho de erro/saída permanece.

O cubo continua o componente WebGL compartilhado com o login, arredondado, preto translúcido e rotacionando lentamente nos três eixos. No Sophia, largura máxima de 660 px, blur de 12 px, opacidade 70% nos escuros e 24% no Light. A camada preta é restrita à área do cubo e desaparece suavemente nas bordas. Não altera o fundo da janela nem borra o texto.

## Modal global

`src/components/Modal.tsx` usa dialog nativo na camada superior, com foco contido, Escape, retorno de foco e bloqueio de fechamento durante gravação. Cabeçalho e rodapé compactos; corpo com rolagem própria quando necessário. Os formulários usam uma coluna, um input por linha. Conteúdo e ações são recebidos por props. Criação/edição de secrets, confirmação de exclusão e ajuda de senha usam esse componente.

O valor salvo da secret não é recuperado. Editar continua com novo valor opcional vazio. Cancelar/Escape descartam a edição sem chamar a RPC.

## Filtros: rascunho, aplicar e limpar

Abrir copia os filtros aplicados para o rascunho. Selecionar opções ou limpar um campo altera somente esse rascunho. **Aplicar** só fica habilitado quando há diferença nos valores; confirma as condições, reinicia a consulta da tabela e fecha o painel. Fechar sem aplicar descarta as alterações na próxima abertura.

**Limpar filtros** limpa o rascunho e remove imediatamente os filtros já aplicados à tabela. Se só havia rascunho, não consulta novamente a tabela. Quando não há nada para limpar, o botão fica desabilitado com cursor normal, sem indicar carregamento.

As opções pesquisáveis abrem em portal sobre a interface, sem alterar a altura do painel ou da página. Até seis linhas de opções e rolagem interna; reposicionamento conforme espaço da janela. Continuam as buscas em lotes de 50, opção Vazio correspondente a NULL e tabela em lotes de 100. Não houve alteração de SQL ou permissões nesta revisão.

## Memorizar usuário e senha

Opção explícita no login, inicialmente desmarcada. Só armazena credenciais após autenticação e perfil válidos. E-mail e senha ficam juntos em arquivo criptografado, `remembered-login.enc`, na pasta de dados do aplicativo. Não vão para SQLite, localStorage, logs ou um novo cadastro no banco.

O processo principal usa a [API assíncrona safeStorage do Electron](https://www.electronjs.org/docs/latest/api/safe-storage), com proteção do sistema operacional. No Windows, essa proteção usa DPAPI e o contexto do usuário do sistema; não é isolamento contra outros programas executados pela mesma conta do Windows. Sem proteção disponível, não salva em texto simples e informa que não conseguiu memorizar.

A ponte devolve somente o e-mail, nunca a senha salva. Ao reabrir, o e-mail aparece preenchido e a senha mostra o placeholder “Senha memorizada neste computador”; Entrar usa o valor protegido diretamente no processo principal. Não inicia sessão automaticamente. Uma senha nova digitada substitui a memorizada após novo login válido. Desmarcar remove o arquivo. Sair encerra a sessão, preservando a preferência de memorização até o usuário removê-la. Tokens Auth continuam apenas em memória.


## Validação

Build, 24 testes de núcleo e 32 cenários de interface validados. A rodada completa identificou espaço insuficiente no login baixo após a nova opção; o espaçamento foi corrigido e o cenário passou em todas as dimensões de 1920 × 1080 até 320 × 640. Os cenários afetados de paginação e superfície/modal também foram repetidos após os ajustes finais.

Cobertura: contraste mínimo de 4,5 nos textos sobre o fundo realmente renderizado nos três temas, continuidade de superfície, fonte regular e sem verde, cubo perceptível, modal de cabeçalho/rodapé compactos e foco, opções sobrepostas sem aumentar o painel, altura máxima de seis linhas, lotes 100/50, Aplicar somente após alterações e Limpar removendo filtros aplicados. A memorização foi conferida fechando/reabrindo o Electron, sem senha em texto simples no arquivo ou retorno pela ponte; desmarcar apaga o arquivo e login recusado não grava credenciais.

Prévias reais em `edict-desktop-app/.cache/screenshots/sophia-corrected-*.png`, `modal-corrected-*.png` e `settings-table-*.png`, produzidas com dados fictícios de teste.


## Arredondamento full e azul do Light

Correção explícita posterior em 01/12/2026: botões usam `--radius-full: 9999px`, com ações de ícone circulares, botões com texto em pílula e extremidades da sidebar totalmente arredondadas. Esse padrão substitui os raios anteriores de 12/16 px nos botões. Modais e painéis mantêm seus raios de contêiner.

No Light, ação principal azul `#2563EB`, hover e acentos `#1D4ED8`, texto sobre a ação branco `#FFFFFF`, foco azul e seleção/hover com transparência do mesmo azul. Esses tokens substituem os tons anteriores `#385B70`, `#446E85` e seus derivados. Botões de adicionar, login, salvar/aplicar e estados de seleção usam a mesma base. Saída e exclusão continuam no vermelho já definido.


Os botões de ícone usam exclusivamente o componente global `Button` com `iconOnly`, com tamanhos xs/sm/md definidos nos tokens como quadrados de 28/32/36 px e tamanho de toque de 40 px. No modo compacto xs/sm/md usam 24/28/32 px; a barra usa sm, com redução adicional para xs em telas estreitas. Alvos de toque permanecem em 40 px. Páginas não sobrescrevem largura/altura ou raio. Fechar a janela usa a variante global danger-hover; não há regra particular deformando o botão em 38 × 32 px.

Revisão do modal após o checkpoint `fe746cf`: tamanho fixo por variante, 440×600 px no cadastro e 440×360 px nos compactos, limitado à viewport. O corpo ocupa o espaço restante entre header/footer e recebe rolagem interna. Cadastro de secrets mantém um editor único e lista de nomes de rascunhos, sem expandir o modal a cada item.


## Experiência com rótulos internos — 01/12/2026

Checkpoint local anterior: `fe859f0`, criado antes desta revisão. O modal de criação/edição passa a se chamar apenas Secrets, com cabeçalho curto dimensionado pela escala responsiva abaixo. Removidos os subtítulos Nova secret/Editar rascunho e a instrução da lista vazia. O footer fica com Cancelar e Salvar.

`FormInput`, em design-system/primitives.tsx, usa placeholder nativo para apresentar Integração, Nome da secret e Valor dentro dos campos, com cor secundária a 78% e fonte definida pela escala responsiva abaixo. É uma indicação visual: não preenche value, não participa do payload e não pode ser selecionada como conteúdo do input. Some ao digitar. O label HTML permanece para tecnologia assistiva, oculto apenas visualmente; nomes acessíveis, foco, required, validação e refs são preservados.

A experiência está aplicada inicialmente aos formulários do modal Secrets, sem alterar o login; filtros receberam a mesma direção visual na revisão seguinte. Campos de edição usam a mesma base, mantendo a orientação curta sobre preservar o segredo salvo. O tamanho fixo e a lista de rascunhos continuam.

Validação: build e seis cenários de interface afetados conferidos. Placeholders e valores vazios verificados nos três temas; acessibilidade por nome, gravação do payload digitado, rascunhos, edição/cancelamento e tamanho fixo preservados. Com o espaço liberado, seis itens cabem sem rolagem; o cenário de rolagem foi ajustado para doze rascunhos e passou nas telas compactas. Prévias em `.cache/screenshots/modal-placeholders-*.png`, `backblaze-placeholders-light.png` e `secrets-twelve-drafts-minimal.png`.


## Tipografia e densidade responsivas

A aplicação usa Tailwind CSS 4 com o plugin oficial do Vite, adotado na revisão de 01/12/2026. Cores/raios ficam em `design-system/tokens.css`; tamanhos tipográficos e medidas responsivas compartilhadas ficam em `design-system/density.css`. O mapeamento `@theme inline` de `design-system/tailwind.css` gera utilitários ligados a essas variáveis; componentes consomem os papéis tipográficos sem repetir font-size em pixels. A família continua Segoe UI com alternativas system-ui/sans-serif.

A escala compacta entra quando a viewport tem largura até 1366 px **ou** altura até 768 px, incluindo 1360×760. Assim, uma janela larga e baixa também compacta, e uma janela estreita e alta segue o mesmo padrão. A atualização é automática no redimensionamento, sem aplicar zoom ou remontar páginas/formulários.

| Papel | Compacto | Exemplos |
| --- | --- | --- |
| Título | 15 px | Configurações, saudação, Entrar, cabeçalho do modal e painel de filtros |
| Subtítulo | 12 px | Seção Integrações, identificaçãa Sophia, descrição da saudação/login |
| Texto | 10 px | Tabelas, cabeçalhos de coluna, chips, campos, placeholders, botões, abas, mensagens e contadores |

Na escala normal, títulos de página/modal/filtros usam 18 px e seções 15 px. Texto mantém variantes semânticas de 11–14 px; a marca na janela usa 16 px. Título e frase do login preservam clamps de 28–38 e 26–44 px, respectivamente. Todos esses aliases passam para 15/12/10 no modo compacto; não há override de fontes por tema nem fonte especial de campo em toque. O zoom escolhido pelo usuário continua sob seu controle.

A compactação inclui barra de janela 40 px, sidebar 40 px, ações xs/sm/md de 24/28/32 px, campos comuns de formulário de 32 px e botão comum de 36 px. Linhas de tabela, margens e espaçamentos dos formulários também diminuem. Em toque, alvos de ícones permanecem 40 px e a sidebar acomoda essa geometria; a tipografia segue a mesma escala.

`SearchableSelect` e `TableFilters` calculam posição/tamanho a partir dos mesmos tokens que o CSS. Opções compactas têm 28 px, com máximo de seis linhas e scroll interno; o lote de dados continua 50. A tabela continua com lotes de 100 e modais mantêm 440×600/440×360 px, limitados à viewport, com rolagem interna. Alterações de densidade preservam rascunhos, seleções e valores digitados.

Alinhamento e sinalização semântica estão em [tabelas e filtros](09-tabelas-e-filtros.md). Verde fica restrito ao chip de status ativo; texto geral continua neutro e o azul permanece a cor de ação do Light.

Validação da densidade: build e seis cenários direcionados de interface passaram, incluindo login em oito resoluções, redimensionamento por largura/altura, retorno à escala normal, três temas, preservação de rascunhos/formulários, modais fixos com doze itens, opções sobrepostas com seis linhas, zoom de 200% e controles da janela. Prévias reais em `.cache/screenshots/*density*.png`.


## Framework e componentes globais

Tailwind CSS e @tailwindcss/vite 4.3.5 estão instalados com versões exatas no package-lock. O plugin compila as classes no build do Vite; não existe CDN ou runtime remoto. Referências oficiais: [integração Vite](https://tailwindcss.com/docs/installation/using-vite), [tokens com @theme inline](https://tailwindcss.com/docs/theme) e [integração sem substituir o reset](https://tailwindcss.com/docs/preflight).

`design-system/tailwind.css` configura as camadas theme/base/components/utilities e detecta fontes apenas no diretório src, incluindo módulos carregados por demanda. O reset anterior foi mantido, sem importar Preflight nesta adoção. As cores e fontes de catálogo do framework são substituídas por aliases dos tokens da aplicação: bg-canvas, bg-action, text-ink, text-title, text-subtitle, text-body, text-detail, entre outros. A troca de tema e a escala de densidade continuam automáticas, sem duplicação de paletas. O espaçamento base é 4 px, evitando que a fonte de raiz de 10 px reduza novamente as medidas em rem do catálogo padrão.

Button, FormInput, ApplicationShell, DataTable/TableRowActions, Modal, filtros e StatusChip já usam a composição de utilitários. Regras compartilhadas de variantes aplicam @apply; arquivos CSS que precisam desses aliases usam @reference. Os estilos específicos estão na camada components, com utilities acima para composição previsível. Dimensões fixas de modal, animações, glass cube e detalhes próprios da aplicação continuam em CSS específico. `rounded-pill` referencia o raio full existente de 9999 px.

Novos componentes devem usar os componentes globais e os papéis do tema. Para classes Tailwind condicionais, use nomes completos em mapas, sem concatenar fragmentos de utilitários. A variante compact expressa a mesma condição de largura/altura quando uma diferença estrutural for necessária; fontes já respondem pelos tokens.

No login, a frase O próximo nível da advocacia brasileira. é um texto contínuo, sem br forçado. Na escala compacta de 1360×760 fica numa única linha; em espaços menores, a quebra natural preserva o layout. O botão Entrar mantém o rótulo no centro geométrico, com seta absoluta à direita sem deslocar o texto. O estado Entrando mantém spinner e texto juntos.

Validação do Tailwind: build, 26 testes de núcleo e sete cenários direcionados de interface passaram. Conferidos temas, frase em uma linha em 1360×760, centro geométrico do rótulo Entrar, largura compacta de 340 px, resoluções de 1920×1080 a 320×640, zoom de 200%, modais/filtros animados, rascunhos Backblaze e atualização local das linhas. As três verificações de login/densidade passaram novamente após centralizar a largura do formulário. Prévias reais em `.cache/screenshots/login-tailwind-*-1360x760.png`.


Revisão do modal de edição de secrets: usa a variante global `short`, largura 440 px e altura fixa de 320 px na escala normal ou 256 px na compacta, limitada à viewport. A medida está em `density.css`. Mantém nome da integração, dois campos e a orientação direta Vazio mantém a chave atual. O corpo conserva rolagem interna para erros ou conteúdo longo. Cadastro continua em 440×600 px e demais compactos em 440×360 px.

## Revisao de seletores - 02/12/2026

O padrao atual substitui lotes anteriores de 50 por 20 opcoes por chamada, no componente e nas RPCs de usuarios/integracoes. Seis linhas completas ficam visiveis em popover nativo com scroll interno e paginacao infinita de 20. Vazio permanece a primeira opcao. Input interno de combobox nao herda borda/foco do formulario, evitando contorno duplicado; o foco envolve o controle inteiro. Configuracoes abre Usuarios como primeira aba; Integracoes permanece acessivel na sua rota.

## Abertura imediata - 02/12/2026

Modal abre/foca no layout antes da pintura. Edicao de usuarios mostra o dialog imediatamente e carrega detalhes em uma RPC autorizada, sem consulta previa duplicada do proprio perfil. Carregamento bloqueia Salvar, permite cancelar e invalida respostas anteriores. Criacao continua local ate Salvar; animacao de entrada/saida e tamanho fixo permanecem. A autorizacao atual e revalidada pelas RPCs no banco, e erros de permissao revalidam o contexto do desktop.


## Cadastro administrativo de usuarios - 02/12/2026

O modal global continua fixo, com um input por linha e os grupos Dados do usuario/Vinculo profissional. Criacao e edicao exibem apenas nome, CPF, e-mail profissional, setor, unidade, papel e flags, com lider a esquerda e gestor a direita. Demais dados sao responsabilidade das futuras telas de RH e sao preservados no banco sem carregamento/reenvio por esse formulario. Funcoes de data e consulta de CEP continuam disponiveis para os formularios que precisarem deles.


## Skeletons compartilhados e modal de formulario - 02/12/2026

Skeleton/SkeletonGroup sao a base global de formas neutras, sem texto de carregamento visivel. Usam os tokens de tema, densidade e movimento reduzido; formas decorativas ficam fora da arvore acessivel, com um unico status acessivel por regiao. Composicoes adaptam campos, seletores, checkboxes, linhas, chips e acoes ao conteudo real. Nao adicionar atrasos artificiais para mostrar skeleton.

UserFormSkeleton reproduz os dois grupos, seis campos e duas flags lado a lado durante get_user. Novo usuario abre diretamente porque o rascunho e local; os seletores mostram seus skeletons ao consultar opcoes. Modal usa a variante global form: largura 440 px, altura fixa 560 px normal e 460 px compacta, limitada a viewport com scroll interno. Carregar dados marca aria-busy sem impedir Cancelar/Escape. Resposta atrasada de uma abertura cancelada continua descartada. Aberturas usam o cue tap existente, respeitando a preferencia de som.

O skeleton de tabela é um só (22/12/2026): `TableSkeletonRow`, uma barra arredondada por linha, de ponta a ponta, na altura da linha com margem acima e abaixo, usada no carregamento inicial (20 linhas), na paginação (uma linha) e na linha que está sendo salva. TableSkeletonRows repete o componente, preservando registros/DOM existentes; o fallback lazy usa o mesmo componente. SearchableSelect mostra Vazio e cinco linhas skeleton ao iniciar, e tres ao carregar mais, preservando opcoes e a altura fixa de seis linhas. Filtros permanecem locais; apenas sua consulta de opcoes e assincrona.

PageSkeleton e o fallback de paginas importadas por demanda em Configuracoes, configurado pelo numero de colunas. A aba Usuarios nao repete titulo/descricao: mostra diretamente controles e tabela. O fallback dessa aba tambem nao reserva um titulo redundante.

Validacao desta revisao: build sem avisos de CSS e oito cenarios Electron aprovados. Conferidos modal de 460/560 px sem scroll nas resolucoes verificadas, alinhamento entre skeleton e campos carregados, cancelamento de leitura com resposta atrasada, fallback lazy real, skeletons na paginacao de tabela/opcoes sem desmontar registros, movimento reduzido, CRUD sem reload, recuperacao de falhas e animacoes/foco globais.

Ajuste global das paginas de Configuracoes: SettingsPage aplica settings-section-content a todas as abas. O espaco abaixo da linha de abas usa section-margin-bottom + component-gap (28 px compacto / 38 px normal), sem margens colapsadas no primeiro filho. Usuarios e Integracoes mostram diretamente toolbar/tabela, sem repetir titulo e descricao; seus fallbacks tambem nao reservam cabecalhos redundantes. Teste Electron confirmou distancias iguais nas duas abas.


## Tooltip global - 02/12/2026

`src/components/Tooltip.tsx` substitui as dicas nativas: `Button` com `iconOnly` usa o componente automaticamente, mantendo label acessivel e tratando a prop title apenas como conteudo da dica. Conversas e nomes de secrets em rascunho tambem usam Tooltip. E-mail na tabela e exibido inteiro e nao depende de tooltip.

Tooltip clona um unico elemento que aceite ref/eventos, sem wrapper que altere flex/grid ou geometria. Aceita conteudo textual/contextual, preserva eventos e refs do gatilho e liga a descricao por aria-describedby enquanto aberto. Hover do mouse abre apos 400 ms; foco de teclado abre imediatamente. Escape fecha apenas a dica, preservando foco e modal; clique, blur e rolagem a dispensam. O mouse pode entrar na propria dica sem fecha-la. Nao substituir labels por tooltips nem esconder informacao essencial apenas neles.

A dica usa popover manual na camada superior, dentro do dialog quando necessario, com posicao limitada a viewport e abertura acima se nao houver espaco abaixo. Usa cores e tipografia existentes, contorno sutil, cantos arredondados e transicoes de 180 ms com movimento reduzido. Nao usar title nativo em elementos da interface.


## Descricao multilinha e permissoes visuais - 02/12/2026

FormTextarea e o campo multilinha global, com label acessivel, placeholder, quatro linhas por padrao, fonte/cores/densidade existentes e resize desabilitado para preservar a geometria do modal. CatalogPage reutiliza esse campo em criacao e edicao dos cinco catalogos; quebras de linha persistem na descricao existente, sem alterar contratos ou SQLs.

SelectionChip e o componente global para itens selecionados: fundo tonal e contorno sutis, formato full, indicacao de selecao, nome com tooltip e botão de remoção. Selecao protegida usa cadeado com explicacao acessivel. RolePermissions organiza os chips em linhas com quebra e rolagem interna; mantem lotes de 20, deltas de atribuicao e acesso completo automatico do admin. Os botoes preservam a geometria global e o hover vermelho na remocao.

Validacao: build e quatro cenarios Electron existentes aprovados, incluindo CRUD dos cinco catalogos, quatro linhas e altura na escala compacta, descricao com quebras de linha apos salvar/reabrir, chips/remocao e cadeados administrativos, permissao settings.manage e mesma geometria de criacao/edicao. Preview local com fixtures: .cache/screenshots/roles-permissions-light.png.


## Light neutro, marca alinhada e modais proporcionais - 02/12/2026

Light usa fundo #FAFAFA, superficies/campos #FFFFFF e hover neutro #F5F5F5. Texto principal #202124, secundario #52525B e discreto #71717A. Bordas, sombras e decoracao tambem sao neutras. Azul #2563EB/#1D4ED8 permanece nas acoes, foco e indicadores de selecao; nomes de abas, marca e textos comuns nao ficam azuis. Status ativo conserva o verde semantico.

A marca da janela e a sidebar compartilham sidebar-inset, sidebar-width e brand-mark-size. O centro do cubo acompanha o centro da sidebar sem padding dependente da largura da janela, inclusive na densidade compacta e no breakpoint estreito.

Modal oferece variantes globais fields (dois campos: 296 px normal / 244 px compacta) e confirm (confirmacao: 192 px / 160 px). Largura 440 px limitada a viewport, header/footer fixos, corpo com scroll quando necessario e as mesmas animacoes existentes. Catalogos simples usam fields com FormTextarea de quatro linhas; papeis mantem form para permissoes. Confirmacoes de exclusao de usuarios, catalogos e secrets usam confirm e Button danger global, sempre vermelho com texto branco. Criacao/edicao compartilham a mesma variante por formulario.


## Início e cadastro operacional — revisão de 02/12/2026

O painel de conversas recebe apenas um divisor vertical neutro e discreto; não altera a superfície ou o cubo. O botão da direita foi removido. O único controle permanece à esquerda na navegação; em telas estreitas ele se move para a esquerda do título do painel para continuar acessível sem duplicar ação.

Pastas usam Modal/FormInput/Button globais, com criação local e erro de nome duplicado. Mover conversa usa SearchableSelect: opções sobrepostas, seis linhas e lotes locais de 20. Exclusão pede confirmação no Modal compacto e usa Button danger; continua sendo a inativação existente. Tooltip global prefere posição acima quando há espaço, para preservar acesso às ações próximas.

O formulário de Usuário inclui exatamente nome, CPF com máscara, e-mail corporativo, setor, unidade, cargo, tipo de contrato, papel e flags de líder/gestor. Cargo/contrato usam tabelas/FKs existentes, sem dados novos de endereço ou finanças. Modal user mantém altura fixa 548 px compacta/668 px normal (limitada à viewport), mesma geometria na criação/edição e skeleton com oito controles e duas flags. Seletores seguem as views e os limites globais, sem buscar perfil novamente.

Validação: build desktop, 46 testes de núcleo e sete cenários de interface afetados aprovados nas execuções finais; build backend e 33 testes aprovados, com um teste de Redis externo não executado. Conferidos layout/foco em desktop/mobile, opções globais e modais de pastas, confirmação de conversa, tooltip, tamanhos e alinhamento do skeleton, round-trip de cargo/contrato e preservação dos dados fora do formulário. Prévias com fixtures locais: .cache/screenshots/sophia-conversations-shared-light.png e users-operational-modal-light.png.

## Modais estreitos e foco estrutural — 02/12/2026

Modal global aceita width narrow (320 px, limitado à viewport) sem alterar o padrão 440 px, e returnFocus opcional para resolver o controle de destino depois de mover/remover itens. Snapshot de fechamento preserva também a largura. Confirm usa padding vertical da barra no corpo, acomodando nome e uma frase curta sem scroll. Seletor pesquisável como primeiro filho direto do corpo não recebe margem superior extra. Inputs e botões preservam foco visível; o histórico da Sophia mantém foco/seleção de texto e rolagem por teclado, sem contorno de campo em toda a área.

A lista Sophia reserva seis pixels para evitar recortar contornos de ícones. Conteúdo animado da pasta usa wrapper de recorte com espaço interno para os controles, sem impedir o recolhimento completo.
## Modal universal e avisos — 16/12/2026

Cada diálogo tem um componente próprio na pasta da funcionalidade e usa o `Modal` compartilhado. A prop `onSubmit` monta o formulário e o rodapé padrão, `onConfirm` monta a ação de confirmação, e `footer` atende escolhas e avisos com botões próprios. Os componentes das funcionalidades compõem os campos e botões compartilhados e definem os dados e as ações de cada diálogo.

Validação e falhas operacionais passam pelo toaster global, inclusive durante o uso de um diálogo. Com um modal nativo aberto, o mesmo toaster aparece em um popover dentro dele, acima do conteúdo e acessível pelo teclado. A falha de envio de mensagem continua abaixo da mensagem, com a ação de tentar novamente.

## Botões de ação — 17/12/2026

O desktop usa `Button` para botões primários, secundários, de texto e destrutivos em páginas, abas e modais. `variant` escolhe as cores pelos tokens do tema. `icon` e `iconPosition` definem o ícone, `text` ou os filhos fornecem o conteúdo, e `radius` permite escolher um token de raio quando a composição precisa. O padrão continua totalmente arredondado.

Ações só com ícone usam `iconOnly`, `label` acessível, tooltip compartilhado e tamanhos de densidade e toque do design system. Controles de layout próprio, como linhas da lista de Conversas e áreas de soltar arquivos, usam `variant="bare"` com o mesmo elemento nativo. Links que navegam para outra rota continuam links.

O envio da Sophia usa a variante `blue`, com preenchimento azul e ícone branco nos três temas. O botão conserva a geometria do compositor por `layout="custom"`. As ações secundárias de vínculo de contato em Conversas usam `secondary-raised` para conservar o fundo elevado.

## Estrutura de página — 17/12/2026

`WorkspacePage` é a base das páginas do desktop. O layout padrão fornece margens responsivas, título, navegação da página, ações no cabeçalho e barra opcional acima do conteúdo. A área de conteúdo usa a largura entre as margens. Páginas com cartões ou gráficos acima da tabela usam `scroll` para rolar até a borda da janela.

Início e login usam `layout="full"` para manter suas composições na superfície da janela. Páginas com abas passam os dados pela prop `tabs`. `PageTabs` renderiza os links, indica a aba ativa e mantém a geometria da barra durante o carregamento. A prop `body` recebe os atributos acessíveis e a chave da área de conteúdo, que a rota pode remontar ao trocar de aba.

`SummaryCards` é a base das faixas de métricas usadas em Auditoria, Falhas e RunPod.

`ViewSwitcher` é o seletor compartilhado para alternar visualizações ou filtros na tela atual. Recebe as opções e o valor selecionado, expõe o estado com `aria-pressed` e usa `Button` para texto, ícone e contadores. O Início, as pastas de Clientes e o painel de contexto usam o mesmo componente com os estilos de cada tela.

## Cache de navegação do desktop

`SessionCacheProvider` mantém o cache em memória para a conta aberta na janela. Ao sair da conta, trocar de conta ou fechar a janela, esse conteúdo é descartado. Cada consulta usa uma chave que inclui a lista, a aba ou o registro relacionado e os filtros aplicados.

`useInfiniteData` reaproveita as páginas carregadas e o cursor durante 30 segundos. O cache guarda até 24 resultados de consulta e até 500 linhas por lista paginada. Ao voltar, `DataTable` ou a lista de Conversas restaura a posição da rolagem a partir das linhas disponíveis. Filtros aplicados e posições de rolagem ficam em um conjunto de até 64 entradas durante a sessão. Consultas vencidas ou removidas voltam à primeira página. Alterações reconciliadas pela lista invalidam as demais consultas, preservando a atualização local. Conversas continua atualizando a lista enquanto está visível.

O perfil pessoal e os resumos de Movimentações e Falhas usam o mesmo cache. O resumo de Falhas usa o intervalo do mês como chave e é atualizado quando o estado de uma falha muda. Consultas de detalhe e estados operacionais, como os do RunPod, mantêm suas leituras sob demanda.

`SummaryCards` reserva uma linha para detalhes em cada indicador. Movimentações e Falhas mantêm a mesma altura de faixa quando exibidas com a mesma densidade e disposição de colunas.

`DataTable` recebe os IDs em atualização e mostra o skeleton de cada coluna na linha correspondente. A linha conserva suas dimensões e as demais linhas continuam visíveis. `beginRowUpdate` inicia esse estado antes da escrita e a função que ele retorna encerra o estado no `finally`. As linhas recebem os novos dados quando a escrita é confirmada. Se a operação falhar, o conteúdo anterior reaparece. A transição de opacidade respeita a preferência de movimento reduzido.

## Opções com duas linhas · 21/12/2026

`SearchableSelect` aceita `detailed` quando nomes iguais precisam de uma segunda linha, como os processos de um cliente. Cada opção traz `detail`. A lista mantém a altura padrão, com quatro opções completas no espaço de seis, e rolagem. O modal `fields-selects` atende três seletores e um texto longo, como Nova peça.

## Presença e editor Word · 21/12/2026

Padrão da aplicação (decisão do usuário): onde mais de uma pessoa pode abrir o mesmo registro, todas veem quem está ali e quem edita, e só uma edita por vez.

- `useRecordPresence(kind, id, canEdit)` e `PresencePeople` (`src/components/presence`) atendem qualquer tela. Uma tela nova acrescenta o seu tipo em `presenceKinds`, no backend (`src/presence.ts`) e em `shared/presence.ts`.
- `DocumentEditor` (`src/components/editor`) é a moldura do editor Word. Cada tela informa como abrir o documento. Não criar outra moldura nem carregar scripts do editor na página do Edict.

Consulte [o editor de documentos](22-editor-de-documentos.md).

## Campo de data · 21/12/2026

`DateInput` (`src/components/data/DateInput.tsx`) é o campo de data global: digitação em DD/MM/AAAA (`5/3/1996` vira `05/03/1996`), colagem nos formatos usuais (`1996-03-05`, `5-3-96`, `5 de março de 1996`) e calendário próprio, com o visual dos seletores. O valor é o dia em ISO, vazio enquanto a data não está completa. Um texto que não é data invalida o campo e impede o envio, com aviso no toaster. É usado nas tarefas e no nascimento em Meu perfil. O calendário abre acima dos modais, aceita `min` e `max`, tem visões de dias, meses e anos, atalhos Hoje e Limpar, teclado (setas, Home, End, PageUp, PageDown, Enter e Escape) e respeita tema, densidade e movimento reduzido. Não usar o seletor de data do navegador nem criar outro campo de data.

## Busca digitada e skeleton · 21/12/2026

`FormInput` com `onClear` mostra o `Button` de limpar enquanto há texto e devolve o foco ao campo. Use-o em toda busca digitada; o "x" nativo do navegador fica oculto.

O brilho do `Skeleton` entra pelo canto superior esquerdo e sai pelo inferior direito, em qualquer tamanho. Num bloco com moldura própria, como o editor e o corpo do visualizador, o skeleton ocupa o bloco inteiro; nos demais blocos grandes, usa `--radius-md`, e não a pílula.
