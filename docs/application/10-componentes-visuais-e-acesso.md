# Superfície, modais, filtros e acesso memorizado

Revisão solicitada em 01/12/2026. Substitui os tratamentos anteriores que deixavam Início e Configurações com fundos diferentes, filtros aplicados na seleção e formulários inline.

## Superfície e texto

`ApplicationShell` renderiza a única barra da janela e a superfície comum de login, Início e Configurações. O fundo segue o padrão de Configurações, pelo token de background. A decoração do Nav não pode tingir a página inteira ou produzir uma emenda na barra.

A fonte comum passa a Segoe UI regular, sem a variante Variable, sem itálico e sem espaçamento negativo nos títulos das páginas. Texto principal/secundário no Light usa cinzas neutros, com azul apenas nos acentos; Dark Gray usa cinzas neutros e o acento champanhe existente. Mensagens de sucesso usam o mesmo tom neutro do texto em todos os temas, sem verde. Vermelho de erro/saída permanece.

O cubo continua o componente WebGL compartilhado com o login, arredondado, preto translúcido e rotacionando lentamente nos três eixos. No Nav, largura máxima de 660 px, blur de 12 px, opacidade 70% nos escuros e 24% no Light. A camada preta é restrita à área do cubo e desaparece suavemente nas bordas. Não altera o fundo da janela nem borra o texto.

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

Prévias reais em `next-desktop-app/.cache/screenshots/nav-corrected-*.png`, `modal-corrected-*.png` e `settings-table-*.png`, produzidas com dados fictícios de teste.


## Arredondamento full e azul do Light

Correção explícita posterior em 01/12/2026: botões usam `--radius-full: 9999px`, com ações de ícone circulares, botões com texto em pílula e extremidades da sidebar totalmente arredondadas. Esse padrão substitui os raios anteriores de 12/16 px nos botões. Modais e painéis mantêm seus raios de contêiner.

No Light, ação principal azul `#2563EB`, hover e acentos `#1D4ED8`, texto sobre a ação branco `#FFFFFF`, foco azul e seleção/hover com transparência do mesmo azul. Esses tokens substituem os tons anteriores `#385B70`, `#446E85` e seus derivados. Botões de adicionar, login, salvar/aplicar e estados de seleção usam a mesma base. Saída e exclusão continuam no vermelho já definido.


Os botões de ícone usam exclusivamente o componente global `IconButton`, com tamanhos xs/sm/md definidos nos tokens como quadrados de 28/32/36 px e tamanho de toque de 40 px. A barra usa sm, com redução para 28 px em telas estreitas. Páginas não sobrescrevem largura/altura ou raio. Fechar a janela usa a variante global danger-hover; não há regra particular deformando o botão em 38 × 32 px.

Revisão do modal após o checkpoint `fe746cf`: tamanho fixo por variante, 440×600 px no cadastro e 440×360 px nos compactos, limitado à viewport. O corpo ocupa o espaço restante entre header/footer e recebe rolagem interna. Cadastro de secrets mantém um editor único e lista de nomes de rascunhos, sem expandir o modal a cada item.
