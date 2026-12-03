# Contrato comum de execução de subagentes

Implementação autorizada em 03/12/2026. Implementado e publicado na VPS em `20261203-nav-contract-5b94018a147c`; validação no documento 14.

Cada subagente recebe objetivo, contexto da execução e ferramentas autorizadas, sem escolher a identidade do solicitante. O código fornece actor, conversationId/requestId quando houver chat, fontes disponíveis, prazo/cancelamento e revalidação de acesso. Não expor permissões como conhecimento sobre o usuário nem aceitar identidade/modelo escolhidos por documentos.

O resultado usa versão 1: especialista, situação completed/clarification/unavailable, texto, fontes realmente consultadas e consumo. Ausência e dúvida são resultados, não fatos inventados. A Nav conversa com a pessoa e usa esses resultados; o mesmo executor pode ser chamado por código de worker sem depender da interface da Nav. Isso não cria agendamentos autônomos ou fluxos jurídicos por si só.

Biblioteca comum de leitura: documentos autorizados, memórias confirmadas pessoais/do escritório e orientações publicadas com sua base comum. Cada fluxo mantém seu objetivo específico e suas próprias consultas adicionais. O catálogo contém descrições e contratos; os textos completos são carregados somente quando necessários. Ferramentas compartilhadas não permitem escrita. Mutação requer executor específico, pedido do usuário e autorização atual.

Anexar é transitório por padrão. A intenção vem do diálogo: analisar mantém contexto do chat; ensinar consolida procedimentos; guardar no acervo preserva o original. Durante o turno o original temporário permanece disponível para eventual arquivamento explícito. Ao concluir o turno, originais transitórios prontos são descartados. Arquivar depois do descarte exige reenviar o original; extração/conclusões continuam acessíveis. Arquivamento não publica a fonte ao escritório.

A promoção ao acervo mantém os mesmos IDs de documento/versão, grava original e extração integrais no Backblaze e cria índice recuperável. SQL revalida dono, conversa e pedido ativo; audit não recebe conteúdos ou credenciais. Uma falha não pode autorizar remoção de arquivos de outros projetos ou registros. Ensinamentos corrigidos pelo chat mantêm os IDs e critérios não alterados. Sem modal de entendimento ou seletor de finalidade.


O formato de pedido pode ser fechado por capacidade. O arquivamento aceita somente um UUID das fontes efetivamente disponíveis na conversa, validado no schema antes de executar e revalidado no SQL. Não enviar JSON serializado como enum de string: a API rejeita literais com aspas nesse formato.
