# Diagnóstico de organização do Edict

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Conferência em 03/12/2026. Escopo: implementação atual, sem refatoração adicional implícita. Publicado em `20261203-nav-contract-5b94018a147c`; evidências finais no documento 14.

## Estado real

A Sophia coordena o diálogo com LangGraph. O runtime prepara identidade/contexto, processa anexos, fornece um catálogo de capacidades, chama ferramentas/subagentes e conclui o turno no banco. O catálogo contém descrições; documentos e orientações são lidos sob demanda. Contexto recente, resumo da conversa, memória pessoal/do escritório e ensinamento são conceitos distintos.

Há dois subagentes registrados: organização e trained_task. O primeiro consulta o cadastro profissional; o segundo reúne orientações publicadas e fontes autorizadas para análises ensinadas. executeAgentTask aplica objetivo/resultado v1, autorização e cancelamento; permite chamada por código fora do chat. Isso ainda não implementa um fluxo jurídico validado, agenda autônoma ou entrega de tarefas entre pessoas. A fila atual processa turnos Sophia e limpeza documental.

A biblioteca comum fornece leitura de documentos, memórias autorizadas e treinamentos/skills publicados à Sophia e a ambos os subagentes. Disponibilidade global da ferramenta não concede acesso a memórias pessoais alheias nem a fontes privadas de treinamento. Escritas usam executores específicos e validações no banco. A permissão sophia.train/admin governa publicação de conhecimento do escritório.

| Conteúdo | Fonte durável | Uso |
| --- | --- | --- |
| Conversas, pastas, mensagens e resumo | Supabase/sophia | Contexto privado, por usuário/conversa |
| Memórias pessoais e do escritório | sophia.memories | Recuperação autorizada entre conversas |
| Ensinamento e orientações | sophia.trainings/sophia.skills | Fonte integral, entendimento e procedimentos publicados |
| Anexo transitório | documents + volume privado temporário | Extração integral/conclusão no chat; original descartado ao concluir o turno |
| Acervo solicitado explicitamente | Backblaze + metadados/índice em documents | Original e extração integrais; RAG localiza e leitura percorre o todo |

Excluir conversa/pasta apaga seu material transitório exclusivo. Acervo e conhecimento consolidado independente permanecem. Ensino/correção ocorrem pelo chat nos mesmos registros; não há seletor de finalidade ou editor manual do entendimento.

## Pontos que já têm uma base comum

- Contrato e executor em edict-backend/src/agents/execution-contract.ts, subagent.ts e capabilities.ts. Identidade e permissões são fornecidas pelo código, sem vir do pedido ao modelo.
- Autenticação no serviço e funções privadas de escrita; RLS/grants, auditoria e metadados nas tabelas. Credenciais ficam no Vault, fora do desktop.
- UI usa Modal, IconButton, formulários, DataTable, filtros e skeletons compartilhados. Falha de envio pertence à mensagem, com uma única ação de nova tentativa e IDs estáveis.
- SQLs de criação organizados por schema/categoria; sem migrations permanentes ou dados nos espelhos. Banco não duplica os cadastros profissionais em uma base de IA.

## Dívidas observadas e ordem sugerida

| Prioridade | Evidência no código | Tratamento a planejar |
| --- | --- | --- |
| 1 | agents/runtime.ts monta inline ferramentas de memória, ensino, arquivo e histórico, além de coordenar execução | Separar fábricas dessas ferramentas, mantendo o runtime responsável pelo ciclo do turno. Não criar outro servidor/pacote. |
| 1 | trainings.ts reúne SQL, consolidação de fontes, revisão, publicação, leitura e definição do subagente | Separar persistência, processamento e ferramentas conforme os contratos atuais, sem criar tabelas por rotina. |
| 1 | teaching_read retorna a família completa; o fluxo limita resultado de capacidade a 20 mil caracteres | Adicionar leitura paginada para entendimento/famílias extensas antes de aumentar o volume de treinamentos. Hoje pode ocorrer recusa por tamanho. |
| 2 | A consolidação agrupa nomes iguais após normalizar maiúsculas; sinônimos não são equivalência garantida | Definir revisão/consolidação semântica por assunto com testes de conteúdo. Não prometer compactação sem perda. Fonte integral já preservada. |
| 2 | document_search gera embedding mesmo quando há resultado textual transitório | Separar a busca textual do chat da busca vetorial de acervo e medir latência/custo. |
| 2 | Navegação da conversa, transporte, anexos e memórias compartilham SophiaWorkspace.tsx | Extrair estado de envio/anexos e recuperação sem desmontar o histórico ou duplicar componentes globais. |
| 2 | Existem métodos internos list/edit e view de treinamentos sem interface pública após remover o editor rejeitado | Inventariar consumidores e remover o que ficar comprovadamente sem uso, sem reintroduzir edição por formulário. |
| 3 | Specialist nomeia ferramentas e subagentes; kind diferencia; alguns pedidos de ferramenta ainda usam JSON em string | Padronizar nomes e contratos estruturados gradualmente. A ferramenta de arquivo já restringe o argumento às versões realmente disponíveis. |
| 3 | Scripts de conferência repetem configuração transacional e fixtures | Compartilhar suporte dos testes, mantendo rollback e limpeza exclusiva de objetos sintéticos. |

## Limites atuais

Não há garantia de operação offline durável ou de preservação de arquivos ainda não enviados após fechar a aplicação. A nova tentativa mantém o File na sessão aberta; o servidor preserva extração e conclusões após processamento.

O upload ainda acumula em memória até 10 MB por arquivo e cinco por mensagem. Limite ampliado exige upload com streaming, orçamento de memória/concorrência e medições. O processamento tem cobertura explícita; imagens/objetos não lidos não viram conteúdo inventado.

Revisões de ensinamento sobrescrevem os mesmos registros com comparação de conteúdo anterior. A fonte integral e o diálogo permanecem, mas não existe tabela de versões de cada redação da skill. Auditoria não armazena o texto privado.

A leitura por partes permite alcançar todo o documento; o orçamento de um turno limita quanto pode ser usado de uma vez. RAG não é leitura integral automática. Publicar uma skill torna seus critérios acessíveis ao catálogo, sem publicar o arquivo de origem ou alterar pesos do modelo.

Não foi implementada uma biblioteca documental completa, mineração automática entre usuários, avaliação de respostas, execução jurídica validada ou roteamento autônomo de entregas. São próximos contratos a definir, não capacidades já concluídas.

## Recomendação

Consolidar primeiro os limites de responsabilidade e a leitura paginada de ensinamentos. Depois escolher um procedimento real e pequeno para validar trained_task com critérios, fontes, resultado esperado e avaliação humana. Evitar acrescentar novos cadastros/fluxos enquanto esses contratos ainda mudam.
