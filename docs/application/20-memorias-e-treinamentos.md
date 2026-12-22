# Memórias e treinamentos da Sophia

Decisão do usuário em 20/12/2026: a Sophia trabalha com memória pessoal, memória do escritório e treinamentos. As skills foram removidas, com a tabela, as funções, as rotas e a aba, porque eram só texto e se confundiam com treinamento.

| Tipo | O que guarda | Exemplo |
| --- | --- | --- |
| Memória pessoal | O que a Sophia lembra sobre a pessoa. Vale só para ela. | “Prefiro respostas curtas” |
| Memória do escritório | Diretrizes que valem para a equipe. | Uma regra interna de horário |
| Treinamento | Como fazer ou usar alguma coisa, inclusive o próprio Edict. Pode incluir etapas, exemplos, condições e dúvidas identificadas na fonte. | Como registrar um novo atendimento |

Os agentes e suas instruções ficam no código. O usuário ainda vai definir uma tabela de prompts e documentos para enriquecer agentes existentes. O agente avaliará quando usá-la e continuará funcionando sem ela.

## Revisão de 22/12/2026: quatro tipos, com arquivos de referência

Decisão do usuário em 22/12/2026, implementada no mesmo dia. Substitui a tabela acima.

| Tipo | Para quem | O que guarda | Quem lê |
| --- | --- | --- | --- |
| Memória pessoal | A pessoa | Preferências dela | Só a Sophia |
| Memória do escritório | Pessoas e agentes | Regras curtas que valem para todos ("nunca X", "sempre Y") | Todos os agentes, como orientação |
| Treinamento | Colaboradores | Capacitação interna: procedimentos, como usar o Edict, rotinas | A Sophia, para ensinar e responder "como faço X?". Os agentes não executam a partir dele. |
| Instrução | Agentes | Como fazer o trabalho: redação de peças, textos fixos, critérios de leitura e qualidade | Qualquer agente, quando a ficha mostrar que serve |

- **Mesmo limite de texto.** Memória pessoal, memória do escritório, procedimento do treinamento e instrução vão até 32.000 caracteres. O nome do treinamento continua com até 120.
- **Instrução sem vínculo a agente.** Uma linha é só o texto (`notes`), sem título nem descrição, e não é ligada a nenhum agente.
- **Arquivos de referência.** Treinamentos e instruções aceitam PDF e DOCX já na criação: até 10 arquivos por registro, cada um com até 10 MB. Memórias pessoais e do escritório não têm anexos nem ficha (decisão do usuário em 22/12/2026): são texto curto, que já é a própria ficha, e nada consome arquivos ligados a elas. O original fica no Backblaze, em `ai/materials/`. O texto extraído também fica no Backblaze. No banco ficam só a referência e a ficha, em texto puro, sem JSON e nunca o arquivo.
- **Ficha de contexto, uma por registro.** Cada arquivo é lido, como na leitura documental do cliente. Depois, a ficha do registro junta o que a pessoa escreveu no campo (o que ela quer) com o que os arquivos trazem (o que cada documento faz). Uma única ficha por treinamento ou instrução, em texto puro, objetiva e explicativa: do que trata, quando usar, o que pede e o que cada arquivo acrescenta. Ela fica com até 2.000 caracteres, sem repetir o conteúdo; o texto integral continua disponível para leitura. A ficha só é refeita quando o texto ou algum arquivo muda, pelo hash do conjunto.
- **Quando a ficha é feita (22/12/2026, implementado para treinamentos e instruções).** Em segundo plano, sem segurar o salvamento: salvar o treinamento ou a instrução, anexar, substituir ou remover um arquivo põe na fila de processamento do worker o job `knowledge.context` (um por registro). Ele lê os arquivos ainda não lidos de quem os enviou (Agente de Leitura de Documentos) e escreve a ficha pelo nível `knowledgeContext` do `FLOW_MODELS`, só quando o hash do conjunto mudou. A ficha não aparece na tela. Rotas: `GET /v1/sophia/knowledge-files`, `POST /v1/sophia/knowledge-files` (envio, com `replaces` para substituir) e `POST /v1/sophia/knowledge-files/:id/delete` (`edict-backend/src/knowledge-files.ts`).
- **Uso pelos agentes.** O agente recebe a lista de fichas, escolhe pelo pedido o que serve e abre o texto integral em partes, só do que escolheu. Quando a lista crescer, as fichas passam a ser buscadas por semelhança antes de chegar ao agente.
- **Treinamento sem título (22/12/2026).** O treinamento é só o procedimento: sem nome, sem dúvidas separadas (ficam no próprio texto) e sem cópia da fonte em jsonb (`source_content`/`questions` saíram). A lista mostra o começo do texto, e a Sophia busca pelo texto e pela ficha (`find_training`/`read_training`). Criado pelo chat, os anexos usados como fonte vão ao Backblaze na confirmação e viram arquivos do treinamento; um anexo cujo original já venceu fica de fora, com o conteúdo no texto.
- **Instruções nos agentes (22/12/2026).** `find_instruction` devolve a ficha de cada instrução e `read_instruction` lê o texto e o texto extraído dos arquivos, em partes. Todo agente com `instructions` na ficha (Sophia, Conhecimento Organizacional, Registros do Sistema, Criação e Correção de Peças) as recebe; as peças escolhem instruções em vez de treinamentos e registram as usadas em `pleadings.generation_instructions`.
- **Instruções como capacidade de todos.** Não existe agente próprio para seguir instruções: o Agente de Tarefas Treinadas saiu (22/12/2026). Cada agente consulta as instruções pertinentes ao próprio trabalho pelas mesmas ferramentas.
- **Orientação, não prova.** Instrução, treinamento e memória orientam o trabalho e nunca servem de prova.
- **Tela.** Memórias ganha a aba Instruções, no mesmo padrão de tabela. Cada aba tem o seu modal, com o que aquele tipo precisa:

| Aba | Campos do modal |
| --- | --- |
| Pessoais | Texto da memória |
| Escritório | Texto da regra |
| Treinamentos | Nome, procedimento e anexos |
| Instruções | Texto da instrução e anexos |

Pessoais e Escritório usam o modal de texto (`text`), que abre baixo e cresce com o texto até a altura máxima, com a rolagem dentro do campo. Treinamentos e Instruções (aba `#/inicio/memorias/instrucoes`, rotas `/v1/sophia/instructions`, `edict-backend/src/instructions.ts`) usam a casca `Modal` no tamanho `split` (22/12/2026): duas colunas com altura fixa (1000×600 normal, 860×480 compacto, limitado à viewport), cada uma rolando por dentro, com uma extensão própria por aba na pasta da rota. À esquerda, o componente global `AttachmentPanel` (`src/components/attachments`): área tracejada para soltar ou escolher arquivos, a contagem (`3/10`), a dica de tipos e tamanho e uma linha baixa por arquivo, com o estado (Enviando…, Lendo…, Sem leitura) e dois botões, Substituir e a lixeira vermelha (`Button iconOnly` `danger`). À direita, o texto (no treinamento, nome e procedimento). Num registro que já existe, anexar, substituir e remover valem na hora; num registro novo, os arquivos ficam na janela e são enviados depois de salvar. Recusas, como o 11º arquivo, um tipo fora de PDF/DOCX ou um arquivo acima de 10 MB, vão para o toaster. Em telas estreitas as colunas empilham.

O desenho das tabelas está no [schema sophia](../database/supabase/sophia/readme.md#instruções-e-arquivos-de-referência--em-desenho-22122026).

A Sophia consulta treinamentos ativos pelo título ou pelo assunto, usando termos do título e do conteúdo. A busca considera trocas de letras vizinhas e prioriza correspondências no título. O catálogo retorna prévias. A Sophia lê o conteúdo em partes quando a resposta depende do procedimento e pede esclarecimento se houver mais de uma orientação plausível.

## Confirmação pelo chat

A Sophia identifica a intenção pelo contexto e pelo resultado que a pessoa quer. Se houver dúvida, nomeia as ações em linguagem de escritório, por exemplo, “Você quer criar uma memória do escritório ou um treinamento?”.

Ao receber um pedido de ensino ou memória, a Sophia apresenta o tipo, o conteúdo e o alcance propostos. Uma resposta como “pode” confirma a proposta anterior quando a intenção está clara no contexto. Se o conteúdo ou alcance mudar, a Sophia apresenta a versão atualizada para confirmação. A confirmação salva o que foi mostrado e disponibiliza o registro no alcance indicado.

Cada pessoa gerencia só as próprias memórias pessoais. As memórias do escritório e os treinamentos são abertos a qualquer usuário ativo. Na página de Memórias, as abas Pessoais, Escritório e Treinamentos compartilham tabela, filtros, criação, edição e exclusão. Ao confirmar a exclusão, o modal fecha, a linha fica em “Excluindo…” e a interface permanece disponível. Uma falha oferece nova tentativa na linha. O banco controla autoria, exclusão lógica e auditoria.

## Fontes e acervo

Anexos comuns são transitórios. O original fica no volume privado durante o processamento. A conversa conserva a extração integral e a conclusão até sua exclusão. Imagens PNG, JPEG e WebP podem ser lidas por visão. Quando o anexo serve de fonte a um treinamento confirmado, o registro guarda a extração integral e a referência ao documento usado, sem arquivamento automático.

O acervo no Backblaze depende de um pedido explícito enquanto o original está disponível. Quando a última referência ativa de chats e treinamentos a um arquivo de acervo usado como fonte for excluída, o worker remove o original e o texto extraído. O registro técnico e sua auditoria permitem controlar a operação e repetir a limpeza em caso de falha. Um arquivo do acervo independente continua disponível para o dono.

Treinamentos preservam seus registros e fontes confirmadas quando o chat de origem é excluído. A revisão de um registro pelo chat mantém a versão vigente até a confirmação.
