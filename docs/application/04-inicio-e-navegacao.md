# Início e navegação por abas

Decisões de 30/11/2026. O incremento atual contém somente a página Início com saudação ao usuário autenticado. O checkpoint anterior foi registrado em `a1271c3`, antes destas alterações.

## Recorte atual

Após autenticar, carregar e validar o perfil, abrir Início e mostrar `Olá, <nome do perfil>.`. Não derivar o nome do e-mail nem fixar o nome de uma pessoa no código. A saudação usa tipografia compacta de 18 a 22 px, ajustada por largura e altura, com espaçamentos de 20 a 40 px. A página não contém cards, rascunho do assistente, painel de conta conectada, sidebar, rodapé ou conteúdo de demonstração.

A barra do aplicativo desktop permanece no topo, com identidade, tema e controles nativos da janela. Logo abaixo fica a única topbar de navegação, somente com as abas, sem ícones de som ou saída da sessão. As abas não ficam dentro da barra desktop. Não criar sidebar ou outra barra adicional.

## Contrato de navegação

- Início é a aba inicial, fixa, sem botão de fechar.
- Próximas páginas serão abertas em abas da aplicação; abrir novamente uma página já aberta seleciona sua aba existente.
- Abas adicionais têm um botão de ação com X branco sobre fundo vermelho, usando a variante destrutiva reutilizável dos componentes. Não usar apenas o ícone vermelho sobre fundo transparente.
- Fechar a aba ativa seleciona a vizinha; fechar outra aba preserva a seleção atual. Início permanece disponível.
- A navegação é controlada pela aplicação, sem criar novas janelas Electron. Cada nova página deverá registrar seu conteúdo e os requisitos de acesso.
- Trocar ou encerrar a sessão limpa as abas anteriores. Abas não são persistidas entre contas.
- A barra usa tablist/tab/tabpanel, seleção acessível e teclas de direção, Home, End e Delete nas abas fecháveis.
- Neste incremento apenas Início está disponível. O comportamento de abertura/fechamento fica preparado para as próximas páginas, sem criar telas vazias fictícias.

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
