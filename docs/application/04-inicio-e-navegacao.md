# Início e navegação

Revisão de 01/12/2026. O usuário substituiu a topbar de abas pela sidebar curta de ações e pediu correção do contraste, sobretudo no Light. Esta revisão prevalece sobre a composição anterior por abas.

## Recorte atual

Após autenticar e validar o perfil, abrir Início no modo Sophia. A composição mantém cubo desfocado ao fundo e texto nítido, sem cards ou campo com caixa aparente. Corpo de 13–14 px e saudação de 16–18 px acompanham a densidade da janela. O compositor cresce até um limite; o histórico tem rolagem própria.

A aplicação tem uma única barra superior. Marca à esquerda; após entrar, notificações e tema à direita, seguidos de um divisor vertical sutil e dos controles nativos de minimizar, maximizar/restaurar e fechar. Sem ponte desktop, os controles nativos e o divisor não aparecem. No login, o sino não aparece.

A navegação usa uma sidebar flutuante de 44 px, sobreposta à página, com raio de 16 px e afastada das bordas, com botões de ícones e rótulos acessíveis/dicas. Início fica no topo. Na base, perfil fica acima de Configurações (engrenagem), seguido de Sair da conta. A saída usa sempre `--color-close` (`#C33E54`) e ícone branco em qualquer tema. Ela encerra a sessão pela ponte existente e limpa o estado do usuário. Notificações continuam sem serviço conectado.

## Contrato de navegação

- A topbar de abas e seu código foram removidos. Não acrescentar outra faixa de navegação abaixo da barra da janela.
- A sidebar apresenta apenas ações disponíveis, sem páginas fictícias ou ícones sem função.
- Início permanece a página principal; seu ícone retorna ao modo Sophia e preserva os dados da sessão.
- Sophia e Visão geral alternam dentro de Início, preservando conversa e rascunho. Visão geral mantém a saudação anterior; calendário, timeline e tarefas continuam futuros.
- Conversas e pastas pertencem ao painel específico da Sophia à direita e não são a navegação global.
- O painel começa recolhido em todas as resoluções. Abertura/fechamento usam 280 ms, com opacidade/deslocamento e redistribuição da largura no desktop. Conteúdo fica montado; quando recolhido, sai da navegação por teclado e da árvore acessível.
- Abaixo de 900 px, o painel abre sobre o conteúdo como diálogo. Foco fica contido, Escape recolhe e o acionador recupera foco. Criar/selecionar conversa recolhe o painel para liberar a conversa.
- Movimento reduzido desativa as transições. Sair ou trocar a conta descarta chats e pastas da sessão.

## Contraste dos temas

A opacidade anterior do cubo fazia uma grande área preta cobrir o fundo claro e prejudicava a leitura. A Sophia agora limita a decoração por tema: opacidade de 10% nos escuros e 4,5% no Light; a camada preta fica em 12% e 2%, respectivamente. O blur de 18 px afeta só o cubo. O texto discreto do Light passa a `#4C6070`; as demais cores principais dos temas são preservadas. Esses tokens não alteram o cubo do login.

A verificação cobre o contraste do texto sobre os extremos preto/branco possíveis na camada do cubo, além das prévias reais de tela nos três temas. Texto e controles permanecem acima das camadas decorativas.

## Conversas e estado da sessão

Criar conversa/pasta, mover e inativar conversa funcionam somente em memória da sessão autenticada. Enviar adiciona apenas o texto do usuário e informa que o agente ainda não está conectado. Recarregar/sair descarta os dados. Não há persistência de chats, integração com IA ou execução real de tarefas.

A referência visual e os detalhes estão em [Sophia e conversas](08-sophia-e-conversas.md). A imagem aprovada anteriormente serve à composição do fundo/conversa; a navegação segue a revisão atual.

## Visão geral — composição futura em definição

Revisão de 30/11/2026 para a visão geral. A composição de timeline, calendário, tarefas e processos abaixo ainda não está implementada.

As propostas visuais devem usar os tokens de cores reais da aplicação, sem criar uma paleta paralela. Na próxima exploração, partir do Dark Gray padrão: fundo `#121315`, superfícies `#1C1E20`/`#232628`, texto `#EAEAE7`, secundário `#B6B8B3`, discreto `#90958F` e destaque/ação principal `#D5C3A5`. Referência: [tokens da interface](../../edict-desktop-app/src/design-system/tokens.css). A revisão busca hierarquia mais clara e menos caixas e bordas aninhadas; o resultado da imagem ainda depende de avaliação do usuário.

| Região | Conteúdo definido |
| --- | --- |
| Esquerda | Processos fixados para acompanhar o status, à esquerda da timeline |
| Centro | Timeline com a maior largura da composição e campo para criar publicações |
| Direita | Calendário completo do mês vigente, destacando o dia atual, seguido das tarefas do usuário em cards |

As tarefas abaixo do calendário fazem referência ao dia vigente. O comportamento de seleção de outros dias e seus filtros será detalhado depois. A coluna direita não usa o calendário semanal da primeira imagem.

Na timeline, o usuário poderá escrever mensagens e anexar imagens, vídeos e GIFs. O campo de texto cresce durante a escrita até uma altura máxima, cujo valor ainda será definido. Um rodapé sutil dentro do mesmo campo acomoda as ações de mídia e o botão Publicar no canto inferior direito. O botão não fica em uma caixa separada ao lado do campo.

Os atalhos para abrir outras páginas podem permanecer como na primeira proposta visual, enquanto a navegação é refinada. Isso não torna a disposição dos atalhos uma decisão definitiva.

## Auth e perfil

**Meu perfil** abre `#/perfil` pela sidebar, com `WorkspacePage` e a navegação compartilhada de Configurações e Auditoria. O título e as abas mantêm a posição ao alternar. **Meus dados** reúne dados pessoais e endereço em duas colunas quando há espaço, com vínculo profissional na largura do conteúdo. A ação de salvar usa o botão circular com ícone, alinhado à direita abaixo das abas. Nome, gênero, nascimento, e-mail pessoal, celular, endereço e tamanho de roupa são editáveis pelo titular. Gênero é opcional e usa o seletor global com Masculino, Feminino e Outros. CPF, e-mail corporativo e vínculo profissional são de consulta. **Privacidade e LGPD** abre `#/perfil/privacidade` e preserva o rascunho ao alternar as abas. O aviso também está disponível no login. [Projeção e regras do perfil](../database/supabase/users/readme.md#meu-perfil--11122026).

O Supabase Auth autentica. O cadastro em `users.users` é vinculado por `auth_user_id`, distinto do ID do perfil. Usuário e papel precisam estar ativos para entrar. A RPC `users.get_my_profile()` resolve exclusivamente `auth.uid()`, sem parâmetro que permita escolher outro usuário.

O contexto retornado contém ID e nome do perfil, unidade, setor, papel, indicador de admin e códigos de permissões ativas do papel. Não retorna salário, contas, Pix ou outros dados pessoais. O desktop usa a sessão autenticada no processo principal; a interface recebe somente o contexto necessário, sem tokens ou conexões privilegiadas.

O primeiro administrador solicitado foi vinculado à conta Auth existente com unidade e setor ativos. Os registros pessoais e seus identificadores não são incluídos nos SQLs versionados. Admin é definido pelo papel ativo com código `admin`, sem depender de pertencer ao setor TI e sem inventar um catálogo de permissões para semear. As regras de exclusão e integração de audit continuam vigentes.

Somente `authenticated` pode executar essa RPC. As tabelas continuam sem leitura ou escrita direta para clientes; não foram criadas políticas amplas ou concessões individuais por registro. O serviço revalida o perfil ao recuperar a conta e antes de operações locais protegidas. A interface recupera o contexto ao voltar para a janela.

## Feedback visual e sonoro

| Evento | Visual | Som |
| --- | --- | --- |
| Envio do login | Estado de processamento e controles bloqueados | Envio |
| Acesso confirmado, com perfil válido | Transição para Início e foco na saudação | Sucesso |
| Validação ou falha | Campo/mensagem acessível; movimento breve quando permitido | Erro |
| Retorno a Início | Conteúdo correspondente | Toque discreto |
| Saída da conta | Retorno ao login e limpeza da navegação | Saída |

Os sons são locais, respeitam a preferência de silêncio e não impedem operações se o áudio falhar. Não tocar ao digitar ou abrir automaticamente o aplicativo. Movimento reduzido desativa as animações, mantendo os indicadores de estado. Os três temas e a adaptação à largura/altura continuam disponíveis.

## Evolução futura informada pelo usuário

Início deverá reunir calendário, tarefas, processos fixados para acompanhar status, notificações, mensagens entre colegas e uma timeline de publicações do escritório, como divulgação e dicas.

Foram mencionados schemas próprios `notifications` e `timeline` para bases reutilizáveis. Eles não são criados neste incremento. Modelagem, colunas, permissões, vínculos e fluxos desses domínios serão revisados antes dos SQLs e da interface operacional.

## Configurações — 01/12/2026

A engrenagem fica entre perfil e saída e abre `#/configuracoes/integracoes`. A página é acessível pela sidebar; o cadastro de secrets exige admin ativo no serviço e no banco. A conversa da Sophia é preservada ao navegar. A barra da janela não tem border-bottom; a separação dos controles nativos permanece apenas no divisor vertical. Botões de ação usam raio de 12 px, e controles maiores de 16 px. O fluxo e seus limites estão em [integrações](../database/supabase/integrations/readme.md).

Configurações agora registra abas de páginas independentes, importadas por demanda, com Integrações como primeira página. A listagem usa tabela reutilizável e filtros pesquisáveis com paginação real no banco. Consulte [tabelas e filtros](09-tabelas-e-filtros.md).
