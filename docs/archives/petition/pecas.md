# Peças no RMadv

O módulo de Peças automatiza a preparação e a correção de petições a partir de tarefas do ADVBOX, documentos do cliente e modelos jurídicos do escritório. A IA analisa as provas, seleciona o modelo, preenche a minuta e revisa o conteúdo. O responsável confere e edita o DOCX dentro do RMadv e, após concluir a peça, pode publicá-la no Google Drive.

Este documento descreve a implementação V2 disponível no código em 18/12/2026. A geração está implementada para iniciais e correções do Previdenciário. O banco já contempla também Consumidor e Trabalhista. A ativação do fluxo V2 depende de `PECAS_AGENTE_V2=1`.

## 1. Banco de dados

O Supabase central (RMdata) concentra o módulo no schema `pecas`. As principais tabelas são as seguintes.

| Tabela | Responsabilidade |
| --- | --- |
| `casos` | Processo e cliente do ADVBOX, vínculo com o cliente interno e pasta do Drive. |
| `tarefas` | Post do ADVBOX, tipo, descrição, prazo, responsáveis, setor, classificação e situação interna. |
| `setores`, `grupos_advbox`, `tipos_tarefa_advbox`, `tipos_processo_advbox` | Configuração dos setores, tipos de tarefa habilitados e mapeamento dos tipos de processo para benefícios previdenciários. |
| `sincronizacoes`, `pendencias_classificacao` | Controle da importação, retomada da paginação e classificação manual de tarefas. |
| `roteiros`, `roteiro_versoes`, `roteiro_aplicacoes` | Catálogo dos treinamentos da IA, versões das instruções e anexos e contextos de aplicação. |
| `operacoes` | Fila de triagem, criação, revisão e publicação, com reservas, tentativas, erros, progresso, resultado e auditoria. A geração referencia a versão do roteiro utilizada. |
| `documentos` | Rascunho da tarefa, referência ao arquivo, expiração, aprovação e publicação. |
| `sessoes_edicao`, `presencas_documento`, `eventos` | Sessões de edição e suas revisões, estrutura de presença e histórico de eventos da tarefa. |
| `agencias_inss`, `agencias_inss_municipios`, `jurisdicoes_municipios` | Cadastros de referência para o endereçamento. |
| `jurisprudencia_temas`, `jurisprudencia_processos`, `auditoria_jurisprudencia` | Referências jurisprudenciais e auditoria de utilização. |

Um caso pode ter várias tarefas, cada tarefa pode ter operações e documentos, e cada documento pode ter sessões de edição. A unicidade por conta e identificador externo evita a duplicação de processos e posts. O estado interno da tarefa é controlado independentemente do status recebido do ADVBOX.

As views `vw_pecas_previdenciario`, `vw_pecas_consumidor` e `vw_pecas_trabalhista` são projeções da mesma base. O backend acessa o banco por RPCs do schema `core`, com validação de acesso na API, RLS nas tabelas e permissões específicas para o serviço de importação.

Implementação no banco ([tabelas](database/supabase/pecas/01_pecas_tables.sql), [views](database/supabase/pecas/02_pecas_views.sql) e [RPCs](database/supabase/core/03_core_functions.sql)).

## 2. Entrada das tarefas e geração

O contêiner `pecas-worker` consulta o ADVBOX pelos IDs de tipos de tarefa habilitados. Por padrão, roda a cada cinco minutos, consulta hoje e ontem e reconsulta tarefas em aberto. Confere o processo vinculado, identifica o setor e encaminha classificações inconclusivas para conferência manual.

A geração automática é iniciada pela rota interna `/api/internal/peticoes/worker`, acionada pelo worker de petições. A geração manual é iniciada pelos botões **Gerar peça** ou **Corrigir peça** na tela de Peças. Ambas compartilham quatro vagas de execução e permitem uma geração simultânea por processo. O banco controla a reserva, sua expiração e as tentativas de recuperação. A fila automática considera a data de entrada configurada para o setor, o tipo de tarefa e a existência de treinamento publicado aplicável.

Código do [importador ADVBOX](../ops/pecas-worker/worker.mjs), da [fila automática](../app/api/internal/peticoes/worker/route.ts) e da [geração manual](../app/api/processos/pecas/gerar/route.ts).

## 3. Treinamento da IA e modelos de peças

Em **Gerenciar treinamento da IA**, usuários autorizados cadastram roteiros por benefício, com possibilidade de restringir o setor e o tipo de tarefa. Cada roteiro contém dois conjuntos de instruções, **Criação** e **Revisão**, e até 12 anexos DOCX ou PDF de 4 MiB cada.

O treinamento ocorre por meio de prompts e documentos fornecidos como contexto à IA em cada execução. As versões publicadas são imutáveis. Ao publicar outra versão, a anterior é arquivada, preservando instruções, aplicações e arquivos utilizados nas gerações anteriores. Os anexos ficam em um volume privado do serviço do editor, identificados por UUID e revisão SHA-256.

O sistema identifica o benefício pelo tipo de processo do ADVBOX e busca um roteiro publicado aplicável. Aplicações específicas por tarefa têm prioridade. Falta de vínculo, ausência de treinamento ou empate entre roteiros gera necessidade de conferência.

Os DOCX com marcadores `{{campo}}` funcionam como modelos preenchíveis. Os demais DOCX e PDFs fornecem referências de conteúdo e redação. A IA escolhe o modelo apropriado entre os candidatos usando título, finalidade, campos disponíveis, descrição da tarefa e provas do processo.

O treinamento de BPC/LOAS à pessoa com deficiência, por exemplo, possui sete modelos derivados dos documentos LIA do escritório, cobrindo concessão geral, Bolsa Família, renda atribuída, vínculo encerrado, requerimento sem decisão, menor com pensão e restabelecimento. Cada um tem a estrutura própria do cenário correspondente. Os arquivos foram preparados junto com os respectivos prompts de criação e revisão em [treinamento LOAS](../artifacts/treinamento-loas-deficiente-2026-12-17/).

Código da [seleção e leitura do treinamento](../src/server/pecas/treinamentoPeticao.ts) e do [modal do catálogo](../src/components/pecas/PecasRoteirosModal.tsx).

## 4. Como a IA preenche e revisa a peça

O agente usa a OpenAI Responses API, com o modelo `gpt-6-luna` e nível de raciocínio `medium` definidos atualmente em [config.json](../ops/peticoes/config.json). As chamadas usam saídas JSON estruturadas, validadas com Zod, e `store: false`.

1. **Contexto.** Resolve a pasta do processo pelo índice do Drive e vincula-a ao cliente. Lê a descrição da tarefa, cadastro do ADVBOX e documentos disponíveis, como identidade, procuração, processo administrativo, laudos, comprovantes e cálculos. Extrai texto de PDFs e DOCX, envia imagens e renderiza páginas relevantes de PDFs para análise visual. Arquivos ignorados e leituras parciais são registrados.
2. **Seleção do modelo.** A IA identifica a situação comprovada e retorna o ID do DOCX aplicável. Caso faltem elementos para escolher com segurança, a geração registra uma pendência. Para criação com roteiro composto somente por referências, existe a base universal corrigida do escritório. Nas correções, é necessário localizar o DOCX existente no processo.
3. **Criação.** A IA recebe as instruções publicadas, as provas, as referências jurídicas e a lista de campos do DOCX escolhido. Retorna uma estrutura com chaves, textos, referências às fontes e pendências. Por exemplo, `{{qualificacao}}`, `{{valor_causa}}` e `{{fundamentacao}}` recebem conteúdo específico do caso. Em uma correção com modelo, a peça existente também integra o contexto para reaproveitamento do conteúdo pertinente.
4. **Validação e preenchimento.** O backend valida os campos e as referências fornecidas. Consulta cadastros de jurisdição e agência do INSS e preenche diretamente os campos que cabem ao sistema, inclusive data e responsável da tarefa. Informações indispensáveis em aberto recebem `[A conferir: ...]`. Os modelos orientam a estrutura e a redação, enquanto as provas sustentam os dados do cliente.
5. **Revisão.** Uma segunda chamada à IA usa o prompt de revisão da mesma versão do treinamento e analisa o documento preenchido em conjunto com as evidências. Retorna ajustes por número de parágrafo, trecho original, substituição proposta, fontes e pendências. O código valida as citações, a correspondência dos trechos e a possibilidade de edição de cada campo. Quando o roteiro oferece somente referências, a correção trabalha sobre o DOCX preexistente.
6. **Resultado.** O DOCX fica pronto para conferência humana. O banco registra treinamento e modelo selecionados, referências, fontes por trecho, pendências, ajustes aplicados e metadados da execução, incluindo consumo e duração das etapas.

Código da [orquestração do agente](../src/server/peticoes/agente/servico.ts), das [chamadas à IA e validação](../src/server/peticoes/agente/modelo.ts) e da [leitura de provas](../src/server/peticoes/agente/arquivos.ts).

## 5. Formatação e estilização do Word

O DOCX original é a base visual da minuta. Ele contém timbre, cabeçalho, rodapé, margens, estilos, fontes, tabelas, títulos e estrutura das seções. A IA retorna conteúdo textual estruturado e o servidor aplica esse conteúdo ao arquivo.

A implementação usa `JSZip` para abrir o pacote DOCX e `@xmldom/xmldom` para manipular o XML do Word (OpenXML). O preenchimento preserva a formatação dos trechos variáveis, inclusive negritos na qualificação. Na revisão automática dos modelos, as alterações ficam restritas aos campos variáveis, preservando os títulos, o texto fixo e as assinaturas reconhecidas. Seções opcionais vazias e seus títulos são removidos, com renumeração dos títulos subsequentes.

Antes de disponibilizar o arquivo e após cada gravação do editor, o backend normaliza o idioma para português do Brasil, protege as linhas das tabelas contra divisão entre páginas, preserva as bordas e destaca em vermelho as marcações de conferência. Nos modelos LOAS, o bloco de assinatura recebe o nome dos responsáveis da tarefa, uma linha em vermelho para preenchimento manual e as duas assinaturas fixas do escritório.

Código da [manipulação do DOCX](../src/server/peticoes/agente/docx.ts), da [preparação para edição](../src/server/peticoes/editor/idiomaDocx.ts) e das [assinaturas](../src/server/peticoes/agente/assinaturasDocx.ts).

## 6. Editor, conferência e publicação

O RMadv incorpora o **ONLYOFFICE Document Server**, executado em Docker na infraestrutura do escritório, para editar o arquivo Word (`.docx`) diretamente no navegador. A tela reúne o resumo da tarefa, os documentos do processo, as pendências da IA e o editor, com possibilidade de baixar o rascunho.

Os rascunhos ficam em um banco SQLite dentro de um volume privado e persistente, separado do cache do ONLYOFFICE, com validade de 48 horas. A comunicação usa configurações e URLs assinadas com JWT e autenticação entre serviços. O Supabase registra a sessão e a revisão do documento. Enquanto uma pessoa edita, os demais podem abrir em leitura. O salvamento e o encerramento da edição disparam callbacks que atualizam o DOCX no volume, com controle de revisão para evitar sobrescritas concorrentes. Uma sessão de escrita aberta bloqueia nova geração e publicação.

Com a conferência concluída, o responsável usa **Concluir**, que aguarda a gravação da edição e registra a aprovação e a situação interna `concluida`. Depois, a ação **Publicar no Drive** grava o DOCX aprovado, mantendo os documentos preexistentes. A saída normal é `CPF - PETIÇÃO INICIAL - RMADV.docx` na pasta do cliente, após validar a pasta do processo vinculada. A publicação reserva um identificador no Drive para que novas tentativas da mesma operação possam recuperar a gravação. Após confirmação, o documento passa a `publicado`.

Código da [configuração Docker do editor](../ops/peticoes-editor/compose.yml), da [abertura da edição](../app/api/processos/pecas/edicao/route.ts), do [callback de gravação](../src/server/peticoes/editor/callback.ts) e da [publicação](../src/server/pecas/publicacao.ts).
