# Início e navegação por abas

Base visual do Nav aprovada e implementação inicial em 30/11/2026. O checkpoint anterior é `4e76da5`; esta revisão evolui a saudação inicial para a interface de conversas.

## Recorte atual

Após autenticar e validar o perfil, abrir Início no modo Nav. A composição usa cubo desfocado ao fundo, camada preta e texto nítido, sem cards ou campo com caixa aparente. A saudação vem do nome do perfil; corpo de 13–14 px e títulos de 16–18 px reduzem o tamanho da proposta visual. A escrita cresce até um limite e o histórico possui rolagem própria.

Conversas e pastas são organizadas em memória por sessão: criar conversa e pasta, mover conversa, recolher e inativar conversa. Enviar adiciona somente o texto do usuário ao histórico da interface e informa que o agente ainda não está conectado. Não há persistência de chats, integração com IA ou ações reais do Nav. Sair/recarregar descarta esses dados. O compositor e o histórico são preservados ao alternar para Visão geral, que ainda contém somente a saudação anterior.

A barra desktop permanece acima da topbar de navegação. No login, contém marca, tema e controles nativos; após entrar, o tema passa à topbar inferior, que apresenta abas e, à direita, sino, tema e perfil. Perfil consulta os dados já carregados, sem edição; notificações ainda não têm um serviço conectado. Não adicionar controles de som ou saída. A organização de chats à direita pertence somente ao Nav, não é uma sidebar global.

O X de abas adicionais é neutro em repouso e usa o vermelho existente `#C33E54` com ícone branco no hover/foco. Início continua fixa e sem X. Mais detalhes e a [imagem aprovada](../design/nav/base-inicial.png) estão em [Nav e conversas](08-nav-e-conversas.md).

## Visão geral — composição futura em definição

Revisão de 30/11/2026 para a visão geral. A composição de timeline, calendário, tarefas e processos abaixo ainda não está implementada.

As propostas visuais devem usar os tokens de cores reais da aplicação, sem criar uma paleta paralela. Na próxima exploração, partir do Dark Gray padrão: fundo `#121315`, superfícies `#1C1E20`/`#232628`, texto `#EAEAE7`, secundário `#B6B8B3`, discreto `#90958F` e destaque/ação principal `#D5C3A5`. Referência: [tokens da interface](../../next-desktop-app/src/design-system/tokens.css). A revisão busca hierarquia mais clara e menos caixas e bordas aninhadas; o resultado da imagem ainda depende de avaliação do usuário.

| Região | Conteúdo definido |
| --- | --- |
| Esquerda | Processos fixados para acompanhar o status, à esquerda da timeline |
| Centro | Timeline com a maior largura da composição e campo para criar publicações |
| Direita | Calendário completo do mês vigente, destacando o dia atual, seguido das tarefas do usuário em cards |

As tarefas abaixo do calendário fazem referência ao dia vigente. O comportamento de seleção de outros dias e seus filtros será detalhado depois. A coluna direita não usa o calendário semanal da primeira imagem.

Na timeline, o usuário poderá escrever mensagens e anexar imagens, vídeos e GIFs. O campo de texto cresce durante a escrita até uma altura máxima, cujo valor ainda será definido. Um rodapé sutil dentro do mesmo campo acomoda as ações de mídia e o botão Publicar no canto inferior direito. O botão não fica em uma caixa separada ao lado do campo.

Os atalhos para abrir outras páginas podem permanecer como na primeira proposta visual, enquanto a navegação é refinada. Isso não torna a disposição dos atalhos uma decisão definitiva.

Na topbar de navegação, abaixo da barra desktop, os botões de ação ficam à direita, nesta ordem: sino de notificações, troca de tema e perfil. O sino fica imediatamente à esquerda do tema. O perfil dará acesso à consulta/atualização dos próprios dados, incluindo a intenção de alterar ou redefinir a própria senha. Os campos editáveis, a validação e a relação com o fluxo administrativo de recuperação de senha serão detalhados antes da implementação. Não adicionar controles de som ou saída à topbar.

A barra desktop mantém somente marca e controles nativos na proposta; o botão de tema migra para a topbar inferior. Preservar saudação e tipografia compactas, sem sidebar ou rodapé da página. O rodapé do campo de publicação é interno ao componente e não é um rodapé global.

## Início com duas visualizações — Nav e Visão geral

O usuário propôs duas visualizações dentro da mesma aba Início: conversa com **Nav**, o agente que coordena os agentes do Next, e a composição de calendário, tarefas, processos fixados e timeline. O cubo preto translúcido é a identidade visual do Nav. A implementação inicial abre no Nav; a persistência da preferência entre sessões ainda será definida.

A proposta de alternância usa um seletor compacto `Nav | Visão geral` no conteúdo do Início. Trocar a visualização deve preservar conversa, rascunho e posição da outra visualização; não criar outra aba para cada modo. O painel de conversas/pastas pertence ao modo Nav e pode ser recolhido; não é uma sidebar global de navegação. Na revisão mais recente, o modo Nav passa a ter uma composição contínua, sem caixas aparentes: cubo desfocado ao fundo, camada preta acima dele e textos nítidos em primeiro plano. A organização à direita fica discreta, sem moldura; o compositor cresce até um limite e respostas extensas usam a área de leitura com rolagem. Mudanças de cor do cubo representarão estados reais como escuta, leitura, pensamento e resposta; o mapeamento de cores ainda será revisado.

A referência é a interface do Friday fornecida pelo usuário. O estudo aproveita a composição do palco, do campo de mensagem e do painel lateral, adaptando esfera para cubo e usando os tokens do Next. O desenho completo e as alternativas de armazenamento estão em [Nav e conversas](08-nav-e-conversas.md). A interface do Nav já está implementada com estado de sessão; agente e histórico sincronizado permanecem pendentes.

## Contrato de navegação

- Início é a aba inicial, fixa, sem botão de fechar.
- Próximas páginas serão abertas em abas da aplicação; abrir novamente uma página já aberta seleciona sua aba existente.
- Revisão visual de 30/11/2026: abas adicionais mantêm X discreto e neutro em repouso. O fundo vermelho permanente da imagem foi rejeitado. A proposta em avaliação usa o token existente `--color-close` (`#C33E54`) no hover e no foco visível, com X branco nesse estado; não criar outro vermelho. Fechar uma aba apenas fecha sua visualização, sem excluir seus dados. A revisão já está aplicada ao componente de abas.
- Fechar a aba ativa seleciona a vizinha; fechar outra aba preserva a seleção atual. Início permanece disponível.
- A navegação é controlada pela aplicação, sem criar novas janelas Electron. Cada nova página deverá registrar seu conteúdo e os requisitos de acesso.
- Trocar ou encerrar a sessão limpa as abas anteriores. Abas não são persistidas entre contas.
- A barra usa tablist/tab/tabpanel, seleção acessível e teclas de direção, Home, End e Delete nas abas fecháveis.
- Apenas a aba Início está disponível neste recorte. O comportamento de abertura/fechamento fica preparado para as próximas páginas, sem criar telas vazias fictícias.

## Auth e perfil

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
| Navegação ou fechamento de aba | Seleção e conteúdo correspondentes | Toque discreto |
| Saída da conta | Retorno ao login e limpeza da navegação | Saída |

Os sons são locais, respeitam a preferência de silêncio e não impedem operações se o áudio falhar. Não tocar ao digitar ou abrir automaticamente o aplicativo. Movimento reduzido desativa as animações, mantendo os indicadores de estado. Os três temas e a adaptação à largura/altura continuam disponíveis.

## Evolução futura informada pelo usuário

Início deverá reunir calendário, tarefas, processos fixados para acompanhar status, notificações, mensagens entre colegas e uma timeline de publicações do escritório, como divulgação e dicas.

Foram mencionados schemas próprios `notifications` e `timeline` para bases reutilizáveis. Eles não são criados neste incremento. Modelagem, colunas, permissões, vínculos e fluxos desses domínios serão revisados antes dos SQLs e da interface operacional.
